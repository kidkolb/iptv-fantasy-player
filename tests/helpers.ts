import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { startMockProvider, type MockProvider } from '../dev/mock-provider.ts';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';

export const PASSWORD = 'correct horse battery';
export let mock: MockProvider;
const apps: FastifyInstance[] = [];
export const logs: string[] = [];

export async function makeApp(env: Record<string, string> = {}) {
  const config = loadConfig({
    APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', ALLOW_PRIVATE_HOSTS: 'true', UPSTREAM_TIMEOUT_MS: '1000', ...env,
  });
  const app = await buildApp(config, { logStream: { write: (s) => { logs.push(s); } } });
  apps.push(app);
  return app;
}

/** A tiny browser: keeps the session cookie and sends the CSRF header. */
export function client(app: FastifyInstance) {
  let cookie = '';
  return async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, headers: Record<string, string> = {}) => {
    const res = await app.inject({
      method, url, payload, headers: { 'x-requested-with': 'iptv-player', cookie, ...headers },
    } as InjectOptions);
    const set = res.headers['set-cookie'];
    if (set) cookie = String(set).split(';')[0]!;
    return res;
  };
}

export async function signedIn(app: FastifyInstance, username = 'alice') {
  const call = client(app);
  const res = await call('POST', '/api/register', { username, password: PASSWORD });
  assert.equal(res.statusCode, 200, res.body);
  return call;
}

export const demo = () => ({ name: 'Demo', serverUrl: mock.url, username: 'demo', password: 'demo-pass', authorised: true });

export async function withAccount(body: object = demo()) {
  const app = await makeApp();
  const call = await signedIn(app);
  const res = await call('POST', '/api/accounts', body);
  assert.equal(res.statusCode, 200, res.body);
  return { app, call, base: `/api/accounts/${res.json().id}` };
}

before(async () => { mock = await startMockProvider(); });
after(async () => {
  await Promise.all(apps.map((a) => a.close()));
  mock.server.closeAllConnections();
  mock.server.close();
});
