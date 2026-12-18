import type { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';
import { logger } from '../../lib/logger.js';
import type { PreparedArchive } from './archive.js';
import { removeArchive, recoverUploadDirectory } from './temp.js';
import {
  type ArchiveReader,
  workerArchiveReader,
  workerFailure,
} from './worker.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
type Job = {
  id: Types.ObjectId;
  ownerId: string;
  archivePath: string;
  reservation: Reservation;
};
type Reservation = {
  controller: AbortController;
  done: Promise<void>;
  finish: () => void;
};
type IndexInput = {
  repositoryId: Types.ObjectId;
  ownerId: string;
  archive: PreparedArchive;
  signal: AbortSignal;
};
// M3 owns writing authentic rows and atomically publishing ready, including honoring cancellation.
export type IndexRepository = (input: IndexInput) => Promise<void>;
const activeStatuses = ['queued', 'indexing'] as const;
const stopped = () =>
  new AppError(
    503,
    'IMPORT_INTERRUPTED',
    'Processing stopped. Import the ZIP again.',
  );
const unavailable = () =>
  new AppError(
    503,
    'INDEXER_UNAVAILABLE',
    'The ZIP passed validation. Repository analysis is unavailable.',
  );

async function removePartialRows(models: Models, repositoryId: Types.ObjectId) {
  await models.Dependency.deleteMany({ repositoryId });
  await models.File.deleteMany({ repositoryId });
}

export async function recoverImports(models: Models, directory: string) {
  await recoverUploadDirectory(directory);
  for await (const row of models.Repository.find({
    status: { $in: [...activeStatuses, 'deleting'] },
  })
    .select('_id ownerId status')
    .cursor()) {
    await removePartialRows(models, row._id);
    const filter = { _id: row._id, ownerId: row.ownerId, status: row.status };
    if (row.status === 'deleting') await models.Repository.deleteOne(filter);
    else {
      const { code, message } = stopped();
      await models.Repository.updateOne(filter, {
        $set: { status: 'failed', stage: 'failed', error: { code, message } },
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
    private readonly readArchive: ArchiveReader = workerArchiveReader(),
    private readonly indexRepository?: IndexRepository,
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
        if ((await this.models.Repository.countDocuments({ ownerId })) >= 5) {
          throw new AppError(
            409,
            'REPOSITORY_LIMIT',
            'This account has reached its repository limit.',
          );
        }
        controller.signal.throwIfAborted();
      },
      accept: async (name: string, archivePath: string) => {
        controller.signal.throwIfAborted();
        const row = await this.models.Repository.create({
          ownerId,
          name,
          source: { kind: 'zip' },
        });
        accepted = true;
        this.pending.push({ id: row._id, ownerId, archivePath, reservation });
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
    const { id, ownerId, archivePath, reservation } = job;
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
      const archive = await this.readArchive(archivePath, controller.signal);
      controller.signal.throwIfAborted();
      await this.models.Repository.updateOne(
        { ...scope, status: 'indexing' },
        {
          $set: {
            stage: 'awaiting-analysis',
            archiveHash: archive.archiveHash,
            'counters.filesDiscovered': archive.filesDiscovered,
            'diagnosticSummary.skippedFiles': archive.skippedFiles,
          },
        },
      );
      if (!this.indexRepository) throw unavailable();
      controller.signal.throwIfAborted();
      await this.indexRepository({
        repositoryId: id,
        ownerId,
        archive,
        signal: controller.signal,
      });
      if (!(await this.models.Repository.exists({ ...scope, status: 'ready' })))
        throw workerFailure();
    } catch (error) {
      const problem = error instanceof AppError ? error : workerFailure();
      try {
        // A successfully published ready snapshot must survive an error during subsequent bookkeeping.
        if (
          await this.models.Repository.exists({
            ...scope,
            status: { $in: activeStatuses },
          })
        ) {
          await removePartialRows(this.models, id);
          await this.models.Repository.updateOne(
            { ...scope, status: { $in: activeStatuses } },
            {
              $set: {
                status: 'failed',
                stage:
                  problem.code === 'INDEXER_UNAVAILABLE'
                    ? 'analysis-unavailable'
                    : 'failed',
                error: { code: problem.code, message: problem.message },
              },
            },
          );
        }
      } catch {
        logger.error(
          { code: 'IMPORT_RECOVERY_REQUIRED' },
          'Import state requires startup recovery',
        );
      }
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

  async stop() {
    this.stopping = true;
    const outstanding = [...this.reservations.values()];
    for (const { controller } of outstanding) controller.abort(stopped());
    await Promise.all(outstanding.map(({ done }) => done));
  }
}
