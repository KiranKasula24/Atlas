import type { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';
import { logger } from '../../lib/logger.js';
import { persistIndex } from '../indexing/persist-index.js';
import {
  findReadySnapshot,
  removeSnapshotRows,
} from '../repositories/lifecycle.js';
import { removeArchive, recoverUploadDirectory } from './temp.js';
import { type IndexReader, workerIndexer, workerFailure } from './worker.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
type Job = {
  id: Types.ObjectId;
  ownerId: string;
  archivePath: string;
  archiveHash: string;
  reservation: Reservation;
};
type Reservation = {
  controller: AbortController;
  done: Promise<void>;
  finish: () => void;
};
const activeStatuses = ['queued', 'indexing'] as const;
const stopped = () =>
  new AppError(
    503,
    'IMPORT_INTERRUPTED',
    'Processing stopped. Import the ZIP again.',
  );
export async function recoverImports(models: Models, directory: string) {
  await recoverUploadDirectory(directory);
  for await (const row of models.Repository.find({
    status: { $in: [...activeStatuses, 'deleting'] },
  })
    .select('_id ownerId status')
    .cursor()) {
    await removeSnapshotRows(models, row._id);
    const filter = { _id: row._id, ownerId: row.ownerId, status: row.status };
    if (row.status === 'deleting') await models.Repository.deleteOne(filter);
    else {
      const { code, message } = stopped();
      await models.Repository.updateOne(filter, {
        $set: {
          status: 'failed',
          stage: 'failed',
          error: { code, message },
          'counters.filesIndexed': 0,
          'counters.bytesIndexed': 0,
        },
      });
    }
  }
}

export class IngestionCoordinator {
  private readonly reservations = new Map<string, Reservation>();
  private readonly pending: Job[] = [];
  private running: Promise<void> | undefined;
  private stopping = false;

  constructor(
    private readonly models: Models,
    readonly directory: string,
    private readonly readIndex: IndexReader = workerIndexer(),
    private readonly timeoutMs = 60_000,
  ) {}

  reserve(ownerId: string) {
    if (this.stopping) throw stopped();
    if (this.reservations.has(ownerId))
      throw new AppError(
        409,
        'IMPORT_ACTIVE',
        'An import is already active for this account.',
      );
    if (this.reservations.size >= 3)
      throw new AppError(
        429,
        'IMPORT_CAPACITY',
        'The import queue is full. Try again later.',
      );
    const controller = new AbortController();
    let finish: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const reservation = { controller, done, finish };
    this.reservations.set(ownerId, reservation);
    let accepted = false;
    return {
      signal: controller.signal,
      check: async () => {
        if (
          await this.models.Repository.exists({
            ownerId,
            status: { $in: activeStatuses },
          })
        ) {
          throw new AppError(
            409,
            'IMPORT_ACTIVE',
            'An import is already active for this account.',
          );
        }
        controller.signal.throwIfAborted();
      },
      accept: async (
        name: string,
        archivePath: string,
        archiveHash: string,
      ) => {
        const existing = await findReadySnapshot(
          this.models,
          ownerId,
          archiveHash,
        );
        if (existing)
          return { id: existing.toString(), status: 'ready' as const };
        if ((await this.models.Repository.countDocuments({ ownerId })) >= 5) {
          throw new AppError(
            409,
            'REPOSITORY_LIMIT',
            'This account has reached its repository limit.',
          );
        }
        controller.signal.throwIfAborted();
        const row = await this.models.Repository.create({
          ownerId,
          name,
          source: { kind: 'zip' },
          archiveHash,
        });
        accepted = true;
        this.pending.push({
          id: row._id,
          ownerId,
          archivePath,
          archiveHash,
          reservation,
        });
        this.start();
        return { id: row._id.toString(), status: 'queued' as const };
      },
      release: () => {
        if (!accepted) this.release(ownerId, reservation);
      },
    };
  }

  private release(ownerId: string, reservation: Reservation) {
    if (this.reservations.get(ownerId) === reservation)
      this.reservations.delete(ownerId);
    reservation.finish();
  }

  private start() {
    if (this.running || this.pending.length === 0) return;
    this.running = this.drain().finally(() => {
      this.running = undefined;
      this.start();
    });
  }

  private async drain() {
    for (let job = this.pending.shift(); job; job = this.pending.shift()) {
      await this.process(job);
    }
  }

  private async process(job: Job) {
    const { id, ownerId, archivePath, archiveHash, reservation } = job;
    const { controller } = reservation;
    const scope = { _id: id, ownerId };
    const timer = setTimeout(
      () =>
        controller.abort(
          new AppError(503, 'IMPORT_TIMEOUT', 'Archive processing timed out.'),
        ),
      this.timeoutMs,
    );
    try {
      controller.signal.throwIfAborted();
      const started = await this.models.Repository.updateOne(
        { ...scope, status: 'queued' },
        {
          $set: { status: 'indexing', stage: 'reading-archive' },
        },
      );
      if (started.modifiedCount !== 1) throw workerFailure();
      const duplicate =
        (await findReadySnapshot(this.models, ownerId, archiveHash)) ??
        (await persistIndex(
          this.models,
          scope,
          archivePath,
          archiveHash,
          controller.signal,
          this.readIndex,
        ));
      if (duplicate) {
        await this.fail(
          scope,
          new AppError(
            409,
            'DUPLICATE_SNAPSHOT',
            'An identical ready snapshot already exists.',
          ),
          duplicate,
        );
      }
    } catch (error) {
      await this.fail(
        scope,
        error instanceof AppError ? error : workerFailure(),
      );
    } finally {
      clearTimeout(timer);
      try {
        await removeArchive(archivePath);
      } catch {
        logger.error(
          { code: 'UPLOAD_CLEANUP_FAILED' },
          'Temporary archive requires startup cleanup',
        );
      }
      this.release(ownerId, reservation);
    }
  }

  private async fail(
    scope: { _id: Types.ObjectId; ownerId: string },
    problem: AppError,
    duplicateOf?: Types.ObjectId,
  ) {
    const filter = { ...scope, status: { $in: activeStatuses } };
    try {
      if (!(await this.models.Repository.exists(filter))) return;
      await removeSnapshotRows(this.models, scope._id);
      await this.models.Repository.updateOne(filter, {
        $set: {
          status: 'failed',
          stage: 'failed',
          'counters.filesIndexed': 0,
          'counters.bytesIndexed': 0,
          error: { code: problem.code, message: problem.message },
          ...(duplicateOf ? { duplicateOf } : {}),
        },
      });
    } catch {
      logger.error(
        { code: 'IMPORT_RECOVERY_REQUIRED' },
        'Import state requires startup recovery',
      );
    }
  }

  async stop() {
    this.stopping = true;
    const outstanding = [...this.reservations.values()];
    for (const { controller } of outstanding) controller.abort(stopped());
    await Promise.all(outstanding.map(({ done }) => done));
  }
}
