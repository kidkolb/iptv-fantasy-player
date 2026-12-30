import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Cache } from '../server/cache.ts';
import { hashPassword, Sealer, verifyPassword } from '../server/crypto.ts';
import { decodeEpgText, parseCatalog, parseEpg, parseLogin, parseSeriesInfo } from '../server/normalise.ts';
import { rewritePlaylist } from '../server/playlist.ts';
import { normaliseServerUrl } from '../server/xtream.ts';

describe('crypto', () => {
  it('hashes passwords with a unique salt', async () => {
    const [a, b] = await Promise.all([hashPassword('secret phrase'), hashPassword('secret phrase')]);
    assert.notEqual(a, b);
    assert.ok(await verifyPassword('secret phrase', a!));
    assert.ok(!(await verifyPassword('other phrase', a!)));
  });

  it('opens sealed values only with the same key and context', () => {
    const s = new Sealer('k'.repeat(32), 'credentials');
    const token = s.seal('hello', 'user:1');
    assert.equal(s.open(token, 'user:1'), 'hello');
    assert.equal(s.open(token, 'user:2'), null);
    assert.equal(new Sealer('j'.repeat(32), 'credentials').open(token, 'user:1'), null);
    assert.equal(new Sealer('k'.repeat(32), 'media').open(token, 'user:1'), null);
    assert.notEqual(s.seal('hello', 'user:1'), token);
    assert.equal(s.seal('hello', 'c', true), s.seal('hello', 'c', true));
  });
});

describe('server address', () => {
  it('accepts what people paste and drops any login in it', () => {
    assert.equal(normaliseServerUrl('example.com:8080'), 'http://example.com:8080');
    assert.equal(normaliseServerUrl(' https://example.com/ '), 'https://example.com');
    assert.equal(normaliseServerUrl('http://example.com:80/get.php?username=u&password=p'), 'http://example.com');
    assert.equal(normaliseServerUrl('http://u:p@example.com/panel/player_api.php'), 'http://example.com/panel');
    assert.throws(() => normaliseServerUrl('ftp://example.com'));
    assert.throws(() => normaliseServerUrl('http://'));
  });
});

describe('provider data', () => {
  it('tolerates wrong types and drops unusable entries', () => {
    const items = parseCatalog([
      { stream_id: '7', name: 'Seven', category_id: 3, container_extension: '../x' },
      { stream_id: '../etc', name: 'Bad id' }, null, 'junk', { name: 'No id' },
      { stream_id: 8, name: null, stream_icon: 'javascript:alert(1)' },
    ], 'stream_id');
    assert.deepEqual(items.map((i) => [i.id, i.name, i.image, i.ext]), [['7', 'Seven', null, 'mp4'], ['8', 'Untitled', null, 'mp4']]);
    for (const raw of [null, [], {}, 'x', { user_info: { auth: 1 } }]) assert.deepEqual(parseCatalog(raw, 'stream_id'), []);
    assert.equal(parseCatalog({ 0: { stream_id: 1, name: 'Map' } }, 'stream_id').length, 1);
  });

  it('reads guide text whether or not it is base64', () => {
    assert.equal(decodeEpgText(Buffer.from('Café').toString('base64')), 'Café');
    assert.equal(decodeEpgText('Evening News at Ten'), 'Evening News at Ten');
    assert.equal(decodeEpgText('News'), 'News');
    assert.equal(decodeEpgText(null), '');
  });

  it('sorts guide entries and drops those without timestamps', () => {
    const epg = parseEpg({ epg_listings: [
      { title: 'B', start_timestamp: '200', stop_timestamp: '300' }, { title: 'A', start_timestamp: 100, stop_timestamp: 200 },
      { title: 'C', start: '2026-01-01 10:00:00' },
    ] });
    assert.deepEqual(epg.map((p) => p.start), [100_000, 200_000]);
    assert.deepEqual(parseEpg([]), []);
  });

  it('distinguishes accepted, denied and non-Xtream replies', () => {
    assert.equal(parseLogin({ user_info: { auth: 0 } }), 'denied');
    assert.equal(parseLogin([]), null);
    const ok = parseLogin({ user_info: { auth: 1, status: 'Active', exp_date: null, max_connections: '1' } });
    assert.ok(ok && ok !== 'denied' && ok.expiresAt === null && ok.maxConnections === 1 && ok.formats === null);
  });

  it('reads episodes from both layouts', () => {
    const e = (id: number, season?: number) => ({ id, title: 't', season });
    assert.deepEqual(parseSeriesInfo({ episodes: { 2: [e(1)], 1: [e(2)], 0: [e(3)] } }).seasons.map((s) => s.name), ['Season 1', 'Season 2', 'Specials']);
    assert.equal(parseSeriesInfo({ episodes: [[e(1, 1)], [e(2, 2)]] }).seasons.length, 2);
    assert.deepEqual(parseSeriesInfo({ info: [], episodes: [] }).seasons, []);
  });
});

it('rewrites every playlist address', () => {
  const input = ['#EXTM3U', '# http://u:p@leak', '#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1', '#EXT-X-MAP:URI="/init.mp4"',
    '#EXTINF:4,', 'seg.ts?t=1', 'https://cdn.example/a.ts', 'javascript:alert(1)'].join('\r\n');
  const out = rewritePlaylist(input, new URL('http://host.example/live/u/p/1.m3u8'), (u) => `<${u}>`);
  assert.deepEqual(out.split('\n'), ['#EXTM3U', '', '#EXT-X-KEY:METHOD=AES-128,URI="<http://host.example/live/u/p/key.bin>",IV=0x1',
    '#EXT-X-MAP:URI="<http://host.example/init.mp4>"', '#EXTINF:4,', '<http://host.example/live/u/p/seg.ts?t=1>', '<https://cdn.example/a.ts>', '']);
});

describe('cache', () => {
  const policy = { ttlMs: 5, staleMs: 10_000 };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('shares concurrent loads and serves stale data when a refresh fails', async () => {
    const cache = new Cache(100);
    let calls = 0;
    const load = async () => { calls++; await wait(5); return [calls]; };
    await Promise.all([cache.get('k', policy, load), cache.get('k', policy, load)]);
    assert.equal(calls, 1);
    await wait(10);
    assert.deepEqual(await cache.get('k', policy, async () => { throw new Error('down'); }), [1]);
    await assert.rejects(cache.get('k', policy, async () => { throw new Error('down'); }, true));
    assert.deepEqual(await cache.get('k', policy, load), [1]);
  });

  it('keeps a list larger than the limit until another large one comes', async () => {
    const cache = new Cache(25);
    const long = { ttlMs: 10_000, staleMs: 0 };
    let loads = 0;
    const get = (k: string, size: number) => cache.get(k, long, async () => { loads++; return Array(size).fill(k); });
    await get('huge', 100); await get('small', 1); await get('small 2', 1); await get('huge', 100);
    assert.equal(loads, 3);
    await get('other', 90); await get('huge', 100);
    assert.equal(loads, 5);
  });

  it('evicts the least recently used entry and forgets by prefix', async () => {
    const cache = new Cache(25);
    const long = { ttlMs: 10_000, staleMs: 0 };
    let loads = 0;
    const get = (k: string) => cache.get(k, long, async () => { loads++; return k; });
    await get('a:1'); await get('b:1'); await get('a:1'); await get('c:1');
    assert.equal(loads, 3);
    await get('a:1');
    assert.equal(loads, 3);
    await get('b:1');
    assert.equal(loads, 4);
    cache.clear('b:');
    await get('b:1');
    assert.equal(loads, 5);
  });
});
