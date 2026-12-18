import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import yauzl from 'yauzl';
import { AppError } from '../../lib/app-error.js';
import { isRepositoryPath } from '../indexing/file.model.js';
import { MAX_FILE_BYTES } from '../indexing/evidence.schema.js';

const mib = 1024 * 1024;
export const MAX_ARCHIVE_BYTES = 10 * mib;
export const archiveLimits = {
  expanded: 50 * mib,
  entries: 10_000,
  files: 1500,
  text: 10 * mib,
} as const;
const ignoredSegments = new Set([
  '.git',
  'node_modules',
  '.next',
  'dist',
  'build',
  'coverage',
  'vendor',
  'out',
  '.cache',
  '.turbo',
  '.ssh',
  '.aws',
  '.gnupg',
]);
const ignoredNames = new Set([
  '.env',
  '.npmrc',
  '.netrc',
  '.git-credentials',
  '.yarnrc.yml',
  '.pypirc',
  'credentials',
  'credentials.json',
  'secrets.json',
  'service-account.json',
  'id_rsa',
  'id_ed25519',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'composer.lock',
  'poetry.lock',
  'pipfile.lock',
  'gemfile.lock',
]);
const supportedExtensions =
  /\.(?:[cm]?[jt]s|[jt]sx|html?|css|scss|sass|less|jsonc?|md|ya?ml|svg|txt|xml|toml|ini|cfg|conf|py|java|go|rs|c|cpp|h|rb|php|sh|sql)$/i;
const supportedNames =
  /^(?:readme|license|makefile|dockerfile|\.gitignore|\.editorconfig|\.prettierignore|\.dockerignore)$/i;

export type PreparedArchive = {
  archiveHash: string;
  files: Map<string, string>;
  filesDiscovered: number;
  skippedFiles: number;
  skipReasons: Record<SkipReason, number>;
};
type SkipReason =
  'EXCLUDED_FILE' | 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE' | 'INVALID_TEXT';

export const invalidArchive = () =>
  new AppError(422, 'INVALID_ARCHIVE', 'The ZIP archive is invalid or unsafe.');
const archiveTooLarge = () =>
  new AppError(
    413,
    'ARCHIVE_TOO_LARGE',
    'The ZIP archive exceeds an ingestion limit.',
  );

function excluded(path: string) {
  const segments = path.toLowerCase().split('/');
  const name = segments.at(-1) ?? '';
  return (
    segments.some(
      (part) =>
        ignoredSegments.has(part) ||
        part.startsWith('.env.') ||
        part === '.env',
    ) ||
    ignoredNames.has(name) ||
    /^(?:credentials|secrets|service[-_]account)(?:\.|$)|\.(?:pem|key|p12|pfx|lock)$|\.min\.[cm]?[jt]s$|\.bundle\.js$/i.test(
      name,
    )
  );
}

function entryPath(entry: yauzl.Entry) {
  const directory = entry.fileName.endsWith('/');
  const path = directory ? entry.fileName.slice(0, -1) : entry.fileName;
  const rawName = yauzl.getFileNameLowLevel(
    entry.generalPurposeBitFlag,
    entry.fileNameRaw,
    [],
    true,
  );
  const rawPath =
    directory && rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
  const type = (entry.externalFileAttributes >>> 16) & 0o170000;
  const dosDirectory = (entry.externalFileAttributes & 0x10) !== 0;
  if (
    path.length > 1024 ||
    path.includes('\uFFFD') ||
    !isRepositoryPath(path) ||
    rawPath.includes('\uFFFD') ||
    !isRepositoryPath(rawPath) ||
    (type !== 0 && type !== (directory ? 0o040000 : 0o100000)) ||
    (dosDirectory && !directory) ||
    (entry.externalFileAttributes & 0x400) !== 0 ||
    (entry.generalPurposeBitFlag & 0x2041) !== 0 ||
    ![0, 8].includes(entry.compressionMethod) ||
    (directory && entry.uncompressedSize !== 0)
  ) {
    throw invalidArchive();
  }
  return { path, directory };
}

async function checkMagic(archivePath: string) {
  const file = await open(archivePath, 'r');
  try {
    if ((await file.stat()).size > MAX_ARCHIVE_BYTES) throw archiveTooLarge();
    const magic = Buffer.alloc(4);
    const result = await file.read(magic, 0, 4, 0);
    if (
      result.bytesRead !== 4 ||
      !['504b0304', '504b0506'].includes(magic.toString('hex'))
    )
      throw invalidArchive();
  } finally {
    await file.close();
  }
}

