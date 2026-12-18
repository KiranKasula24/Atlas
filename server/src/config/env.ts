import mongoose from 'mongoose';
import { z } from 'zod';

export const mongoUriSchema = z.string().refine((uri) => {
  try {
    // The driver validates the connection string here without opening a connection.
    new mongoose.mongo.MongoClient(uri);
    return true;
  } catch {
    return false;
  }
}, 'Expected a valid MongoDB connection string');

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  MONGODB_URI: mongoUriSchema,
  MONGODB_DB: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,62}$/)
    .refine(
      (name) =>
        !['admin', 'local', 'config'].includes(name) &&
        !name.startsWith('atlas_test_'),
      'Expected an application database name outside reserved namespaces',
    ),
});

export function parseEnvironment(input: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const invalidKeys = [
      ...new Set(result.error.issues.map(({ path }) => path.join('.'))),
    ];
    throw new Error(`Invalid environment variables: ${invalidKeys.join(', ')}`);
  }
  return result.data;
}
