import { parentPort, workerData } from 'node:worker_threads';
import { indexArchive } from '../indexing/index-archive.js';
import { AppError } from '../../lib/app-error.js';
import { readArchive } from './archive.js';
import type { IndexEvent } from './worker.js';

const port = parentPort;
if (!port || typeof workerData !== 'string')
  throw new Error('Invalid archive worker startup');

function publish(event: IndexEvent) {
  // Do not retain a queue of structured clones while MongoDB is writing.
  return new Promise<void>((resolve) => {
    port?.once('message', () => resolve());
    port?.postMessage(event);
  });
}

try {
  const { files, ...archive } = await readArchive(workerData);
  await publish({ kind: 'archive', archive, paths: [...files.keys()] });
  let batch: Extract<IndexEvent, { kind: 'batch' }>['files'] = [];
  for (const row of indexArchive(files)) {
    batch.push(row);
    if (batch.length === 8) {
      await publish({ kind: 'batch', files: batch });
      batch = [];
    }
  }
  if (batch.length) await publish({ kind: 'batch', files: batch });
  port.postMessage({ kind: 'complete' });
} catch (error) {
  if (!(error instanceof AppError)) throw error;
  port.postMessage({
    kind: 'failure',
    status: error.status,
    code: error.code,
    message: error.message,
  });
}
