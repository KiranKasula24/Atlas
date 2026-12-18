import { parentPort, workerData } from 'node:worker_threads';
import { AppError } from '../../lib/app-error.js';
import { readArchive } from './archive.js';

const port = parentPort;
if (!port || typeof workerData !== 'string')
  throw new Error('Invalid archive worker startup');
try {
  port.postMessage({ result: await readArchive(workerData) });
} catch (error) {
  if (!(error instanceof AppError)) throw error;
  port.postMessage({
    failure: { status: error.status, code: error.code, message: error.message },
  });
}