function removeWrapper(files: Map<string, string>) {
  const first = files.keys().next().value;
  const slash = first?.indexOf('/') ?? -1;
  if (first === undefined || slash < 0) return files;
  const prefix = first.slice(0, slash + 1);
  if (![...files.keys()].every((path) => path.startsWith(prefix))) return files;
  return new Map(
    [...files].map(([path, content]) => [path.slice(prefix.length), content]),
  );
}

export async function readArchive(
  archivePath: string,
): Promise<PreparedArchive> {
  try {
    await checkMagic(archivePath);
    const zip = await yauzl.openPromise(archivePath, {
      strictFileNames: true,
      validateEntrySizes: true,
    });
    const files = new Map<string, string>();
    const knownPaths = new Map<string, boolean>();
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    let declaredBytes = 0;
    let expandedBytes = 0;
    let textBytes = 0;
    let filesDiscovered = 0;
    let scanned = 0;
    const skipReasons = {
      EXCLUDED_FILE: 0,
      UNSUPPORTED_FILE: 0,
      FILE_TOO_LARGE: 0,
      INVALID_TEXT: 0,
    };
    try {
      if (zip.entryCount > archiveLimits.entries) throw archiveTooLarge();
      for await (const entry of zip.eachEntry()) {
        if (++scanned > archiveLimits.entries) throw archiveTooLarge();
        const { path, directory } = entryPath(entry);
        if (knownPaths.has(path)) throw invalidArchive();
        knownPaths.set(path, directory);
        if (!directory) filesDiscovered++;
        declaredBytes += entry.uncompressedSize;
        if (
          !Number.isSafeInteger(declaredBytes) ||
          declaredBytes > archiveLimits.expanded ||
          (entry.uncompressedSize > mib &&
            entry.uncompressedSize > entry.compressedSize * 1000)
        ) {
          throw archiveTooLarge();
        }

        const reason = excluded(path)
          ? 'EXCLUDED_FILE'
          : !supportedExtensions.test(path) &&
              !supportedNames.test(path.split('/').at(-1) ?? '')
            ? 'UNSUPPORTED_FILE'
            : entry.uncompressedSize > MAX_FILE_BYTES
              ? 'FILE_TOO_LARGE'
              : undefined;
        const keep = !directory && !reason;
        const chunks: Buffer[] = [];
        let count = 0;
        let checksum = 0;
        const stream = await zip.openReadStreamPromise(entry);
        for await (const chunk of stream as AsyncIterable<Buffer>) {
          count += chunk.length;
          expandedBytes += chunk.length;
          if (expandedBytes > archiveLimits.expanded) throw archiveTooLarge();
          if (count > entry.uncompressedSize) throw invalidArchive();
          checksum = crc32(chunk, checksum);
          if (keep) chunks.push(chunk);
        }
        if (count !== entry.uncompressedSize || checksum !== entry.crc32)
          throw invalidArchive();
        if (directory) continue;
        if (reason) {
          skipReasons[reason]++;
          continue;
        }
        const buffer = Buffer.concat(chunks, count);
        if (
          buffer.some((byte) => byte < 32 && ![9, 10, 12, 13].includes(byte))
        ) {
          skipReasons.INVALID_TEXT++;
          continue;
        }
        let text: string;
        try {
          text = decoder.decode(buffer);
        } catch {
          skipReasons.INVALID_TEXT++;
          continue;
        }
        textBytes += count;
        if (files.size >= archiveLimits.files || textBytes > archiveLimits.text)
          throw archiveTooLarge();
        files.set(path, text);
      }
      for (const path of knownPaths.keys()) {
        for (
          let slash = path.indexOf('/');
          slash >= 0;
          slash = path.indexOf('/', slash + 1)
        ) {
          if (knownPaths.get(path.slice(0, slash)) === false)
            throw invalidArchive();
        }
      }
    } finally {
      zip.close();
    }
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(archivePath))
      digest.update(chunk);
    return {
      files: removeWrapper(files),
      filesDiscovered,
      skippedFiles: filesDiscovered - files.size,
      skipReasons,
      archiveHash: digest.digest('hex'),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw invalidArchive();
  }
}
