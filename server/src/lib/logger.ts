import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'error' : 'info',
  redact: [
    'password',
    'passwordHash',
    'cookie',
    'authorization',
    'uri',
    'content',
    'req.headers.cookie',
    'req.headers.authorization',
    'res.headers["set-cookie"]',
  ],
});
