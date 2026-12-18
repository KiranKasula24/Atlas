import { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { MAX_DIAGNOSTICS } from '../../lib/persistence-validation.js';
import { workerFailure, type IndexReader } from '../ingestion/worker.js';
import { errorCode } from '../../middleware/http.js';
import { findReadySnapshot } from '../repositories/lifecycle.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
type Scope = { _id: Types.ObjectId; ownerId: string };

export async function persistIndex(
  models: Models,
  scope: Scope,
  archivePath: string,
  hash: string,
  signal: AbortSignal,
  readIndex: IndexReader,
) {
  const fileIds = new Map<string, Types.ObjectId>();
  const written = new Set<string>();
  const filter = { ...scope, status: 'indexing' as const };
  const stats = { fileCount: 0, lineCount: 0, symbolCount: 0, edgeCount: 0 };
  const diagnosticSummary = {
    unresolvedReferences: 0,
    externalReferences: 0,
    unsupportedReferences: 0,
    skippedFiles: 0,
    syntaxErrors: 0,
    configWarnings: 0,
  };
  const diagnostics: {
    code: string;
    message: string;
    path?: string;
    line?: number;
    column?: number;
  }[] = [];
  const countKeys = [
    'unresolvedReferences',
    'externalReferences',
    'unsupportedReferences',
    'syntaxErrors',
    'configWarnings',
  ] as const;
  let bytesIndexed = 0;
  let filesDiscovered: number | undefined;
  // Mongoose forwards insertMany options to the MongoDB driver, including its operation deadline.
  const insertOptions = { rawResult: true as const, timeoutMS: 5000 };

  async function updateProgress() {
    signal.throwIfAborted();
    const result = await models.Repository.updateOne(
      filter,
      {
        $set: {
          stage: 'persisting-index',
          counters: {
            filesDiscovered,
            filesIndexed: stats.fileCount,
            bytesIndexed,
          },
          diagnosticSummary,
        },
      },
      { timeoutMS: 5000 },
    );
    if (result.matchedCount !== 1) throw workerFailure();
  }

  await readIndex(archivePath, signal, async (event) => {
    signal.throwIfAborted();
    if (event.kind === 'archive') {
      if (filesDiscovered !== undefined || event.archive.archiveHash !== hash)
        throw workerFailure();
      for (const path of event.paths) fileIds.set(path, new Types.ObjectId());
      if (fileIds.size !== event.paths.length) throw workerFailure();
      filesDiscovered = event.archive.filesDiscovered;
      diagnosticSummary.skippedFiles = event.archive.skippedFiles;
      for (const [code, count] of Object.entries(event.archive.skipReasons)) {
        if (count)
          diagnostics.push({
            code,
            message: `${count} archive file(s) skipped for this reason.`,
          });
      }
      const result = await models.Repository.updateOne(
        filter,
        {
          $set: {
            stage: 'analyzing',
            'counters.filesDiscovered': filesDiscovered,
            diagnosticSummary,
          },
        },
        { timeoutMS: 5000 },
      );
      if (result.matchedCount !== 1) throw workerFailure();
      return;
    }
    if (
      filesDiscovered === undefined ||
      event.files.length === 0 ||
      event.files.length > 8
    )
      throw workerFailure();
    const files = event.files.map(({ file }) => {
      const id = fileIds.get(file.path);
      if (!id || written.has(file.path)) throw workerFailure();
      written.add(file.path);
      return { ...file, _id: id, repositoryId: scope._id };
    });
    await models.File.insertMany(files, insertOptions);
    signal.throwIfAborted();
    const dependencies = event.files.flatMap(({ file, edges }) => {
      const fromFileId = fileIds.get(file.path);
      return edges.map(({ target, references, omittedReferences }) => {
        const toFileId = fileIds.get(target);
        if (!fromFileId || !toFileId) throw workerFailure();
        return {
          repositoryId: scope._id,
          fromFileId,
          toFileId,
          references,
          omittedReferences,
        };
      });
    });
    for (let start = 0; start < dependencies.length; start += 32) {
      signal.throwIfAborted();
      await models.Dependency.insertMany(
        dependencies.slice(start, start + 32),
        insertOptions,
      );
    }
    for (const row of event.files) {
      stats.fileCount++;
      stats.lineCount += row.file.lineCount;
      stats.symbolCount += row.file.symbols.length + row.file.omittedSymbols;
      stats.edgeCount += row.edges.length;
      bytesIndexed += row.file.byteSize;
      for (const key of countKeys) diagnosticSummary[key] += row.counts[key];
      diagnostics.push(
        ...row.diagnostics.slice(0, MAX_DIAGNOSTICS - diagnostics.length),
      );
    }
    await updateProgress();
  });

  signal.throwIfAborted();
  if (filesDiscovered === undefined || fileIds.size !== written.size)
    throw workerFailure();
  try {
    const published = await models.Repository.updateOne(
      filter,
      {
        $set: {
          status: 'ready',
          stage: 'complete',
          stats,
          diagnostics,
          diagnosticSummary,
        },
      },
      { timeoutMS: 5000, runValidators: true },
    );
    if (published.modifiedCount !== 1) throw workerFailure();
  } catch (error) {
    if (errorCode(error) !== 11000) throw error;
    const existing = await findReadySnapshot(models, scope.ownerId, hash);
    if (!existing) throw error;
    return existing;
  }
}
