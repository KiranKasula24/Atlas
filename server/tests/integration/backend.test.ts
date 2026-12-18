import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcrypt';
import { Types, type Connection } from 'mongoose';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
  initializeDatabase,
} from '../../src/config/database.js';
import { mongoUriSchema, parseEnvironment } from '../../src/config/env.js';
import { MAX_ARCHIVE_BYTES } from '../../src/modules/ingestion/archive.js';
import {
  IngestionCoordinator,
  recoverImports,
} from '../../src/modules/ingestion/coordinator.js';
import {
  workerArchiveReader,
  type ArchiveReader,
} from '../../src/modules/ingestion/worker.js';
import { zipFixture } from '../fixtures/zip.js';

const databaseName = `atlas_test_${randomUUID().replaceAll('-', '')}`;
const origin = 'http://localhost:5173';
const password = 'atlas-fixture-passphrase';
const fixtureZip = zipFixture([
  { name: 'fixture/src/main.ts', content: 'export const value = 1;' },
  { name: 'fixture/.env', content: 'HIDDEN=fixture' },
]);
const workerUrl = new URL(
  '../../dist/modules/ingestion/archive.worker.js',
  import.meta.url,
);
const api = '/api/v1';
const sameOrigin = { Origin: origin };

function cookie(response: Response) {
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Session cookie was not issued');
  return cookies[0];
}

function credential(cookieHeader: string) {
  return cookieHeader.split(';', 1)[0] ?? '';
}

function sessionId(cookieHeader: string) {
  return (
    decodeURIComponent(credential(cookieHeader).slice('atlas.sid='.length))
      .slice(2)
      .split('.')[0] ?? ''
  );
}

