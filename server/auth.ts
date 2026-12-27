import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SessionInfo } from '../shared/types.ts';
import type { Config } from './config.ts';
import { hashPassword, hashToken, newSessionToken, unmatchableHash, verifyPassword } from './crypto.ts';
import { AppError } from './errors.ts';

export interface User { id: number; username: string }

declare module 'fastify' {
  interface FastifyRequest { user: User | null }
  interface FastifyInstance {
    /** Desktop mode only: replaces any earlier session of the one local user. */
    localSession(): { name: string; value: string };
  }
}

const credentialsSchema = {
  type: 'object',
  required: ['username', 'password'],
  additionalProperties: false,
  properties: {
    username: { type: 'string', pattern: '^[A-Za-z0-9._-]{3,32}$' },
    password: { type: 'string', minLength: 10, maxLength: 200 },
  },
};
const loginSchema = {
  ...credentialsSchema,
  properties: { username: { type: 'string', maxLength: 100 }, password: { type: 'string', maxLength: 200 } },
};

export function requireUser(req: FastifyRequest): User {
  if (!req.user) throw new AppError(401, 'unauthenticated', 'Sign in to continue.');
  return req.user;
}

export function registerAuth(app: FastifyInstance, db: DatabaseSync, config: Config, desktop: boolean) {
  const cookieName = config.cookieSecure ? '__Host-session' : 'session';
  const cookie = { path: '/', httpOnly: true, sameSite: 'strict', secure: config.cookieSecure } as const;
  // Checked when the username is unknown, so response time does not reveal which names exist.
  const dummyHash = unmatchableHash();

  const registrationOpen = () =>
    !desktop && (config.allowRegistration || !db.prepare('SELECT 1 FROM users LIMIT 1').get());

  const maxAge = config.sessionDays * 86_400;

  function createSession(userId: number): string {
    const token = newSessionToken();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), userId, Date.now() + maxAge * 1000);
    return token;
  }
  const startSession = (reply: FastifyReply, userId: number) =>
    reply.setCookie(cookieName, createSession(userId), { ...cookie, maxAge });

  app.decorate('localSession', () => {
    if (!desktop) throw new Error('Only available in desktop mode');
    // The hash matches no password, so this user can only be reached through this function.
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (1, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run('local', unmatchableHash(), Date.now());
    db.prepare('DELETE FROM sessions WHERE user_id = 1').run();
    return { name: cookieName, value: createSession(1) };
  });

  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    const token = req.cookies[cookieName];
    if (!token) return;
    req.user = (db.prepare(
      'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
    ).get(hashToken(token), Date.now()) as unknown as User | undefined) ?? null;
  });

  const info = (user: User | null): SessionInfo => ({
    user: user && { username: user.username },
    registrationOpen: registrationOpen(),
    desktop,
  });
  const limited = { rateLimit: { max: 10, timeWindow: '5 minutes' } };

  app.get('/api/session', async (req) => info(req.user));

  app.post<{ Body: { username: string; password: string } }>(
    '/api/register', { schema: { body: credentialsSchema }, config: limited },
    async (req, reply) => {
      if (!registrationOpen()) throw new AppError(403, 'forbidden', 'Registration is closed on this server.');
      const hash = await hashPassword(req.body.password);
      // Checked again: another request may have taken the first-user slot during hashing.
      if (!registrationOpen()) throw new AppError(403, 'forbidden', 'Registration is closed on this server.');
      const { changes, lastInsertRowid } = db.prepare(
        'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      ).run(req.body.username, hash, Date.now());
      if (!changes) throw new AppError(409, 'bad_request', 'That username is taken.');
      startSession(reply, Number(lastInsertRowid));
      return info({ id: Number(lastInsertRowid), username: req.body.username });
    });

  app.post<{ Body: { username: string; password: string } }>(
    '/api/login', { schema: { body: loginSchema }, config: limited },
    async (req, reply) => {
      const user = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?')
        .get(req.body.username) as unknown as (User & { password_hash: string }) | undefined;
      const ok = await verifyPassword(req.body.password, user?.password_hash ?? dummyHash);
      if (!user || !ok) throw new AppError(400, 'bad_request', 'Wrong username or password.');
      startSession(reply, user.id);
      return info(user);
    });

  app.post('/api/logout', async (req, reply) => {
    const token = req.cookies[cookieName];
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    reply.clearCookie(cookieName, cookie);
    return info(null);
  });

  app.post<{ Body: { current: string; next: string } }>('/api/password', {
    schema: {
      body: {
        type: 'object', required: ['current', 'next'], additionalProperties: false,
        properties: { current: { type: 'string', maxLength: 200 }, next: credentialsSchema.properties.password },
      },
    },
    config: limited,
  }, async (req, reply) => {
    const user = requireUser(req);
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
    if (!(await verifyPassword(req.body.current, row.password_hash))) {
      throw new AppError(400, 'bad_request', 'The current password is wrong.');
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(req.body.next), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id); // Signs out every other device.
    startSession(reply, user.id);
    return info(user);
  });
}
