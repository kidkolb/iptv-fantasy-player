import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { client, makeApp } from './helpers.ts';

it('desktop mode works without a password but only for the holder of the session', async () => {
  const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', COOKIE_SECURE: 'false' });
  const app = await buildApp(config, { desktop: true, logStream: { write() {} } });
  const headers = (s: { name: string; value: string }) => ({ cookie: `${s.name}=${s.value}` });
  const first = app.localSession();
  assert.equal((await app.inject({ url: '/api/accounts', headers: headers(first) })).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/accounts' })).statusCode, 401);

  // Neither registration nor a guessed password gives another local program a way in.
  const call = client(app);
  assert.equal((await call('POST', '/api/register', { username: 'mallory', password: 'long enough pw' })).statusCode, 403);
  assert.equal((await call('POST', '/api/login', { username: 'local', password: '' })).statusCode, 400);

  const second = app.localSession();
  assert.equal((await app.inject({ url: '/api/accounts', headers: headers(first) })).statusCode, 401);
  assert.equal((await app.inject({ url: '/api/accounts', headers: headers(second) })).statusCode, 200);
  await app.close();
});

it('the hosted server never hands out a session without a password', async () => {
  const app = await makeApp();
  assert.throws(() => app.localSession());
});
