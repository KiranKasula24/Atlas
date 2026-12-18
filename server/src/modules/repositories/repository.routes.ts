import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Router, type RequestHandler } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';
import { logger } from '../../lib/logger.js';
import { limiter, parseInput } from '../../middleware/http.js';
import { requireUser } from '../auth/auth.routes.js';
import type { IngestionCoordinator } from '../ingestion/coordinator.js';
import { removeArchive } from '../ingestion/temp.js';
import { receiveArchive } from '../ingestion/upload.js';
import {
  analysisRoutes,
  objectId as repositoryId,
} from '../analysis/analysis.routes.js';
import { deleteSnapshot } from './lifecycle.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
const missing = () => new AppError(404, 'NOT_FOUND', 'Repository not found.');
const noQuery = z.strictObject({});
const pageNumber = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);
const pagination = z.strictObject({
  page: pageNumber.pipe(z.number().int().max(1_000_000)).default(1),
  pageSize: pageNumber.pipe(z.number().int().max(100)).default(20),
});
const archiveFields = z.strictObject({
  name: z.string().trim().min(1).max(120).default('ZIP import'),
});

function summary(row: {
  _id: Types.ObjectId;
  name: string;
  status: string;
  source: { kind: string };
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row._id.toString(),
    name: row.name,
    status: row.status,
    source: { kind: row.source.kind },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function repositoryRoutes(
  models: Models,
  ingestion: IngestionCoordinator,
) {
  const routes = Router();
  routes.use(requireUser(models.User));

  routes.get('/', async (req, res) => {
    const { page, pageSize } = parseInput(pagination, req.query);
    const filter = { ownerId: req.session.userId };
    const [rows, total] = await Promise.all([
      models.Repository.find(filter)
        .select('name source.kind status createdAt updatedAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      models.Repository.countDocuments(filter),
    ]);
    res.json({ data: { items: rows.map(summary), page, pageSize, total } });
  });

  const requireOwnedRepository: RequestHandler = async (req, res, next) => {
    const id = parseInput(repositoryId, req.params.repositoryId);
    parseInput(noQuery, req.query);
    const row = await models.Repository.findOne({
      _id: id,
      ownerId: req.session.userId,
    })
      .select(
        'name source.kind status stage createdAt updatedAt counters diagnosticSummary stats error duplicateOf',
      )
      .lean();
    if (!row) throw missing();
    res.locals.repository = {
      ...summary(row),
      stage: row.stage,
      counters: {
        filesDiscovered: row.counters?.filesDiscovered ?? 0,
        filesIndexed: row.counters?.filesIndexed ?? 0,
        bytesIndexed: row.counters?.bytesIndexed ?? 0,
      },
      diagnosticSummary: {
        unresolvedReferences: row.diagnosticSummary?.unresolvedReferences ?? 0,
        externalReferences: row.diagnosticSummary?.externalReferences ?? 0,
        unsupportedReferences:
          row.diagnosticSummary?.unsupportedReferences ?? 0,
        skippedFiles: row.diagnosticSummary?.skippedFiles ?? 0,
        syntaxErrors: row.diagnosticSummary?.syntaxErrors ?? 0,
        configWarnings: row.diagnosticSummary?.configWarnings ?? 0,
      },
      ...(row.status === 'ready' && row.stats
        ? {
            stats: {
              fileCount: row.stats.fileCount,
              lineCount: row.stats.lineCount,
              symbolCount: row.stats.symbolCount,
              edgeCount: row.stats.edgeCount,
            },
          }
        : {}),
      ...(row.error
        ? { error: { code: row.error.code, message: row.error.message } }
        : {}),
      ...(row.duplicateOf ? { duplicateOf: row.duplicateOf.toString() } : {}),
    };
    next();
  };

  routes.get('/:repositoryId', requireOwnedRepository, (_req, res) =>
    res.json({ data: res.locals.repository }),
  );

  routes.delete('/:repositoryId', async (req, res) => {
    const id = parseInput(repositoryId, req.params.repositoryId);
    parseInput(noQuery, req.query);
    const ownerId = req.session.userId;
    if (!ownerId)
      throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    await deleteSnapshot(models, id, ownerId);
    res.json({ data: { deleted: true } });
  });

  routes.post('/import', limiter(15 * 60_000, 12), async (req, res) => {
    parseInput(noQuery, req.query);
    if (!req.is('multipart/form-data'))
      throw new AppError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Expected a multipart ZIP upload.',
      );
    const ownerId = req.session.userId;
    if (!ownerId)
      throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const reservation = ingestion.reserve(ownerId);
    const temporary = join(ingestion.directory, `${randomUUID()}.zip`);
    let accepted = false;
    try {
      await reservation.check();
      const hash = await receiveArchive(
        req,
        res,
        temporary,
        reservation.signal,
      );
      const { name } = parseInput(archiveFields, req.body);
      const data = await reservation.accept(name, temporary, hash);
      accepted = data.status === 'queued';
      res.status(accepted ? 202 : 200).json({ data });
    } finally {
      if (!accepted) {
        try {
          await removeArchive(temporary);
        } catch {
          logger.error(
            { code: 'UPLOAD_CLEANUP_FAILED' },
            'Rejected upload requires startup cleanup',
          );
        } finally {
          reservation.release();
        }
      }
    }
  });
  routes.use('/:repositoryId', analysisRoutes(models));
  return routes;
}
