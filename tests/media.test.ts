import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UPLOADED } from '../server/league.ts';
import { pictureType } from '../server/media.ts';
import { logs, mock, PASSWORD, withAccount } from './helpers.ts';

describe('media', () => {
  it('relays HLS with every address sealed', async () => {
    const { call, base } = await withAccount();
    const { sources, live } = (await call('GET', `${base}/play/live/1`)).json();
    assert.equal(live, true);
    assert.deepEqual(sources.map((s: { type: string }) => s.type), ['hls', 'mpegts']);
    const playlist = await call('GET', sources[0].url);
    assert.equal(playlist.statusCode, 200);
    const entries = playlist.body.split('\n').filter((l) => l && !l.startsWith('#'));
    assert.equal(entries.length, 5);
    assert.ok(entries.every((l) => l.startsWith('/api/media/')));
    const segment = await call('GET', entries[0]!);
    assert.equal(segment.headers['content-type'], 'video/mp2t');
    assert.equal(segment.rawPayload[0], 0x47); // MPEG-TS sync byte.
  });

  it('supports seeking with range requests', async () => {
    const { call, base } = await withAccount();
    const { sources } = (await call('GET', `${base}/play/movie/1000?ext=mp4`)).json();
    const res = await call('GET', sources[0].url, undefined, { range: 'bytes=100-199' });
    assert.equal(res.statusCode, 206);
    assert.equal(res.rawPayload.length, 100);
    assert.match(String(res.headers['content-range']), /^bytes 100-199\//);
    assert.equal((await call('GET', sources[0].url, undefined, { range: 'bytes=99999999-' })).statusCode, 416);
  });

  it('reports missing, refused and unresponsive streams distinctly', async () => {
    const { call, base } = await withAccount();
    const code = async (id: number) => {
      const { sources } = (await call('GET', `${base}/play/live/${id}`)).json();
      return (await call('GET', sources[0].url)).json().error.code;
    };
    assert.equal(await code(3), 'provider_not_found');
    assert.equal(await code(4), 'provider_refused');
    assert.equal(await code(5), 'provider_timeout');
  });

  it('stops honouring links once the account is removed or the link is altered', async () => {
    const { call, base } = await withAccount();
    const { url } = (await call('GET', `${base}/play/movie/1000?ext=mp4`)).json().sources[0];
    const altered = url.slice(0, -2) + (url.endsWith('AA') ? 'BB' : 'AA');
    assert.equal((await call('GET', altered)).statusCode, 410);
    await call('DELETE', base);
    assert.equal((await call('GET', url)).statusCode, 410);
  });

  it('relays artwork as an image', async () => {
    const { call, base } = await withAccount();
    const { image } = (await call('GET', `${base}/movies?limit=1`)).json().items[0];
    const res = await call('GET', image);
    assert.equal(res.headers['content-type'], 'image/jpeg');
  });
});

it('uses an ESPN sign-in only for pictures sent to ESPN', () => {
  const at = 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/';
  assert.ok(UPLOADED.test(`${at}14b70890-213c-11f1-925d-9707aef79b0b`));
  for (const url of [at, `${at}a/b`, `${at}a?x=1`, `${at}..`, `${at}a\nb`, `http${at.slice(5)}a`, `https://a.example/${at}a`, at.replace('.com', '.com.a.example') + 'a', at.replace('https://', 'https://a@') + 'a']) assert.ok(!UPLOADED.test(url), url);
  assert.equal(pictureType(Buffer.from('<svg onload="x">')), null);
  assert.equal(pictureType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
});

it('never exposes provider logins in responses or logs', async () => {
  const { call, base } = await withAccount();
  const urls = ['/api/session', '/api/accounts', `${base}/status`, `${base}/live`, `${base}/movies`, `${base}/items/movies/1000`,
    `${base}/items/series/500`, `${base}/play/live/1`, `${base}/play/live/4`];
  let seen = '';
  for (const url of urls) seen += (await call('GET', url)).body;
  for (const id of [1, 4]) {
    const { sources } = (await call('GET', `${base}/play/live/${id}`)).json();
    for (const s of sources) seen += (await call('GET', s.url)).body;
  }
  const log = logs.join('');
  assert.ok(log.length > 0);
  for (const secret of ['demo-pass', PASSWORD]) {
    assert.ok(!seen.includes(secret), 'secret in a response');
    assert.ok(!log.includes(secret), 'secret in logs');
  }
  assert.ok(!log.includes(mock.url), 'provider address in logs');
});
