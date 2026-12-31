import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { it } from 'node:test';
import { Updater } from '../desktop/update.ts';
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

it('the updater runs only an installer from the project that matches its checksum', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'update-'));
  const bytes = Buffer.from('installer');
  const good = {
    name: 'IPTV-Player-Setup-2.0.0.exe', size: bytes.length, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
    browser_download_url: 'https://github.com/kidkolb/iptv-fantasy-player/releases/download/v2.0.0/IPTV-Player-Setup-2.0.0.exe',
  };
  const attempt = async (asset: object, version = '1.0.0') => {
    const ran: string[] = [];
    const u = new Updater({
      version, folder: join(folder, 'x'),
      fetch: async (url) => (url.includes('api.github.com') ? Response.json({ tag_name: 'v2.0.0', assets: [asset] }) : new Response(bytes)),
      install: async (file) => { ran.push(readFileSync(file, 'utf8')); },
    });
    await sleep(20);
    const offered = (await u.status()).version;
    assert.equal((await u.status()).checked, true);
    u.start();
    for (let i = 0; i < 4000 && (await u.status()).state === 'downloading'; i++) await sleep(5);
    return [offered, (await u.status()).state, ran.join()];
  };
  assert.deepEqual(await attempt(good), ['2.0.0', 'installing', 'installer']);
  assert.deepEqual(await attempt(good, '2.0.0'), [null, 'idle', '']);
  assert.deepEqual(await attempt({ ...good, digest: `sha256:${'0'.repeat(64)}` }), ['2.0.0', 'failed', '']);
  assert.deepEqual(await attempt({ ...good, digest: undefined }), ['2.0.0', 'failed', '']);
  assert.deepEqual(await attempt({ ...good, browser_download_url: 'https://example.com/IPTV-Player-Setup-2.0.0.exe' }), ['2.0.0', 'failed', '']);
  // Two versions came out while the app was open: the newer one is fetched at once.
  let latest = '2.0.0';
  const ran: string[] = [];
  const open = new Updater({
    version: '1.0.0', folder: join(folder, 'y'),
    fetch: async (url) => (url.includes('api.github.com') ? Response.json({ tag_name: `v${latest}`, assets: [{ ...good, name: `IPTV-Player-Setup-${latest}.exe`, browser_download_url: good.browser_download_url.replaceAll('2.0.0', latest) }] }) : new Response(bytes)),
    install: async (file) => { ran.push(file); },
  });
  await sleep(20);
  assert.equal((await open.status()).version, '2.0.0');
  latest = '4.0.0';
  open.start();
  for (let i = 0; i < 4000 && !ran.length && (await open.status()).state !== 'failed'; i++) await sleep(5);
  assert.deepEqual(ran, [join(folder, 'y', 'IPTV-Player-Setup-4.0.0.exe')]);
  const offline = new Updater({ version: '1.0.0', folder: join(folder, 'x'), fetch: async () => { throw new Error('offline'); }, install: async () => {} });
  assert.deepEqual(await offline.status(true), { version: null, state: 'idle', percent: 0, checked: false });
  rmSync(folder, { recursive: true, force: true });
});
