import { createConnection, type Connection } from 'mongoose';
import { userSchema } from '../modules/auth/user.model.js';
import { dependencySchema } from '../modules/indexing/dependency.model.js';
import { fileSchema } from '../modules/indexing/file.model.js';
import { repositorySchema } from '../modules/repositories/repository.model.js';

export const SESSION_STORAGE = {
  collectionName: 'sessions',
  ttl: 24 * 60 * 60,
  autoRemove: 'disabled',
} as const;

export async function connectDatabase(uri: string, databaseName: string) {
  const connection = createConnection();
  try {
    await connection.openUri(uri, {
      dbName: databaseName,
      serverSelectionTimeoutMS: 5_000,
      autoIndex: false,
      autoCreate: false,
      bufferCommands: false,
    });
    return connection;
  } catch (error) {
    await disconnectDatabase(connection);
    // Driver error messages may include details about the connection string or topology.
    const category = error instanceof Error ? error.name : 'unknown error';
    throw new Error(`MongoDB connection failed (${category})`);
  }
}

export async function disconnectDatabase(connection: Connection) {
  // Destroy closes the client and removes this dedicated connection from Mongoose.
  await connection.destroy();
}

export async function initializeDatabase(connection: Connection) {
  if (connection.readyState !== 1 || !connection.db) {
    throw new Error('MongoDB must be connected before initializing indexes');
  }
  const models = {
    User: connection.model('User', userSchema),
    Repository: connection.model('Repository', repositorySchema),
    File: connection.model('File', fileSchema),
    Dependency: connection.model('Dependency', dependencySchema),
  };
  // Explicit creation waits for uniqueness to be enforced before persistence is exposed.
  // createIndexes preserves any indexes separately managed by the database operator.
  for (const model of Object.values(models)) {
    await model.createIndexes();
  }
  await connection.db
    .collection(SESSION_STORAGE.collectionName)
    .createIndex({ expires: 1 }, { name: 'expires_1', expireAfterSeconds: 0 });
  return models;
}
