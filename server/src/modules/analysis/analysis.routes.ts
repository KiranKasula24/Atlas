import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';
import { parseInput } from '../../middleware/http.js';
import { repositoryMissing } from '../repositories/lifecycle.js';
import { impact, neighborhood } from './graph.js';
import { readArchitecture, readGraph } from './read-graph.js';
import { searchFiles } from './search.js';
import { fileMetadata, fileMissing, readSource } from './source.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
export const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const params = z.strictObject({
  repositoryId: objectId,
  fileId: objectId.optional(),
});
const noQuery = z.strictObject({});
const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);
export const paging = z.strictObject({
  page: positive.pipe(z.number().int().max(1_000_000)).default(1),
  pageSize: positive.pipe(z.number().int().max(100)).default(25),
});

const graphQuery = z.strictObject({
  fileId: objectId,
  depth: positive.pipe(z.number().int().max(3)).default(1),
  direction: z.enum(['both', 'incoming', 'outgoing']).default('both'),
});
const searchQuery = paging.extend({
  q: z.string().trim().min(2).max(120),
  scope: z.enum(['all', 'path', 'symbol', 'content']).default('all'),
});

export function analysisRoutes(models: Models) {
  const routes = Router({ mergeParams: true });
  async function ready(id: string, ownerId: string) {
    const row = await models.Repository.findOne({ _id: id, ownerId })
      .select('status stats diagnosticSummary diagnostics')
      .lean();
    if (!row) throw repositoryMissing();
    if (row.status !== 'ready')
      throw new AppError(
        409,
        'REPOSITORY_NOT_READY',
        'The repository is not ready.',
      );
    return row;
  }
  type Repository = Awaited<ReturnType<typeof ready>>;

  const serve =
    (
      read: (
        repository: Repository,
        req: Request,
        fileId: string | undefined,
      ) => Promise<unknown>,
    ): RequestHandler =>
    async (req, res) => {
      const { repositoryId, fileId } = parseInput(params, req.params);
      const ownerId = req.session.userId;
      if (!ownerId)
        throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
      const row = await ready(repositoryId, ownerId);
      const data = await read(row, req, fileId);
      // A deletion can begin while a request is reading immutable child records.
      if (
        !(await models.Repository.exists({
          _id: row._id,
          ownerId,
          status: 'ready',
        }))
      )
        await ready(repositoryId, ownerId);
      res.json({ data });
    };

  routes.get(
    '/files',
    serve(async (row, req) => {
      parseInput(noQuery, req.query);
      const files = await models.File.find({ repositoryId: row._id })
        .select('path language analysisKind lineCount')
        .sort({ path: 1 })
        .lean();
      return files.map(fileMetadata);
    }),
  );
  routes.get(
    '/files/:fileId',
    serve(async (row, req, fileId) => {
      parseInput(noQuery, req.query);
      return readSource(models, row._id, parseInput(objectId, fileId));
    }),
  );
  routes.get(
    '/search',
    serve((row, req) =>
      searchFiles(models, row._id, parseInput(searchQuery, req.query)),
    ),
  );
  routes.get(
    '/graph',
    serve(async (row, req) => {
      const { fileId, depth, direction } = parseInput(graphQuery, req.query);
      const { graph } = await readGraph(models, row._id);
      const root = graph.indexes.get(fileId.toLowerCase());
      if (root === undefined) throw fileMissing();
      return neighborhood(graph, root, depth, direction);
    }),
  );
  routes.get(
    '/architecture',
    serve(async (row, req) => {
      parseInput(noQuery, req.query);
      return {
        ...(await readArchitecture(models, row._id, row.stats)),
        diagnosticSummary: row.diagnosticSummary,
        diagnostics: row.diagnostics.map(
          ({ code, message, path, line, column }) => ({
            code,
            message,
            path,
            line,
            column,
          }),
        ),
      };
    }),
  );
  routes.get(
    '/impact/:fileId',
    serve(async (row, req, fileId) => {
      const { page, pageSize } = parseInput(paging, req.query);
      const { graph } = await readGraph(models, row._id);
      const root = graph.indexes.get(
        parseInput(objectId, fileId).toLowerCase(),
      );
      if (root === undefined) throw fileMissing();
      return impact(graph, root, page, pageSize);
    }),
  );

  return routes;
}
