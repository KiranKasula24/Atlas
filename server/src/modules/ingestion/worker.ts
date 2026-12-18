import { Worker } from 'node:worker_threads';
import { AppError } from '../../lib/app-error.js';
import type { PreparedArchive } from './archive.js';

type WorkerResult =
  | { result: PreparedArchive }
  | { failure: { status: number; code: string; message: string } };
export type ArchiveReader = (
  path: string,
  signal: AbortSignal,
) => Promise<PreparedArchive>;
export const workerFailure = () =>
  new AppError(
    500,
    'IMPORT_WORKER_FAILED',
    'Archive processing failed. Try another ZIP.',
  );

export function workerArchiveReader(
  workerUrl = new URL('./archive.worker.js', import.meta.url),
): ArchiveReader {
  return async (path, signal) => {
    signal.throwIfAborted();
    const worker = new Worker(workerUrl, {
      workerData: path,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    let aborted: () => void = () => {};
    try {
      return await new Promise<PreparedArchive>((resolve, reject) => {
        aborted = () => reject(signal.reason);
        signal.addEventListener('abort', aborted, { once: true });
        worker.on('error', () => reject(workerFailure()));
        worker.once('exit', () => reject(workerFailure()));
        worker.once('message', (message: WorkerResult) => {
          if ('result' in message) resolve(message.result);
          else
            reject(
              new AppError(
                message.failure.status,
                message.failure.code,
                message.failure.message,
              ),
            );
        });
      });
    } finally {
      signal.removeEventListener('abort', aborted);
      await worker.terminate();
    }
  };
}
