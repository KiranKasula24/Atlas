import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../../src/config/env.js';

const valid = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/uri_database',
  MONGODB_DB: 'atlas',
  APP_ORIGIN: 'http://localhost:5173',
  SESSION_SECRET: Buffer.alloc(32, 1).toString('base64url'),
};

describe('database environment', () => {
  it('keeps the explicit application database separate from the URI defaults', () => {
    expect(parseEnvironment(valid)).toEqual({
      ...valid,
      NODE_ENV: 'development',
      PORT: 3000,
    });
  });

  it('rejects missing, malformed and reserved database configuration', () => {
    expect(() => parseEnvironment({})).toThrow(/MONGODB_URI.*MONGODB_DB/);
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

  it('validates canonical origins, HTTPS for production and explicit proxy IPs', () => {
    for (const APP_ORIGIN of [
      'no origin',
      'http://example.test',
      'http://localhost:5173/form',
    ]) {
      expect(() => parseEnvironment({ ...valid, APP_ORIGIN })).toThrow(
        /APP_ORIGIN/,
      );
    }
    expect(() =>
      parseEnvironment({ ...valid, NODE_ENV: 'production' }),
    ).toThrow(/APP_ORIGIN/);
    expect(() =>
      parseEnvironment({ ...valid, TRUST_PROXY_IP: 'loopback' }),
    ).toThrow(/TRUST_PROXY_IP/);
    expect(() =>
      parseEnvironment({ ...valid, APP_ORIGIN: 'https://example.test' }),
    ).toThrow(/TRUST_PROXY_IP/);
    expect(() =>
      parseEnvironment({ ...valid, SESSION_SECRET: 'weak' }),
    ).toThrow(/SESSION_SECRET/);
    expect(
      parseEnvironment({
        ...valid,
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://example.test',
        TRUST_PROXY_IP: '127.0.0.1',
      }),
    ).toMatchObject({ NODE_ENV: 'production', TRUST_PROXY_IP: '127.0.0.1' });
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
