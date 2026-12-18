import { createHash, randomUUID } from 'node:crypto';
import { mongo, Types, type Connection } from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  connectDatabase,
  disconnectDatabase,
  initializeDatabase,
  SESSION_STORAGE,
} from '../../src/config/database.js';
import { mongoUriSchema } from '../../src/config/env.js';
import {
  MAX_EDGE_REFERENCES,
  MAX_FILE_BYTES,
  MAX_SYMBOLS,
} from '../../src/modules/indexing/evidence.schema.js';
import { MAX_DIAGNOSTICS } from '../../src/lib/persistence-validation.js';

function testDatabaseName() {
  return `atlas_test_${randomUUID().replaceAll('-', '')}`;
}

async function dropTestDatabase(connection: Connection, expectedName: string) {
  if (
    !/^atlas_test_[a-f0-9]{32}$/.test(expectedName) ||
    connection.db?.databaseName !== expectedName
  ) {
    throw new Error('Refusing to drop a database outside this test run');
  }
  await connection.dropDatabase();
}

const databaseName = testDatabaseName();
const firstOwner = new Types.ObjectId();
const secondOwner = new Types.ObjectId();
const archiveHash = 'a'.repeat(64);
const zip = { kind: 'zip' } as const;
const readyStats = { fileCount: 0, lineCount: 0, symbolCount: 0, edgeCount: 0 };
const passwordHash = 'fixture-hash';
const source = 'export const value = 1;\n';
const sourceDocument = {
  language: 'typescript',
  analysisKind: 'structural' as const,
  content: source,
  byteSize: Buffer.byteLength(source),
  lineCount: 2,
  contentHash: createHash('sha256').update(source).digest('hex'),
};
const reference = {
  specifier: './target',
  kind: 'import' as const,
  line: 1,
  column: 8,
  typeOnly: false,
};

