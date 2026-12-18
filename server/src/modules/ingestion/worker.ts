import { Worker } from 'node:worker_threads';
import { AppError } from '../../lib/app-error.js';
import type { IndexedFile } from '../indexing/index-archive.js';
import type { PreparedArchive } from './archive.js';

export type IndexEvent =
  | {
      kind: 'archive';
      archive: Omit<PreparedArchive, 'files'>;
      paths: string[];
    }
  | { kind: 'batch'; files: IndexedFile[] };
type WorkerMessage =
  | IndexEvent
  | { kind: 'complete' }
  | { kind: 'failure'; status: number; code: string; message: string };

export type IndexReader = (
  path: string,
  signal: AbortSignal,
  consume: (event: IndexEvent) => Promise<void>,
) => Promise<void>;

export const workerFailure = () =>
  new AppError(
    500,
    'IMPORT_WORKER_FAILED',
    'Archive processing failed. Try another ZIP.',
  );

export function workerIndexer(
  workerUrl = new URL('./archive.worker.js', import.meta.url),
): IndexReader {
  return async (path, signal, consume) => {
    signal.throwIfAborted();
    const worker = new Worker(workerUrl, {
      workerData: path,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
      env: {},
      execArgv: [],
    });
    let aborted: () => void = () => {};
    let pending: Promise<void> | undefined;
    let ended = false;
    try {
      await new Promise<void>((resolve, reject) => {
        aborted = () => reject(signal.reason);
        signal.addEventListener('abort', aborted, { once: true });
        worker.on('error', () => reject(workerFailure()));
        worker.once('exit', () => reject(workerFailure()));
        worker.on('message', (message: WorkerMessage) => {
          if (ended) return;
          if (message.kind === 'failure')
            return reject(
              new AppError(message.status, message.code, message.message),
            );
          if (message.kind === 'complete') return resolve();
          pending = consume(message).then(() => {
            if (!ended) worker.postMessage('continue');
          });
          void pending.catch(reject);
        });
      });
    } finally {
      ended = true;
      signal.removeEventListener('abort', aborted);
      try {
        await worker.terminate();
      } finally {
        // Cleanup must run after every in-flight MongoDB batch has settled.
        await pending?.catch(() => undefined);
      }
    }
  };
}