function responseCode(response: Response, code: string) {
  expect(response.body).toMatchObject({
    error: { code, requestId: response.headers['x-request-id'] },
  });
  expect(response.body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
}

describe('M2 backend with MongoDB', () => {
  let connection: Connection | undefined;
  let models: Awaited<ReturnType<typeof initializeDatabase>>;
  let environment: ReturnType<typeof parseEnvironment>;
  let directory: string;
  let coordinator: IngestionCoordinator;
  let app: ReturnType<typeof createApp>;
  const emails = [
    'first@atlas.test',
    'second@atlas.test',
    'third@atlas.test',
    'fourth@atlas.test',
  ];
  const cookies: string[] = [];
  let firstId: string;

  beforeAll(async () => {
    const uri = mongoUriSchema.safeParse(process.env.MONGODB_TEST_URI);
    if (!uri.success)
      throw new Error(
        'Set MONGODB_TEST_URI to a dedicated MongoDB test deployment',
      );
    environment = parseEnvironment({
      NODE_ENV: 'test',
      MONGODB_URI: uri.data,
      MONGODB_DB: 'atlas',
      APP_ORIGIN: origin,
      SESSION_SECRET: randomBytes(32).toString('base64url'),
    });
    connection = await connectDatabase(uri.data, databaseName);
    models = await initializeDatabase(connection);
    directory = await mkdtemp(join(tmpdir(), 'atlas-m2-uploads-'));
    await recoverImports(models, directory);
    coordinator = new IngestionCoordinator(
      models,
      directory,
      workerArchiveReader(workerUrl),
    );
    app = makeApp(coordinator);
    for (const [index, email] of emails.entries()) {
      const result = await request(app)
        .post(`${api}/auth/register`)
        .set(sameOrigin)
        .send({ email, displayName: `Fixture ${index}`, password })
        .expect(201);
      cookies.push(cookie(result));
      if (index === 0) firstId = result.body.data.id;
    }
  }, 25_000);

  afterAll(async () => {
    try {
      if (coordinator) await coordinator.stop();
      if (connection) {
        try {
          if (
            !/^atlas_test_[a-f0-9]{32}$/.test(databaseName) ||
            connection.db?.databaseName !== databaseName
          ) {
            throw new Error(
              'Refusing to drop a database outside this test run',
            );
          }
          await connection.dropDatabase();
        } finally {
          await disconnectDatabase(connection);
        }
      }
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  });

  function makeApp(ingestion: IngestionCoordinator, live = connection) {
    if (!live) throw new Error('Integration database unavailable');
    return createApp({ environment, connection: live, models, ingestion });
  }

  function sessionCookie(index = 0) {
    const saved = cookies[index];
    if (!saved) throw new Error('Fixture session unavailable');
    return credential(saved);
  }

  function upload(
    bytes = fixtureZip,
    index = 0,
    target = app,
    name = 'Fixture ZIP',
  ) {
    return request(target)
      .post(`${api}/repositories/import`)
      .set(sameOrigin)
      .set('Cookie', sessionCookie(index))
      .field('name', name)
      .attach('archive', bytes, 'untrusted.zip');
  }

  async function failed(id: string, code: string, index = 0, target = app) {
    await vi.waitFor(
      async () => {
        const response = await request(target)
          .get(`${api}/repositories/${id}`)
          .set('Cookie', sessionCookie(index))
          .expect(200);
        expect(response.body.data).toMatchObject({
          status: 'failed',
          error: { code },
        });
      },
      { timeout: 8000 },
    );
  }

  it('stores a cost-12 bcrypt hash and emits a safe current-user DTO with a local cookie', async () => {
    expect(cookies[0]).toMatch(/HttpOnly/i);
    expect(cookies[0]).toMatch(/SameSite=Lax/i);
    expect(cookies[0]).not.toMatch(/; Secure/i);
    const row = await models.User.findById(firstId)
      .select('+passwordHash')
      .orFail();
    expect(bcrypt.getRounds(row.passwordHash)).toBe(12);
    expect(await bcrypt.compare(password, row.passwordHash)).toBe(true);
    const reply = await request(app)
      .get(`${api}/auth/me`)
      .set('Cookie', sessionCookie())
      .expect(200);
    expect(reply.body).toEqual({
      data: { id: firstId, email: emails[0], displayName: 'Fixture 0' },
    });
    expect(await models.User.findById(firstId).lean()).not.toHaveProperty(
      'passwordHash',
    );
  });

  it('regenerates login sessions, persists them across app creation and invalidates logout', async () => {
    const before = sessionCookie();
    const reply = await request(app)
      .post(`${api}/auth/login`)
      .set(sameOrigin)
      .set('Cookie', before)
      .send({ email: ' FIRST@ATLAS.TEST ', password })
      .expect(200);
    const renewed = cookie(reply);
    expect(credential(renewed)).not.toBe(before);
    await request(app).get(`${api}/auth/me`).set('Cookie', before).expect(401);
    cookies[0] = renewed;
    const sessions = connection?.db?.collection<{ _id: string; expires: Date }>(
      'sessions',
    );
    const id = sessionId(renewed);
    const persisted = await sessions?.findOne({ _id: id });
    expect(persisted?.expires.getTime()).toBeGreaterThan(
      Date.now() + 23 * 60 * 60_000,
    );
    const recreated = makeApp(coordinator);
    await request(recreated)
      .get(`${api}/auth/me`)
      .set('Cookie', sessionCookie())
      .expect(200);
    expect((await sessions?.findOne({ _id: id }))?.expires).toEqual(
      persisted?.expires,
    );
    const logout = await request(recreated)
      .post(`${api}/auth/logout`)
      .set(sameOrigin)
      .set('Cookie', sessionCookie())
      .expect(200);
    expect(logout.body).toEqual({ data: { loggedOut: true } });
    expect(cookie(logout)).toMatch(/^atlas\.sid=;/);
    expect(await sessions?.findOne({ _id: id })).toBeNull();
    await request(app)
      .get(`${api}/auth/me`)
      .set('Cookie', sessionCookie())
      .expect(401);
    cookies[0] = cookie(
      await request(app)
        .post(`${api}/auth/login`)
        .set(sameOrigin)
        .send({ email: emails[0], password })
        .expect(200),
    );
  });

  it('rejects expired sessions and returns the same error for unknown users and wrong passwords', async () => {
    const expired = cookie(
      await request(app)
        .post(`${api}/auth/login`)
        .set(sameOrigin)
        .send({ email: emails[0], password })
        .expect(200),
    );
    const changed = await connection?.db
      ?.collection<{ _id: string; expires: Date }>('sessions')
      .updateOne(
        { _id: sessionId(expired) },
        { $set: { expires: new Date(0) } },
      );
    expect(changed?.modifiedCount).toBe(1);
    responseCode(
      await request(app)
        .get(`${api}/auth/me`)
        .set('Cookie', credential(expired))
        .expect(401),
      'UNAUTHENTICATED',
    );
    for (const email of [emails[0], 'unknown@atlas.test']) {
      const result = await request(app)
        .post(`${api}/auth/login`)
        .set(sameOrigin)
        .send({ email, password: 'a-wrong-passphrase' })
        .expect(401);
      responseCode(result, 'INVALID_CREDENTIALS');
      expect(result.body.error.message).toBe('Invalid email or password.');
    }
  });

  it('validates origins, authentication, JSON, ObjectIds and byte limits with safe envelopes', async () => {
    for (const headers of [{}, { Origin: 'https://other.test' }]) {
      const result = await request(app)
        .post(`${api}/auth/login`)
        .set(headers)
        .send({ email: emails[0], password })
        .expect(403);
      responseCode(result, 'FORBIDDEN_ORIGIN');
    }
    responseCode(
      await request(app).get(`${api}/repositories`).expect(401),
      'UNAUTHENTICATED',
    );
    responseCode(
      await request(app)
        .get(`${api}/repositories/invalid-id`)
        .set('Cookie', sessionCookie())
        .expect(400),
      'VALIDATION_ERROR',
    );
    responseCode(
      await request(app)
        .get(`${api}/repositories?pageSize=101`)
        .set('Cookie', sessionCookie())
        .expect(400),
      'VALIDATION_ERROR',
    );
    responseCode(
      await request(app)
        .post(`${api}/auth/login`)
        .set(sameOrigin)
        .type('json')
        .send('{"bad"')
        .expect(400),
      'VALIDATION_ERROR',
    );
    responseCode(
      await request(app)
        .post(`${api}/auth/login`)
        .set(sameOrigin)
        .send({ email: 'x'.repeat(66_000) })
        .expect(413),
      'REQUEST_TOO_LARGE',
    );
    const registrationApp = makeApp(coordinator);
    for (const invalid of ['too short', '🙂'.repeat(6), 'é'.repeat(37)]) {
      responseCode(
        await request(registrationApp)
          .post(`${api}/auth/register`)
          .set(sameOrigin)
          .send({
            email: 'new@atlas.test',
            displayName: 'New',
            password: invalid,
          })
          .expect(400),
        'VALIDATION_ERROR',
      );
    }
    responseCode(
      await request(registrationApp)
        .post(`${api}/auth/register`)
        .set(sameOrigin)
        .send({ email: emails[0], displayName: 'Duplicate', password })
        .expect(409),
      'EMAIL_EXISTS',
    );
    const health = await request(app).get(`${api}/health`).expect(200);
    expect(health.body).toEqual({ data: { status: 'ok' } });
    expect(health.headers['x-content-type-options']).toBe('nosniff');
  });

  it('validates a ZIP through the compiled worker, records genuine progress and protects repository status', async () => {
    const accepted = await upload().expect(202);
    const id = accepted.body.data.id;
    expect(accepted.body.data.status).toBe('queued');
    await failed(id, 'INDEXER_UNAVAILABLE');
    const detail = await request(app)
      .get(`${api}/repositories/${id}`)
      .set('Cookie', sessionCookie())
      .expect(200);
    expect(detail.body.data).toMatchObject({
      stage: 'analysis-unavailable',
      counters: { filesDiscovered: 2, filesIndexed: 0, bytesIndexed: 0 },
      diagnosticSummary: { skippedFiles: 1 },
    });
    for (const privateKey of ['ownerId', 'archiveHash', 'stats', 'content'])
      expect(detail.body.data).not.toHaveProperty(privateKey);
    expect(await models.File.countDocuments({ repositoryId: id })).toBe(0);
    expect(await models.Dependency.countDocuments({ repositoryId: id })).toBe(
      0,
    );
    responseCode(
      await request(app)
        .get(`${api}/repositories/${id}`)
        .set('Cookie', sessionCookie(1))
        .expect(404),
      'NOT_FOUND',
    );
    const other = await request(app)
      .get(`${api}/repositories`)
      .set('Cookie', sessionCookie(1))
      .expect(200);
    expect(other.body.data).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });
    const own = await request(app)
      .get(`${api}/repositories?page=1&pageSize=1`)
      .set('Cookie', sessionCookie())
      .expect(200);
    expect(own.body.data.items[0]).toMatchObject({
      id,
      name: 'Fixture ZIP',
      status: 'failed',
    });
    await vi.waitFor(async () => expect(await readdir(directory)).toEqual([]));
  });

  it('issues a Secure cookie through the configured HTTPS proxy and enforces the registration rate limit', async () => {
    if (!connection) throw new Error('Integration database unavailable');
    const secureApp = createApp({
      environment: {
        ...environment,
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://atlas.example.test',
        TRUST_PROXY_IP: '127.0.0.1',
      },
      connection,
      models,
      ingestion: coordinator,
    });
    const reply = await request(secureApp)
      .post(`${api}/auth/login`)
      .set({
        Origin: 'https://atlas.example.test',
        'X-Forwarded-Proto': 'https',
      })
      .send({ email: emails[0], password })
      .expect(200);
    expect(cookie(reply)).toMatch(/; Secure/);
    const limitedApp = makeApp(coordinator);
    for (let attempt = 0; attempt < 5; attempt++) {
      await request(limitedApp)
        .post(`${api}/auth/register`)
        .set(sameOrigin)
        .send({})
        .expect(400);
    }
    const blocked = await request(limitedApp)
      .post(`${api}/auth/register`)
      .set(sameOrigin)
      .send({})
      .expect(429);
    responseCode(blocked, 'RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('unlinks a partially received archive when the client disconnects', async () => {
    const listener = app.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string')
      throw new Error('Expected a loopback listener');
    const owner = await models.User.findOne({ email: emails[3] })
      .select('_id')
      .orFail();
    const ownerId = owner._id.toString();
    const before = await models.Repository.countDocuments({ ownerId });
    const client = httpRequest({
      host: '127.0.0.1',
      port: address.port,
      method: 'POST',
      path: `${api}/repositories/import`,
      headers: {
        ...sameOrigin,
        Cookie: sessionCookie(3),
        'Content-Type': 'multipart/form-data; boundary=atlas-fixture',
      },
    });
    client.on('error', () => {});
    try {
      client.write(
        '--atlas-fixture\r\nContent-Disposition: form-data; name="archive"; filename="partial.zip"\r\nContent-Type: application/zip\r\n\r\n',
      );
      client.write(fixtureZip);
      await vi.waitFor(async () =>
        expect(await readdir(directory)).toHaveLength(1),
      );
      client.destroy();
      await vi.waitFor(async () =>
        expect(await readdir(directory)).toEqual([]),
      );
      await vi.waitFor(() => coordinator.reserve(ownerId).release());
      expect(await models.Repository.countDocuments({ ownerId })).toBe(before);
    } finally {
      client.destroy();
      await new Promise<void>((resolve) => listener.close(() => resolve()));
    }
  });

  it('cleans malformed, oversized and rejected uploads and leaves the owner slot available', async () => {
    const rejected = await upload(Buffer.alloc(MAX_ARCHIVE_BYTES + 1)).expect(
      413,
    );
    responseCode(rejected, 'ARCHIVE_TOO_LARGE');
    responseCode(
      await upload(fixtureZip, 0, app, ' ').expect(400),
      'VALIDATION_ERROR',
    );
    responseCode(
      await request(app)
        .post(`${api}/repositories/import`)
        .set(sameOrigin)
        .set('Cookie', sessionCookie())
        .send({ githubUrl: 'https://github.com/example/demo' })
        .expect(415),
      'UNSUPPORTED_MEDIA_TYPE',
    );
    const accepted = await upload(Buffer.from('malformed')).expect(202);
    await failed(accepted.body.data.id, 'INVALID_ARCHIVE');
    await vi.waitFor(async () => expect(await readdir(directory)).toEqual([]));
  });

  it('reserves one job per owner, caps the queue at three and safely stops queued and running jobs', async () => {
    const waiting: ArchiveReader = async (_path, signal) => {
      signal.throwIfAborted();
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        }),
      );
    };
    const queue = new IngestionCoordinator(models, directory, waiting);
    const target = makeApp(queue);
    try {
      const results = await Promise.all(
        [0, 1, 2].map((index) => upload(fixtureZip, index, target).expect(202)),
      );
      responseCode(
        await upload(fixtureZip, 0, target).expect(409),
        'IMPORT_ACTIVE',
      );
      const capacity = await upload(fixtureZip, 3, target).expect(429);
      responseCode(capacity, 'IMPORT_CAPACITY');
      await vi.waitFor(async () => {
        const active = await models.Repository.find({
          _id: { $in: results.map((result) => result.body.data.id) },
        }).lean();
        expect(active.filter((row) => row.status === 'indexing')).toHaveLength(
          1,
        );
        expect(active.filter((row) => row.status === 'queued')).toHaveLength(2);
      });
      await queue.stop();
      for (const [index, result] of results.entries())
        await failed(result.body.data.id, 'IMPORT_INTERRUPTED', index, target);
      expect(await readdir(directory)).toEqual([]);
    } finally {
      await queue.stop();
    }
  });

  it('fails timed-out and crashed work and allows the slot to be reused', async () => {
    const waitOrCrash: ArchiveReader = vi
      .fn<ArchiveReader>()
      .mockImplementationOnce(
        async (_path, signal) =>
          new Promise((_resolve, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), {
              once: true,
            }),
          ),
      )
      .mockRejectedValueOnce(new Error('private fixture failure'));
    const queue = new IngestionCoordinator(
      models,
      directory,
      waitOrCrash,
      undefined,
      150,
    );
    const target = makeApp(queue);
    try {
      const timeout = await upload(fixtureZip, 3, target).expect(202);
      await failed(timeout.body.data.id, 'IMPORT_TIMEOUT', 3, target);
      await vi.waitFor(async () =>
        expect(await readdir(directory)).toEqual([]),
      );
      const crash = await upload(fixtureZip, 3, target).expect(202);
      await failed(crash.body.data.id, 'IMPORT_WORKER_FAILED', 3, target);
      const status = await request(target)
        .get(`${api}/repositories/${crash.body.data.id}`)
        .set('Cookie', sessionCookie(3));
      expect(JSON.stringify(status.body)).not.toContain(
        'private fixture failure',
      );
      await vi.waitFor(async () =>
        expect(await readdir(directory)).toEqual([]),
      );
    } finally {
      await queue.stop();
    }
  });

  it('recovers interrupted rows and stale archives and leaves unrelated rows and files alone', async () => {
    const ownerId = new Types.ObjectId(firstId);
    const interrupted = await models.Repository.create({
      ownerId,
      name: 'Interrupted',
      source: { kind: 'zip' },
      status: 'indexing',
    });
    const deleting = await models.Repository.create({
      ownerId,
      name: 'Deleting',
      source: { kind: 'zip' },
      status: 'deleting',
    });
    const preserved = await models.Repository.create({
      ownerId,
      name: 'Preserved',
      source: { kind: 'zip' },
      status: 'failed',
    });
    const file = await models.File.create({
      repositoryId: interrupted._id,
      path: 'sample.ts',
      language: 'typescript',
      content: '',
      analysisKind: 'structural',
      byteSize: 0,
      lineCount: 1,
      contentHash: createHash('sha256').digest('hex'),
    });
    await models.Dependency.create({
      repositoryId: interrupted._id,
      fromFileId: file._id,
      toFileId: file._id,
      references: [
        {
          specifier: './sample',
          kind: 'import',
          line: 1,
          column: 1,
          typeOnly: false,
        },
      ],
    });
    await writeFile(join(directory, `${randomUUID()}.zip`), fixtureZip);
    const marker = join(directory, 'unrelated.txt');
    await writeFile(marker, 'preserved');
    await recoverImports(models, directory);
    expect(
      await models.File.countDocuments({ repositoryId: interrupted._id }),
    ).toBe(0);
    expect(
      await models.Dependency.countDocuments({ repositoryId: interrupted._id }),
    ).toBe(0);
    expect(
      await models.Repository.findById(interrupted._id).lean(),
    ).toMatchObject({
      status: 'failed',
      error: { code: 'IMPORT_INTERRUPTED' },
    });
    expect(await models.Repository.findById(deleting._id)).toBeNull();
    expect(
      await models.Repository.exists({ _id: preserved._id }),
    ).not.toBeNull();
    expect(await readdir(directory)).toEqual(['unrelated.txt']);
    await rm(marker);
    responseCode(await upload().expect(409), 'REPOSITORY_LIMIT');
  });

  it('returns safe database-unavailable responses when its MongoDB connection closes', async () => {
    const extra = await connectDatabase(environment.MONGODB_URI, databaseName);
    const target = makeApp(coordinator, extra);
    await disconnectDatabase(extra);
    responseCode(
      await request(target).get(`${api}/health`).expect(503),
      'DATABASE_UNAVAILABLE',
    );
    responseCode(
      await request(target)
        .get(`${api}/repositories`)
        .set('Cookie', sessionCookie())
        .expect(503),
      'DATABASE_UNAVAILABLE',
    );
  });
});
