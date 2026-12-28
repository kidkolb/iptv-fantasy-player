import assert from 'node:assert/strict';
import { it } from 'node:test';
import { startMockProvider } from '../dev/mock-provider.ts';
import { loadConfig } from '../server/config.ts';
import { licenses } from '../desktop/licenses.ts';

process.env.STORE_EDITION = '1'; // Read when the app is first imported, hence the import below.
const { buildApp } = await import('../server/app.ts');

it('the Store edition has a working demo and nothing from ESPN', async () => {
  const mock = await startMockProvider(0, { demo: true, publicUrl: 'http://demo.invalid' });
  // Private addresses stay blocked: only the demo's own name reaches this PC.
  const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: ':memory:', COOKIE_SECURE: 'false' });
  const app = await buildApp(config, { desktop: true, demo: async () => mock.url, logStream: { write() {} } });
  const s = app.localSession();
  const headers = { cookie: `${s.name}=${s.value}`, 'x-requested-with': 'iptv-player' };
  const get = (url: string) => app.inject({ url, headers });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, headers, payload });

  const { id } = (await post('/api/accounts/demo', {})).json();
  assert.equal((await post('/api/accounts/demo', {})).json().id, id);
  assert.equal((await get('/api/accounts')).json()[0].demo, true);
  const channels = (await get(`/api/accounts/${id}/live`)).json();
  assert.equal(channels.items[0].name, 'Colour Bars');
  const play = (await get(`/api/accounts/${id}/play/live/${channels.items[0].id}`)).json();
  const list = await get(play.sources[0].url);
  assert.equal(list.statusCode, 200);
  const segment = list.body.split('\n').find((l) => l && !l.startsWith('#'))!;
  assert.equal((await get(segment)).statusCode, 200);

  const local = await post('/api/accounts', { name: 'x', serverUrl: mock.url, username: 'demo', password: 'demo-pass', authorised: true });
  assert.equal(local.json().error.code, 'provider_blocked_address');
  assert.equal((await get('/api/fantasy')).statusCode, 404);
  await app.close();
  mock.server.closeAllConnections();
  mock.server.close();
});

it('lists a license for every bundled package', () => {
  const text = licenses();
  for (const name of ['fastify ', 'undici ', 'react-dom ', 'hls.js ', 'mpegts.js ', '@fontsource-variable/archivo ']) {
    assert.ok(text.includes(`\n${name}`) || text.startsWith(name), name);
  }
});
