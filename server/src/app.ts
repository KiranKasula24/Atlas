import MongoStore from 'connect-mongo';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import type { Connection } from 'mongoose';
import { type initializeDatabase, SESSION_STORAGE } from './config/database.js';
import type { Environment } from './config/env.js';
import { AppError, databaseUnavailable } from './lib/app-error.js';
import {
  handleError,
  limiter,
  requestContext,
  requireOrigin,
} from './middleware/http.js';
import { authRoutes, sessionName } from './modules/auth/auth.routes.js';
import type { IngestionCoordinator } from './modules/ingestion/coordinator.js';
import { repositoryRoutes } from './modules/repositories/repository.routes.js';

export function createApp({
  environment,
  connection,
  models,
  ingestion,
  acceptingRequests = () => true,
}: {
  environment: Environment;
  connection: Connection;
  models: Awaited<ReturnType<typeof initializeDatabase>>;
  ingestion: IngestionCoordinator;
  acceptingRequests?: () => boolean;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', environment.TRUST_PROXY_IP ?? false);
  app.set('query parser', 'simple');
  app.use(requestContext);
  const secure = new URL(environment.APP_ORIGIN).protocol === 'https:';
  app.use(
    helmet({
      strictTransportSecurity: secure,
      contentSecurityPolicy: {
        directives: {
          'script-src': ["'self'"],
          'worker-src': ["'self'", 'blob:'],
          'upgrade-insecure-requests': secure ? [] : null,
        },
      },
    }),
  );

  function checkDatabase() {
    if (!acceptingRequests() || connection.readyState !== 1 || !connection.db)
      throw databaseUnavailable();
    return connection.db;
  }

  const api = express.Router();
  api.use(limiter(60_000, 180));
  api.get('/health', async (_req, res) => {
    try {
      await checkDatabase().command({ ping: 1 }, { timeoutMS: 1000 });
    } catch {
      throw databaseUnavailable();
    }
    res.json({ data: { status: 'ok' } });
  });
  api.use(requireOrigin(environment.APP_ORIGIN));
  api.use((_req, _res, next) => {
    checkDatabase();
    next();
  });
  api.use(express.json({ limit: '64kb', inflate: false }));

  const cookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
  } as const;
  const store = MongoStore.create({
    ...SESSION_STORAGE,
    client: connection.getClient(),
    dbName: connection.name,
    touchAfter: SESSION_STORAGE.ttl,
  });
  api.use(
    session({
      name: sessionName,
      secret: environment.SESSION_SECRET,
      store,
      saveUninitialized: false,
      resave: false,
      rolling: false,
      cookie: { ...cookie, maxAge: SESSION_STORAGE.ttl * 1000 },
    }),
  );
  api.use('/auth', authRoutes(models.User, cookie));
  api.use('/repositories', repositoryRoutes(models, ingestion));
  app.use('/api/v1', api);

  const clientDirectory = fileURLToPath(
    new URL('../../client/dist/', import.meta.url),
  );
  if (
    existsSync(
      fileURLToPath(new URL('../../client/dist/index.html', import.meta.url)),
    )
  ) {
    const assets = express.static(clientDirectory, {
      index: false,
      redirect: false,
      dotfiles: 'deny',
    });
    const isApi = (path: string) => /^\/api(?:\/|$)/i.test(path);
    app.use((req, res, next) => {
      if (isApi(req.path)) return next();
      assets(req, res, next);
    });
    app.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        isApi(req.path) ||
        !req.get('accept')?.includes('text/html')
      )
        return next();
      res.sendFile('index.html', { root: clientDirectory }, (error) => {
        if (error) next(error);
      });
    });
  }
  app.use((_req, _res, next) =>
    next(new AppError(404, 'NOT_FOUND', 'Endpoint not found.')),
  );
  app.use(handleError);
  return app;
}
