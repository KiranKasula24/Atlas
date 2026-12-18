import { randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { mongo } from 'mongoose';
import { z } from 'zod';
import { AppError, databaseUnavailable } from '../lib/app-error.js';
import { logger } from '../lib/logger.js';

export const requestContext: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const started = performance.now();
  res.locals.requestId = requestId;
  res.set('X-Request-Id', requestId).set('Cache-Control', 'no-store');
  res.once('finish', () => {
    logger.info(
      {
        requestId,
        method: req.method,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      },
      'Request finished',
    );
  });
  next();
};

export function requireOrigin(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.get('origin') !== origin
    ) {
      return next(
        new AppError(
          403,
          'FORBIDDEN_ORIGIN',
          'The request origin is forbidden.',
        ),
      );
    }
    next();
  };
}

export function limiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Too many requests. Try again later.',
        ),
      ),
  });
}

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'The request contains invalid fields.',
    );
  return parsed.data;
}

export function errorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
}

export const handleError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) return next(error);
  const type =
    typeof error === 'object' && error !== null && 'type' in error
      ? error.type
      : undefined;
  let problem = new AppError(
    500,
    'INTERNAL_ERROR',
    'An unexpected error occurred.',
  );
  if (error instanceof AppError) problem = error;
  else if (type === 'entity.parse.failed')
    problem = new AppError(400, 'VALIDATION_ERROR', 'Malformed JSON.');
  else if (type === 'entity.too.large')
    problem = new AppError(
      413,
      'REQUEST_TOO_LARGE',
      'The request body is too large.',
    );
  else if (type === 'encoding.unsupported' || type === 'charset.unsupported')
    problem = new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Unsupported request encoding.',
    );
  else if (
    error instanceof mongo.MongoNetworkError ||
    error instanceof mongo.MongoServerSelectionError ||
    error instanceof mongo.MongoOperationTimeoutError ||
    error instanceof mongo.MongoNotConnectedError ||
    error instanceof mongo.MongoTopologyClosedError ||
    (error instanceof Error && error.name === 'MongooseServerSelectionError')
  )
    problem = databaseUnavailable();
  if (problem.code === 'IMPORT_CAPACITY') res.set('Retry-After', '5');
  if (problem.status >= 500)
    logger.error(
      { requestId: res.locals.requestId, code: problem.code },
      'Request failed',
    );
  res.status(problem.status).json({
    error: {
      code: problem.code,
      message: problem.message,
      requestId: res.locals.requestId,
    },
  });
};
