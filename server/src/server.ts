import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.js';
import {
  connectDatabase,
  disconnectDatabase,
  initializeDatabase,
} from './config/database.js';
import { parseEnvironment } from './config/env.js';
import { logger } from './lib/logger.js';
import {
  IngestionCoordinator,
  recoverImports,
} from './modules/ingestion/coordinator.js';

async function start() {
  const environment = parseEnvironment();
  const connection = await connectDatabase(
    environment.MONGODB_URI,
    environment.MONGODB_DB,
  );
  connection.on('error', () =>
    logger.error(
      { code: 'DATABASE_CONNECTION_ERROR' },
      'MongoDB connection error',
    ),
  );
  try {
    const models = await initializeDatabase(connection);
    const directory = join(tmpdir(), `atlas-uploads-${environment.MONGODB_DB}`);
    await recoverImports(models, directory);
    const ingestion = new IngestionCoordinator(models, directory);
    let shuttingDown = false;
    const app = createApp({
      environment,
      connection,
      models,
      ingestion,
      acceptingRequests: () => !shuttingDown,
    });
    const server = createServer(
      {
        headersTimeout: 10_000,
        requestTimeout: 35_000,
        connectionsCheckingInterval: 1_000,
      },
      app,
    );
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(environment.PORT, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    logger.info({ port: environment.PORT }, 'Atlas listening');
    const shutdown = async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      const deadline = setTimeout(() => {
        server.closeAllConnections();
        logger.error(
          { code: 'SHUTDOWN_TIMEOUT' },
          'Shutdown exceeded its deadline',
        );
        process.exit(1);
      }, 15_000);
      try {
        const results = await Promise.allSettled([
          new Promise<void>((resolve, reject) =>
            server.close((error) => (error ? reject(error) : resolve())),
          ),
          ingestion.stop(),
        ]);
        await disconnectDatabase(connection);
        if (results.some((result) => result.status === 'rejected'))
          throw new Error('Shutdown did not drain cleanly');
      } catch {
        logger.error({ code: 'SHUTDOWN_FAILED' }, 'Shutdown failed');
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    };
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
    server.on('error', () => {
      logger.error({ code: 'HTTP_SERVER_FAILED' }, 'HTTP server failed');
      process.exitCode = 1;
      void shutdown();
    });
  } catch (error) {
    await disconnectDatabase(connection);
    throw error;
  }
}

void start().catch(() => {
  logger.error(
    { code: 'STARTUP_FAILED' },
    'Atlas could not start. Check environment fields, database access and port availability.',
  );
  process.exitCode = 1;
});
