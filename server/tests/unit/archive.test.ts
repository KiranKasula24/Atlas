import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_ARCHIVE_BYTES,
  readArchive,
} from '../../src/modules/ingestion/archive.js';
import { zipFixture } from '../fixtures/zip.js';

async function inspect(bytes: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-zip-test-'));
  try {
    const path = join(directory, 'archive.zip');
    await writeFile(path, bytes);
    return await readArchive(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('virtual ZIP reader', () => {
  it('keeps supported UTF-8 files, strips one wrapper and skips sensitive, binary and oversized files', async () => {
    const bytes = zipFixture([
      { name: 'repo/' },
      { name: 'repo/src/main.ts', content: '\ufeffexport const answer = 42;' },
      { name: 'repo/src/dep.ts', content: '// café', deflate: true },
      { name: 'repo/package.json', content: '{"name":"fixture"}' },
      { name: 'repo/.ENV.example', content: 'PRIVATE=value' },
      { name: 'repo/.git/config', content: 'removed' },
      { name: 'repo/.aws/credentials', content: 'removed' },
      { name: 'repo/package-lock.json', content: 'removed' },
      { name: 'repo/fixture.pem', content: 'removed' },
      { name: 'repo/node_modules/example/a.js', content: 'removed' },
      { name: 'repo/invalid.txt', content: Buffer.from([0xff]) },
      { name: 'repo/binary.txt', content: Buffer.from([0, 1, 2]) },
      {
        name: 'repo/large.ts',
        content: 'x'.repeat(256 * 1024 + 1),
        deflate: true,
      },
    ]);
    const result = await inspect(bytes);
    expect([...result.files]).toEqual([
      ['src/main.ts', '\ufeffexport const answer = 42;'],
      ['src/dep.ts', '// café'],
      ['package.json', '{"name":"fixture"}'],
    ]);
    expect(result).toMatchObject({
      filesDiscovered: 12,
      skippedFiles: 9,
      archiveHash: createHash('sha256').update(bytes).digest('hex'),
    });
  });

  it.each([
    '../outside.ts',
    '/absolute.ts',
    'C:/drive.ts',
    'dir\\file.ts',
    'dir//file.ts',
    'dir/./file.ts',
    'dir/\u0000file.ts',
  ])('rejects unsafe path %j', async (name) => {
    await expect(inspect(zipFixture([{ name }]))).rejects.toMatchObject({
      code: 'INVALID_ARCHIVE',
    });
  });

  it('rejects duplicates, file-directory conflicts, symlinks, special files and encryption even in excluded paths', async () => {
    const unsafe = [
      [{ name: 'main.ts' }, { name: 'main.ts' }],
      [{ name: 'dir/inside.ts' }, { name: 'dir' }],
      [{ name: '.git/link', attributes: 0xa0000000 }],
      [{ name: 'device', attributes: 0x20000000 }],
      [{ name: '.env', flags: 1 }],
    ];
    for (const entries of unsafe) {
      await expect(inspect(zipFixture(entries))).rejects.toMatchObject({
        code: 'INVALID_ARCHIVE',
      });
    }
  });

  it('rejects corrupt structure, CRC mismatches and incorrect expanded lengths', async () => {
    const invalid = [
      Buffer.from('not a ZIP'),
      zipFixture([{ name: 'file.ts' }]).subarray(0, 35),
      zipFixture([{ name: 'file.ts', content: 'test', checksum: 0 }]),
      zipFixture([
        {
          name: '.git/ignored',
          content: 'a'.repeat(90_000),
          deflate: true,
          declaredSize: 1,
        },
      ]),
    ];
    for (const input of invalid) {
      await expect(inspect(input)).rejects.toMatchObject({
        code: 'INVALID_ARCHIVE',
      });
    }
  });

  it('enforces compressed, expanded and retained-text limits', async () => {
    await expect(
      inspect(Buffer.alloc(MAX_ARCHIVE_BYTES + 1)),
    ).rejects.toMatchObject({ code: 'ARCHIVE_TOO_LARGE' });
    const expanded = Buffer.alloc(2 * 1024 * 1024);
    for (let index = 0; index < 256; index++) {
      createHash('sha256')
        .update(String(index))
        .digest()
        .copy(expanded, index * 32);
    }
    const aggregate = zipFixture(
      Array.from({ length: 26 }, (_, index) => ({
        name: `.git/${index}.txt`,
        content: expanded,
        deflate: true,
      })),
    );
    await expect(inspect(aggregate)).rejects.toMatchObject({
      code: 'ARCHIVE_TOO_LARGE',
    });
    const retained = zipFixture(
      Array.from({ length: 41 }, (_, index) => ({
        name: `${index}.ts`,
        content: 'x'.repeat(256 * 1024),
        deflate: true,
      })),
    );
    await expect(inspect(retained)).rejects.toMatchObject({
      code: 'ARCHIVE_TOO_LARGE',
    });
  });

  it('enforces both entry and retained-file counts', async () => {
    const archive = (count: number, extension: string) =>
      zipFixture(
        Array.from({ length: count }, (_, index) => ({
          name: `${index}.${extension}`,
        })),
      );
    await expect(inspect(archive(10_001, 'bin'))).rejects.toMatchObject({
      code: 'ARCHIVE_TOO_LARGE',
    });
    await expect(inspect(archive(1501, 'ts'))).rejects.toMatchObject({
      code: 'ARCHIVE_TOO_LARGE',
    });
  });
});
