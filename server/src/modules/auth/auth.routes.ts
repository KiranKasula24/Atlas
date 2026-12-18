import bcrypt from 'bcrypt';
import { Router, type RequestHandler } from 'express';
import type { CookieOptions } from 'express';
import { z } from 'zod';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';
import { errorCode, limiter, parseInput } from '../../middleware/http.js';

declare module 'express-session' {
  interface SessionData {
    userId: string;
  }
}

type UserModel = Awaited<ReturnType<typeof initializeDatabase>>['User'];
const sessionName = 'atlas.sid';
const password = z
  .string()
  .refine(
    (value) =>
      Buffer.byteLength(value, 'utf8') <= 72 && [...value].length >= 12,
  );
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password,
});
const registration = credentials.extend({
  displayName: z.string().trim().min(1).max(80),
});
const unauthenticated = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
const bcryptCost = 12;
// A fixed cost-12 hash keeps failed comparisons on the same bcrypt path when no user exists.
const absentUserHash =
  '$2b$12$noeHvC9qJN6/e4HWSTXRF.bnSSQa5gQYHGldxh3TC/Xoy7lVOG5OK';

function userDto(user: {
  _id: { toString(): string };
  email: string;
  displayName: string;
}) {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
  };
}

export function requireUser(User: UserModel): RequestHandler {
  return async (req, res, next) => {
    const id = req.session.userId;
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id))
      throw unauthenticated();
    const user = await User.findById(id).select('email displayName').lean();
    if (!user) throw unauthenticated();
    res.locals.user = userDto(user);
    next();
  };
}

export function authRoutes(User: UserModel, cookie: CookieOptions) {
  const routes = Router();
  const jsonOnly: RequestHandler = (req, _res, next) => {
    if (!req.is('application/json'))
      throw new AppError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Expected application/json.',
      );
    next();
  };
  const beginSession = async (
    req: Parameters<RequestHandler>[0],
    id: string,
  ) => {
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((error) => (error ? reject(error) : resolve())),
    );
    req.session.userId = id;
    await new Promise<void>((resolve, reject) =>
      req.session.save((error) => (error ? reject(error) : resolve())),
    );
  };

  routes.post(
    '/register',
    limiter(15 * 60_000, 5),
    jsonOnly,
    async (req, res) => {
      const input = parseInput(registration, req.body);
      const passwordHash = await bcrypt.hash(input.password, bcryptCost);
      const user = await User.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash,
      }).catch((error: unknown) => {
        if (errorCode(error) === 11000)
          throw new AppError(
            409,
            'EMAIL_EXISTS',
            'An account already uses that email.',
          );
        throw error;
      });
      const data = userDto(user);
      await beginSession(req, data.id);
      res.status(201).json({ data });
    },
  );

  routes.post(
    '/login',
    limiter(15 * 60_000, 10),
    jsonOnly,
    async (req, res) => {
      const input = parseInput(credentials, req.body);
      const user = await User.findOne({ email: input.email })
        .select('+passwordHash')
        .lean();
      const matches = await bcrypt.compare(
        input.password,
        user?.passwordHash ?? absentUserHash,
      );
      if (!user || !matches)
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid email or password.',
        );
      const data = userDto(user);
      await beginSession(req, data.id);
      res.json({ data });
    },
  );

  routes.post('/logout', async (req, res) => {
    await new Promise<void>((resolve, reject) =>
      req.session.destroy((error) => (error ? reject(error) : resolve())),
    );
    res.clearCookie(sessionName, cookie).json({ data: { loggedOut: true } });
  });

  routes.get('/me', requireUser(User), (_req, res) =>
    res.json({ data: res.locals.user }),
  );
  return routes;
}

export { sessionName };
