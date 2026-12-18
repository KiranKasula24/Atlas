import { isIP } from 'node:net';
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

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    MONGODB_URI: mongoUriSchema,
    PORT: z
      .string()
      .regex(/^\d{1,5}$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(65535))
      .default(3000),
    APP_ORIGIN: z.string().refine((origin) => {
      try {
        const url = new URL(origin);
        return (
          ['http:', 'https:'].includes(url.protocol) && url.origin === origin
        );
      } catch {
        return false;
      }
    }, 'Expected a canonical HTTP or HTTPS origin'),
    SESSION_SECRET: z.string().refine((value) => {
      const bytes = Buffer.from(value, 'base64url');
      return bytes.length >= 32 && bytes.toString('base64url') === value;
    }, 'Expected at least 32 random bytes encoded as base64url'),
    TRUST_PROXY_IP: z
      .string()
      .refine((value) => isIP(value) !== 0, 'Expected one explicit proxy IP')
      .optional(),
    MONGODB_DB: z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,62}$/)
      .refine(
        (name) =>
          !['admin', 'local', 'config'].includes(name) &&
          !name.startsWith('atlas_test_'),
        'Expected an application database name outside reserved namespaces',
      ),
  })
  .superRefine((env, context) => {
    if (!URL.canParse(env.APP_ORIGIN)) return;
    const url = new URL(env.APP_ORIGIN);
    if (url.protocol === 'https:' && !env.TRUST_PROXY_IP) {
      context.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY_IP'],
        message: 'HTTPS requires the exact reverse proxy IP',
      });
    }
    if (
      url.protocol !== 'https:' &&
      (env.NODE_ENV === 'production' ||
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'HTTPS is required outside local development',
      });
    }
  });

export type Environment = z.output<typeof envSchema>;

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
