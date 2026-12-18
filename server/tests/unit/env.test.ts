import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../../src/config/env.js';

const valid = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/uri_database',
  MONGODB_DB: 'atlas',
};

describe('database environment', () => {
  it('keeps the explicit application database separate from the URI defaults', () => {
    expect(parseEnvironment(valid)).toEqual({
      ...valid,
      NODE_ENV: 'development',
    });
  });

  it('rejects missing, malformed and reserved database configuration', () => {
    expect(() => parseEnvironment({})).toThrow(/MONGODB_URI, MONGODB_DB/);
    expect(() => parseEnvironment({ ...valid, NODE_ENV: 'prod' })).toThrow(
      /NODE_ENV/,
    );
    for (const invalid of [
      'admin',
      'local',
      'config',
      'atlas_test_123',
      'invalid/name',
    ]) {
      expect(() => parseEnvironment({ ...valid, MONGODB_DB: invalid })).toThrow(
        /MONGODB_DB/,
      );
    }
  });

  it('reports variable names without exposing invalid connection strings', () => {
    expect(() =>
      parseEnvironment({
        ...valid,
        MONGODB_URI: 'https://user:redacted-test-value@invalid.example',
      }),
    ).toThrow(/^Invalid environment variables: MONGODB_URI$/);
  });
});
