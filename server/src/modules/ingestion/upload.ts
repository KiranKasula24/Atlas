import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import multer from 'multer';
import { AppError } from '../../lib/app-error.js';
import { MAX_ARCHIVE_BYTES, invalidArchive } from './archive.js';
import { removeArchive } from './temp.js';

export async function receiveArchive(
  req: Request,
  res: Response,
  path: string,
  reservation: AbortSignal,
) {
  const request = new AbortController();
  const close = () => {
    if (!res.writableFinished)
      request.abort(
        new AppError(400, 'UPLOAD_INTERRUPTED', 'The upload was interrupted.'),
      );
  };
  res.once('close', close);
  if (res.destroyed || req.aborted) close();
  const timer = setTimeout(() => {
    res.set('Connection', 'close');
    request.abort(new AppError(408, 'UPLOAD_TIMEOUT', 'The upload timed out.'));
  }, 30_000);
  const signal = AbortSignal.any([reservation, request.signal]);
  const digest = createHash('sha256');
  let pending: Promise<void> | undefined;
  const storage: multer.StorageEngine = {
    _handleFile(_req, file, done) {
      if (signal.aborted) return done(signal.reason);
      const output = createWriteStream(path, { flags: 'wx', mode: 0o600 });
      const hash = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          digest.update(chunk);
          callback(null, chunk);
        },
      });
      pending = pipeline(file.stream, hash, output, { signal });
      void pending.then(
        () => done(null, { path, size: output.bytesWritten }),
        () =>
          done(
            signal.aborted
              ? signal.reason
              : new AppError(
                  500,
                  'UPLOAD_FAILED',
                  'The upload could not be stored.',
                ),
          ),
      );
    },
    _removeFile(_req, _file, done) {
      void removeArchive(path).then(() => done(null), done);
    },
  };

  const middleware = multer({
    storage,
    limits: {
      fileSize: MAX_ARCHIVE_BYTES + 1,
      files: 1,
      fields: 1,
      parts: 3,
      fieldSize: 1024,
      fieldNameSize: 32,
      headerPairs: 32,
    },
  }).single('archive');
  let cancel: () => void = () => {};
  try {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      middleware(req, res, (error: unknown) =>
        error ? reject(error) : resolve(),
      );
    });
    if (!req.file) throw invalidArchive();
    if (req.file.size > MAX_ARCHIVE_BYTES)
      throw new AppError(
        413,
        'ARCHIVE_TOO_LARGE',
        'The ZIP archive exceeds 10 MiB.',
      );
    return digest.digest('hex');
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE')
        throw new AppError(
          413,
          'ARCHIVE_TOO_LARGE',
          'The ZIP archive exceeds 10 MiB.',
        );
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Expected one archive and an optional name.',
      );
    }
    throw invalidArchive();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    res.off('close', close);
    await pending?.catch(() => undefined);
  }
}
