import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, it } from 'node:test';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { fileName } from '../server/downloads.ts';
import { describe as say, Downloads, lasting, type Download, type Store } from '../shared/downloads.ts';

const until = async (test: () => unknown, what: string) => { for (let i = 0; i < 400; i++) { if (await test()) return; await sleep(20); } assert.fail(`never: ${what}`); };

/** A provider whose movie arrives slowly, breaks off when told to, and which allows one stream. */
const film = Buffer.from(Array.from({ length: 300_000 }, (_, i) => i % 251));
let cut = 0, slow = 0, open = 0, most = 0, headers = true;
const asked: (string | undefined)[] = [];
const provider = createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  if (url.pathname === '/player_api.php') {
    const a = url.searchParams.get('action'), send = (x: unknown) => res.setHeader('content-type', 'application/json').end(JSON.stringify(x));
    if (!a) return send({ user_info: { auth: 1, status: 'Active', username: 'u', max_connections: '1', active_cons: '0', allowed_output_formats: ['ts'] }, server_info: {} });
    if (a === 'get_vod_info') return send({ info: { plot: '' }, movie_data: { stream_id: 7, name: 'A: "Film"?', container_extension: 'mp4' } });
    if (a === 'get_vod_streams') return send([{ stream_id: 7, name: 'A: "Film"?', container_extension: 'mp4', category_id: '1' }]);
    return send([]);
  }
  open++; most = Math.max(most, open);
  res.on('close', () => { open--; });
  if (url.pathname.startsWith('/live/')) { res.writeHead(200, { 'content-type': 'video/mp2t' }).write('x'); return; }
  asked.push(req.headers.range);
  const from = Number(/bytes=(\d+)/.exec(req.headers.range ?? '')?.[1] ?? 0), body = film.subarray(from);
  res.writeHead(from ? 206 : 200, { 'content-type': 'video/mp4', ...(headers && { 'content-length': body.length }), ...(from && { 'content-range': `bytes ${from}-${film.length - 1}/${film.length}` }) });
  for (let i = 0; i < body.length && !res.destroyed; i += 20_000) {
    if (cut && i >= cut) { cut = 0; return res.destroy(); }
    res.write(body.subarray(i, i + 20_000));
    await sleep(slow);
  }
  res.end();
});
await new Promise<void>((done) => provider.listen(0, '127.0.0.1', done));
const dir = mkdtempSync(join(tmpdir(), 'downloads-'));
after(() => { provider.closeAllConnections(); provider.close(); rmSync(dir, { recursive: true, force: true }); });

async function desktop() {
  const config = loadConfig({ APP_SECRET: 'x'.repeat(40), DATA_DIR: join(dir, 'data'), COOKIE_SECURE: 'false', ALLOW_PRIVATE_HOSTS: 'true' });
  const app = await buildApp(config, { desktop: true, downloads: { folder: join(dir, 'videos'), retryMs: 10 }, logStream: { write() {} } });
  const s = app.localSession();
  const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, more = {}) =>
    app.inject({ method, url: `/api${url}`, payload, headers: { cookie: `${s.name}=${s.value}`, 'x-requested-with': 'iptv-player', ...more } });
  const list = async () => (await call('GET', '/downloads')).json() as Download[];
  return { app, call, list };
}

