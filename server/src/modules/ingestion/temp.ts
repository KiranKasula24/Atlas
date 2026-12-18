import { lstat, mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { errorCode } from '../../middleware/http.js';

const archiveName = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.zip$/;

export async function removeArchive(path: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await unlink(path);
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code === 'ENOENT') return;
      if (attempt >= 2 || (code !== 'EBUSY' && code !== 'EPERM')) throw error;
      await setTimeout(50 * (attempt + 1));
    }
  }
}

export async function recoverUploadDirectory(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const status = await lstat(directory);
  if (
    !status.isDirectory() ||
    status.isSymbolicLink() ||
    (process.platform !== 'win32' && (status.mode & 0o077) !== 0)
  ) {
    throw new Error('The application upload directory must be private');
  }
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() && archiveName.test(entry.name)) {
      await removeArchive(join(directory, entry.name));
    }
  }
}
