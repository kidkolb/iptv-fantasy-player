import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { newer as find } from '../shared/update.ts';

// The TV backend, with the Android side imitated.
const LOGIN = { user_info: { auth: 1, status: 'Active', allowed_output_formats: ['m3u8', 'ts'] } };
const STREAMS = [1, 2, 3].map((n) => ({ num: n, name: `Channel ${n}`, stream_id: n, category_id: n === 3 ? '2' : '1' }));
let store = '';
let asked: string[] = [];
let api: (method: string, path: string, body?: unknown) => Promise<any>;
const realFetch = globalThis.fetch;
const g = globalThis as any;
const device = () => ({
  saved: store, save: (d: string) => { store = d; }, espnFound: async () => '',
  fetch: async (address: string) => { const r = await fetch(address); return { status: r.status, note: r.headers.get('x-native')!, body: await r.arrayBuffer() }; },
});

describe('TV backend', () => {
  before(async () => {
    g.location = { origin: 'https://appassets.androidplatform.net' };
    globalThis.fetch = (async (input: string) => {
      const u = new URL(new URL(input, g.location.origin).searchParams.get('u')!);
      asked.push(u.href);
      if (u.hostname === 'down.test') return new Response('', { status: 502, headers: { 'x-native': 'network' } });
      const action = u.searchParams.get('action');
      const data = u.searchParams.get('password') !== 'good' ? { user_info: { auth: 0 } }
        : action === 'get_live_streams' ? STREAMS
        : action === 'get_live_categories' ? [{ category_id: '1', category_name: 'One' }, { category_id: '2', category_name: 'Two' }] : LOGIN;
      return new Response(JSON.stringify(data), { headers: { 'x-native': 'ok' } });
    }) as typeof fetch;
    const { localBackend } = await import('../web/src/tv/local.ts');
    api = localBackend(device()) as typeof api;
  });
  after(() => { globalThis.fetch = realFetch; delete g.location; });

  const account = { name: 'Home', serverUrl: 'tv.test:8080', username: 'jo', password: 'good', authorised: true };

  it('checks a login before saving it, and explains failures', async () => {
    await assert.rejects(api('POST', '/accounts', { ...account, password: 'bad' }), { code: 'provider_auth' });
    await assert.rejects(api('POST', '/accounts', { ...account, serverUrl: 'down.test' }), { code: 'provider_unreachable' });
    await assert.rejects(api('POST', '/accounts', { ...account, authorised: undefined }), { code: 'bad_request' });
    assert.equal(store, '');
    const { id } = await api('POST', '/accounts', account);
    const [saved] = await api('GET', '/accounts');
    assert.deepEqual(saved, { id, name: 'Home', serverUrl: 'http://tv.test:8080', demo: false, usernameHint: 'jo•••' });
  });

  it('browses, hides, stars and keeps it all after a restart', async () => {
    const [{ id }] = await api('GET', '/accounts');
    assert.equal((await api('GET', `/accounts/${id}/live?limit=60&offset=0`)).total, 3);
    await api('POST', `/accounts/${id}/live/hidden`, { target: 'categories', hide: true, ids: ['2'] });
    await api('POST', `/accounts/${id}/live/favorites`, { id: '3', favorite: true });
    const { localBackend } = await import('../web/src/tv/local.ts');
    api = localBackend(device()) as typeof api;
    const page = await api('GET', `/accounts/${id}/live`);
    assert.deepEqual([page.total, page.hidden], [2, 1]);
    assert.deepEqual((await api('GET', `/accounts/${id}/live?favorites=true`)).items.map((i: any) => i.id), ['3']);
    await api('PUT', '/fantasy', { board: false });
    assert.equal((await api('GET', '/fantasy')).board, false);
  });

  it('gives the player both live formats', async () => {
    const [{ id }] = await api('GET', '/accounts');
    const { live, sources } = await api('GET', `/accounts/${id}/play/live/1`);
    assert.equal(live, true);
    assert.deepEqual(sources.map((s: any) => s.url), ['http://tv.test:8080/live/jo/good/1.m3u8', 'http://tv.test:8080/live/jo/good/1.ts']);
  });

  it('never sends a saved login to a new address, and forgets removed accounts', async () => {
    const [{ id }] = await api('GET', '/accounts');
    asked = [];
    await assert.rejects(api('PUT', `/accounts/${id}`, { name: 'Home', serverUrl: 'evil.test' }), { code: 'bad_request' });
    assert.deepEqual(asked, []);
    await api('PUT', `/accounts/${id}`, { name: 'Den', serverUrl: 'tv.test:8080' });
    assert.equal((await api('GET', '/accounts'))[0].name, 'Den');
    await api('DELETE', `/accounts/${id}`);
    assert.doesNotMatch(store, /good|jo/);
    await assert.rejects(api('GET', `/accounts/${id}/live`), { code: 'not_found' });
  });
});

it('TV update check', () => {
  const newer = (release: unknown, ours: string) => find(release, ours, () => 'IPTV-Player-FireTV.apk')?.version ?? null;
  const release = (tag_name: string, name = 'IPTV-Player-FireTV.apk') => ({ tag_name, assets: [{ name }] });
  assert.equal(newer(release('v1.10.0'), '1.9.9'), '1.10.0');
  assert.equal(newer(release('v2.0.0'), '1.9.9'), '2.0.0');
  for (const tag of ['v1.9.9', 'v1.9.8', 'v0.10.10', 'nightly', 'v2.0.0-beta']) assert.equal(newer(release(tag), '1.9.9'), null, tag);
  assert.equal(newer(release('v2.0.0', 'IPTV-Player-Setup-2.0.0.exe'), '1.9.9'), null);
  for (const odd of [null, {}, { tag_name: 'v2.0.0' }, 'x']) assert.equal(newer(odd, '1.9.9'), null);
});