it('a movie is downloaded, goes on after a break and a restart, plays from the disk and can be deleted', async () => {
  let { app, call, list } = await desktop();
  const added = await call('POST', '/accounts', { name: 'P', serverUrl: `http://127.0.0.1:${(provider.address() as AddressInfo).port}`, username: 'u', password: 'p', authorised: true });
  assert.equal(added.statusCode, 200, added.body);
  const accountId = added.json().id as string, videos = join(dir, 'videos');

  cut = 100_000; slow = 5;
  const first = await call('POST', '/downloads', { accountId, itemId: '7' });
  assert.equal(first.statusCode, 200, first.body);
  const { id } = first.json() as Download;
  await until(async () => (await list())[0]!.state === 'done', 'done');
  assert.match(asked[1] ?? '', /^bytes=[1-9]\d*-$/); // It did not start over.
  assert.deepEqual(readdirSync(videos), ['A Film.mp4']);
  assert.deepEqual(readFileSync(join(videos, 'A Film.mp4')), film);
  const d = (await list())[0]!;
  assert.deepEqual([d.bytes, d.size], [film.length, film.length]);

  const play = (await call('GET', `/downloads/${id}/play`)).json();
  const part = await app.inject({ url: play.sources[0].url, headers: { ...{ range: 'bytes=10-19' }, cookie: '' } });
  assert.equal(part.statusCode, 401); // Not for other programs.
  const mine = await call('GET', `/downloads/${id}/file`, undefined, { range: 'bytes=10-19' });
  assert.deepEqual([mine.statusCode, mine.headers['content-range'], mine.rawPayload], [206, `bytes 10-19/${film.length}`, film.subarray(10, 20)]);

  assert.equal((await call('DELETE', `/downloads/${id}`)).statusCode, 200);
  await until(() => readdirSync(videos).length === 0, 'deleted');

  // Closing the app in the middle.
  slow = 40; asked.length = 0;
  await call('POST', '/downloads', { accountId, itemId: '7' });
  await until(async () => (await list())[0]!.bytes > 50_000, 'under way');
  await app.close();
  await until(() => open === 0, 'connection let go');
  slow = 20;
  ({ app, call, list } = await desktop());

  // Watching goes first when there is one connection.
  await until(async () => (await list())[0]!.state === 'downloading' && (await list())[0]!.bytes > 60_000, 'goes on');
  assert.match(asked[1] ?? '', /^bytes=/);
  most = 0;
  const live = (await call('GET', `/accounts/${accountId}/play/live/1`)).json();
  await until(() => open === 0, 'made way');
  const [held] = await list();
  assert.equal(held!.state, 'waiting');
  assert.match(held!.note!, /one stream/);
  void live;
  await call('DELETE', `/downloads/${id}`);
  await until(() => readdirSync(videos).length === 0, 'part deleted');
  assert.ok(!existsSync(join(videos, 'A Film.mp4.part')));
  assert.ok(!readFileSync(join(dir, 'data', 'downloads.json'), 'utf8').includes('/movie/')); // No addresses with logins in them.
  await app.close();
});

it('gives up on trouble that stays, and starts again when asked', async () => {
  let saved: Download[] = [], fail = true, tries = 0;
  const store: Store = {
    load: () => [], save: (l) => { saved = l; }, remove() {}, hold: () => null, changed() {},
    get: async (_d, on) => { tries++; if (fail) throw { code: 'provider_unreachable', message: 'No.' }; on(5, 5); },
  };
  const q = new Downloads(store, 1);
  const { id } = q.add({ accountId: 'a', itemId: '1', name: 'x', image: null, ext: 'mp4' });
  for (let i = 0; i < 100 && q.find(id)!.state !== 'failed'; i++) { q.check(); await sleep(5); }
  assert.deepEqual([q.find(id)!.state, q.find(id)!.note, tries], ['failed', 'No.', 6]);
  fail = false;
  q.retry(id);
  await until(() => q.find(id)!.state === 'done', 'done after all');
  assert.equal(saved[0]!.state, 'done');
});

it('says how much, how long and how long still', () => {
  const d: Download = { id: '', accountId: '', itemId: '', name: '', image: null, ext: 'mp4', state: 'downloading', bytes: 412e6, size: 1850e6, rate: 8.2e6, seconds: 50, note: null };
  assert.deepEqual(say(d), ['412 MB of 1,850 MB', 'about 2 min 55 s left', '8.2 MB per second', '50 s so far']);
  assert.deepEqual(say({ ...d, state: 'done', bytes: 1850e6, seconds: 226 }), ['1,850 MB', 'downloaded in 3 min 46 s']);
  assert.ok(say({ ...d, size: null }).includes('full size not given by the provider'));
  assert.equal(lasting(7500), '2 h 5 min');
});

it('makes file names Windows accepts', () => {
  assert.equal(fileName('A/B: "C"?...', 'mp4', () => false), 'A B C.mp4');
  assert.equal(fileName('con', 'mp4', () => false), 'Movie con.mp4');
  assert.equal(fileName('X', 'mkv', (f) => f === 'X.mkv'), 'X (2).mkv');
  assert.equal(fileName('..\\..\\evil', 'mp4', () => false), '.. .. evil.mp4');
});