describe('MongoDB persistence', () => {
  let connection: Connection | undefined;
  let models: Awaited<ReturnType<typeof initializeDatabase>>;
  let readyRepoId: Types.ObjectId;
  let otherRepoId: Types.ObjectId;

  beforeAll(async () => {
    const uri = mongoUriSchema.safeParse(process.env.MONGODB_TEST_URI);
    if (!uri.success) {
      throw new Error(
        'Set MONGODB_TEST_URI to a dedicated MongoDB test deployment',
      );
    }
    connection = await connectDatabase(uri.data, databaseName);
    models = await initializeDatabase(connection);
    await models.User.create([
      {
        _id: firstOwner,
        email: 'first@example.test',
        displayName: 'First',
        passwordHash,
      },
      {
        _id: secondOwner,
        email: 'second@example.test',
        displayName: 'Second',
        passwordHash,
      },
    ]);
    const firstRepo = await models.Repository.create({
      ownerId: firstOwner,
      name: 'First repo',
      source: zip,
      status: 'ready',
      stage: 'complete',
      stats: readyStats,
      archiveHash,
    });
    const secondRepo = await models.Repository.create({
      ownerId: secondOwner,
      name: 'Second repo',
      source: zip,
      status: 'ready',
      stage: 'complete',
      stats: readyStats,
      archiveHash,
    });
    readyRepoId = firstRepo._id;
    otherRepoId = secondRepo._id;
  }, 20_000);

  afterAll(async () => {
    if (!connection) return;
    try {
      await dropTestDatabase(connection, databaseName);
    } finally {
      await disconnectDatabase(connection);
    }
  });

  it('connects to the generated database and disconnects a separate client', async () => {
    const uri = mongoUriSchema.parse(process.env.MONGODB_TEST_URI);
    const verificationConnection = await connectDatabase(uri, databaseName);
    try {
      expect(verificationConnection.readyState).toBe(1);
      expect(verificationConnection.db?.databaseName).toBe(databaseName);
      expect(
        await verificationConnection.db?.command({ ping: 1 }),
      ).toMatchObject({ ok: 1 });
      const info = await verificationConnection.db?.command({ buildInfo: 1 });
      console.log(`MongoDB ${info?.version}`);
    } finally {
      await disconnectDatabase(verificationConnection);
    }
    expect(verificationConnection.readyState).toBe(0);
    expect(connection?.readyState).toBe(1);
  });

  it('persists normalized users with timestamps and excludes hashes by default', async () => {
    const user = await models.User.create({
      email: '  EXAMPLE@example.test  ',
      displayName: ' Example ',
      passwordHash,
    });
    expect(user.toJSON()).not.toHaveProperty('passwordHash');
    const saved = await models.User.findById(user._id).lean().orFail();
    expect(saved).toMatchObject({
      email: 'example@example.test',
      displayName: 'Example',
    });
    expect(saved).not.toHaveProperty('passwordHash');
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(saved.updatedAt).toEqual(saved.createdAt);
    const updated = await models.User.findByIdAndUpdate(
      user._id,
      { displayName: 'Updated' },
      { returnDocument: 'after', runValidators: true },
    ).orFail();
    expect(updated.createdAt).toEqual(saved.createdAt);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(
      saved.updatedAt.getTime(),
    );
    const forLogin = await models.User.findById(user._id)
      .select('+passwordHash')
      .orFail();
    expect(forLogin.passwordHash).toBe(passwordHash);
    expect(forLogin.toJSON()).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate normalized email at the database', async () => {
    await expect(
      models.User.create({
        email: '  FIRST@example.test ',
        displayName: 'Duplicate',
        passwordHash,
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('enforces ready snapshot uniqueness per owner during status changes', async () => {
    const common = {
      ownerId: firstOwner,
      name: 'Another repo',
      source: zip,
      archiveHash,
    };
    await expect(
      models.Repository.create({
        ...common,
        status: 'ready',
        stats: readyStats,
      }),
    ).rejects.toMatchObject({ code: 11000 });
    const queued = await models.Repository.create(common);
    expect(queued.status).toBe('queued');
    queued.status = 'ready';
    queued.stage = 'complete';
    queued.stats = readyStats;
    await expect(queued.save()).rejects.toMatchObject({ code: 11000 });
    expect(
      await models.Repository.findOne({
        _id: queued._id,
        ownerId: firstOwner,
      }).lean(),
    ).toMatchObject({ status: 'queued' });
    expect(
      await models.Repository.countDocuments({ archiveHash, status: 'ready' }),
    ).toBe(2);
    expect(
      await models.Repository.findOne({
        ownerId: secondOwner,
        archiveHash,
        status: 'ready',
      }).lean(),
    ).toMatchObject({ _id: otherRepoId, source: zip, stats: readyStats });
  });

  it('queries repository status and recency within an owner boundary', async () => {
    const queued = await models.Repository.create({
      ownerId: firstOwner,
      name: 'Queued fixture',
      source: zip,
    });
    expect(
      await models.Repository.findOne({
        _id: readyRepoId,
        ownerId: secondOwner,
      }),
    ).toBeNull();
    const own = await models.Repository.find({ ownerId: firstOwner })
      .sort({ createdAt: -1 })
      .lean();
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(({ ownerId }) => ownerId.equals(firstOwner))).toBe(true);
    const active = await models.Repository.find({
      ownerId: firstOwner,
      status: { $in: ['queued', 'indexing'] },
    });
    expect(active).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ _id: queued._id, status: 'queued' }),
      ]),
    );
    expect(active.every(({ ownerId }) => ownerId.equals(firstOwner))).toBe(
      true,
    );
  });

  it('records a GitHub snapshot commit when an import becomes ready', async () => {
    const repo = await models.Repository.create({
      ownerId: firstOwner,
      name: 'GitHub fixture',
      source: { kind: 'github', owner: 'test-owner', repo: 'sample' },
    });
    repo.status = 'ready';
    await expect(repo.save()).rejects.toMatchObject({
      name: 'ValidationError',
      errors: { 'source.commitSha': expect.anything() },
    });
    repo.source.commitSha = 'b'.repeat(40);
    repo.stage = 'complete';
    const saved = await repo.save();
    expect(saved.source.commitSha).toBe('b'.repeat(40));
  });

  it('enforces case-sensitive file path uniqueness and hides source by default', async () => {
    const document = {
      ...sourceDocument,
      repositoryId: readyRepoId,
      path: 'src/main.ts',
    };
    const file = await models.File.create(document);
    await expect(models.File.create(document)).rejects.toMatchObject({
      code: 11000,
    });
    await expect(
      models.File.create({ ...document, path: 'src/Main.ts' }),
    ).resolves.toBeDefined();
    await expect(
      models.File.create({ ...document, repositoryId: otherRepoId }),
    ).resolves.toBeDefined();
    const scope = { _id: file._id, repositoryId: readyRepoId };
    expect(await models.File.findOne(scope).lean().orFail()).not.toHaveProperty(
      'content',
    );
    expect(
      await models.File.findOne(scope).select('+content').lean().orFail(),
    ).toMatchObject({ content: source, byteSize: Buffer.byteLength(source) });
    expect(
      await models.File.findOne({ ...scope, repositoryId: otherRepoId }),
    ).toBeNull();
    const empty = await models.File.create({
      ...document,
      path: 'empty.ts',
      content: '',
      byteSize: 0,
      lineCount: 1,
      contentHash: createHash('sha256').digest('hex'),
    });
    expect(empty.content).toBe('');
  });

  it('enforces directed edge uniqueness and supports a repository-scoped reverse lookup', async () => {
    const [from, to] = await Promise.all(
      ['importer.ts', 'target.ts'].map((path) =>
        models.File.create({
          ...sourceDocument,
          repositoryId: readyRepoId,
          path,
        }),
      ),
    );
    if (!from || !to) throw new Error('Fixture files missing');
    const edge = {
      repositoryId: readyRepoId,
      fromFileId: from._id,
      toFileId: to._id,
      references: [reference],
    };
    const saved = await models.Dependency.create(edge);
    await expect(models.Dependency.create(edge)).rejects.toMatchObject({
      code: 11000,
    });
    await models.Dependency.create({
      ...edge,
      fromFileId: to._id,
      toFileId: from._id,
    });
    const incoming = await models.Dependency.find({
      repositoryId: readyRepoId,
      toFileId: to._id,
    }).lean();
    expect(incoming).toMatchObject([
      { _id: saved._id, fromFileId: from._id, references: [reference] },
    ]);
    expect(
      await models.Dependency.find({
        repositoryId: otherRepoId,
        toFileId: to._id,
      }),
    ).toEqual([]);
  });

  it('rejects invalid users, repositories, files and edge evidence', async () => {
    const invalidWrites = [
      () => models.User.create({}),
      () =>
        models.User.create({
          email: 'invalid',
          displayName: 'A',
          passwordHash,
        }),
      () => models.Repository.create({ name: 'Missing owner', source: zip }),
      () =>
        new models.Repository({
          ownerId: firstOwner,
          name: 'R',
          source: zip,
          status: 'running',
        }).save(),
      () =>
        models.Repository.create({
          ownerId: firstOwner,
          name: 'R',
          source: { kind: 'github' },
        }),
      () =>
        models.Repository.create({
          ownerId: firstOwner,
          name: 'R',
          source: zip,
          stats: readyStats,
        }),
      () =>
        models.File.create({
          ...sourceDocument,
          repositoryId: readyRepoId,
          path: '../../host.ts',
        }),
      () =>
        models.File.create({
          ...sourceDocument,
          repositoryId: readyRepoId,
          path: 'missing.ts',
          content: undefined,
        }),
      () =>
        models.File.create({
          ...sourceDocument,
          repositoryId: readyRepoId,
          path: 'size.ts',
          byteSize: 1,
        }),
      () =>
        models.Dependency.create({
          repositoryId: readyRepoId,
          fromFileId: firstOwner,
          toFileId: secondOwner,
          references: [],
        }),
      () =>
        models.Dependency.create({
          repositoryId: readyRepoId,
          fromFileId: firstOwner,
          toFileId: secondOwner,
          references: [{ ...reference, line: 0 }],
        }),
    ];
    for (const write of invalidWrites) {
      await expect(write()).rejects.toMatchObject({ name: 'ValidationError' });
    }
  });

  it('rejects oversized content and evidence and keeps maximal fixture documents below BSON limits', async () => {
    const document = {
      ...sourceDocument,
      repositoryId: readyRepoId,
      path: 'maximum.ts',
    };
    const maxUtf8Text = '界'.repeat(256);
    const maxContent = 'é'.repeat(MAX_FILE_BYTES / 2);
    const symbols = Array.from({ length: MAX_SYMBOLS }, () => ({
      name: maxUtf8Text,
      kind: 'k'.repeat(64),
      line: 1,
      column: 1,
    }));
    const longReference = { ...reference, specifier: maxUtf8Text.repeat(4) };
    const references = Array.from(
      { length: MAX_EDGE_REFERENCES },
      () => longReference,
    );
    const diagnostics = Array.from({ length: MAX_DIAGNOSTICS }, () => ({
      ...longReference,
      status: 'unresolved',
    }));
    const file = new models.File({
      ...document,
      content: maxContent,
      byteSize: Buffer.byteLength(maxContent),
      symbols,
      referenceDiagnostics: diagnostics,
    });
    const edge = new models.Dependency({
      repositoryId: readyRepoId,
      fromFileId: firstOwner,
      toFileId: secondOwner,
      references,
    });
    for (const entry of [file, edge]) {
      await expect(entry.validate()).resolves.toBeUndefined();
      expect(mongo.BSON.calculateObjectSize(entry.toObject())).toBeLessThan(
        16 * 1024 * 1024,
      );
    }
    await expect(
      models.File.create({
        ...document,
        content: maxContent + 'é',
        byteSize: MAX_FILE_BYTES + 2,
      }),
    ).rejects.toMatchObject({
      name: 'ValidationError',
      errors: { content: expect.anything() },
    });
    await expect(
      models.File.create({
        ...document,
        symbols: [
          ...symbols,
          { name: 'extra', kind: 'variable', line: 1, column: 1 },
        ],
      }),
    ).rejects.toMatchObject({
      name: 'ValidationError',
      errors: { symbols: expect.anything() },
    });
    edge.references.push(longReference);
    await expect(edge.validate()).rejects.toMatchObject({
      errors: { references: expect.anything() },
    });
  });

  it('initializes forward and reverse indexes, the partial unique filter and session TTL', async () => {
    expect(await models.Repository.listIndexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { ownerId: 1, createdAt: -1 } }),
        expect.objectContaining({ key: { ownerId: 1, status: 1 } }),
        expect.objectContaining({
          key: { ownerId: 1, archiveHash: 1 },
          unique: true,
          partialFilterExpression: {
            status: 'ready',
            archiveHash: { $type: 'string' },
          },
        }),
      ]),
    );
    expect(await models.Dependency.listIndexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: { repositoryId: 1, fromFileId: 1, toFileId: 1 },
          unique: true,
        }),
        expect.objectContaining({
          key: { repositoryId: 1, toFileId: 1, fromFileId: 1 },
        }),
      ]),
    );
    expect(
      await connection?.db
        ?.collection(SESSION_STORAGE.collectionName)
        .listIndexes()
        .toArray(),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { expires: 1 }, expireAfterSeconds: 0 }),
      ]),
    );
  });

  it('deletes a repository and its children with scoped writes and leaves another owner intact', async () => {
    const repo = await models.Repository.create({
      ownerId: firstOwner,
      name: 'Delete fixture',
      source: zip,
    });
    const file = await models.File.create({
      ...sourceDocument,
      repositoryId: repo._id,
      path: 'main.ts',
    });
    const otherFile = await models.File.create({
      ...sourceDocument,
      repositoryId: otherRepoId,
      path: 'untouched.ts',
    });
    await models.Dependency.create({
      repositoryId: repo._id,
      fromFileId: file._id,
      toFileId: file._id,
      references: [reference],
    });
    expect(
      (
        await models.Repository.deleteOne({
          _id: repo._id,
          ownerId: secondOwner,
        })
      ).deletedCount,
    ).toBe(0);
    const owned = await models.Repository.findOne({
      _id: repo._id,
      ownerId: firstOwner,
    }).orFail();
    expect(
      (await models.Dependency.deleteMany({ repositoryId: owned._id }))
        .deletedCount,
    ).toBe(1);
    expect(
      (await models.File.deleteMany({ repositoryId: owned._id })).deletedCount,
    ).toBe(1);
    expect(
      (
        await models.Repository.deleteOne({
          _id: owned._id,
          ownerId: firstOwner,
        })
      ).deletedCount,
    ).toBe(1);
    expect(await models.Repository.exists({ _id: owned._id })).toBeNull();
    expect(
      await models.Repository.exists({
        _id: otherRepoId,
        ownerId: secondOwner,
      }),
    ).not.toBeNull();
    expect(
      await models.File.exists({
        _id: otherFile._id,
        repositoryId: otherRepoId,
      }),
    ).not.toBeNull();
  });

  it('limits drop cleanup to its generated database and preserves a sibling database', async () => {
    const uri = mongoUriSchema.parse(process.env.MONGODB_TEST_URI);
    const scratchName = testDatabaseName();
    const scratch = await connectDatabase(uri, scratchName);
    try {
      await scratch.db?.collection('sentinels').insertOne({ value: 'scratch' });
      await expect(dropTestDatabase(scratch, databaseName)).rejects.toThrow(
        /Refusing/,
      );
      expect(await scratch.db?.collection('sentinels').countDocuments()).toBe(
        1,
      );
      await dropTestDatabase(scratch, scratchName);
      expect(await scratch.db?.listCollections().toArray()).toEqual([]);
      expect(await models.User.exists({ _id: firstOwner })).not.toBeNull();
    } finally {
      try {
        await dropTestDatabase(scratch, scratchName);
      } finally {
        await disconnectDatabase(scratch);
      }
    }
  });
});
