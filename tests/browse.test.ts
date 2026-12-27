import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { demo, mock, withAccount } from './helpers.ts';

describe('browsing', () => {
  it('lists, filters, searches and pages, using one provider request', async () => {
    const { call, base } = await withAccount();
    const before = mock.requests.length;
    const page = (await call('GET', `${base}/live?limit=10`)).json();
    assert.equal(page.total, 150);
    assert.equal(page.items.length, 10);
    assert.equal((await call('GET', `${base}/live?q=HARBOUR%201`)).json().items[0].name, 'Harbour 1');
    assert.equal((await call('GET', `${base}/live?category=1`)).json().total, 6);
    const categories = (await call('GET', `${base}/live/categories`)).json();
    assert.deepEqual(categories.map((c: { name: string }) => c.name), ['Playback checks', 'General', 'Regional']);
    assert.equal(mock.requests.slice(before).filter((r) => r.includes('get_live_streams')).length, 1);
  });

  it('returns details, seasons and guide entries', async () => {
    const { call, base } = await withAccount();
    assert.equal((await call('GET', `${base}/items/movies/1000`)).json().genre, 'Test');
    assert.equal((await call('GET', `${base}/items/series/500`)).json().seasons.length, 2);
    const epg = (await call('GET', `${base}/items/live/1/epg`)).json();
    assert.ok(epg[0].start <= Date.now() && epg[0].end > Date.now());
    assert.ok((await call('GET', `${base}/items/live/1/epg?full=true`)).json().length > 50);
    assert.deepEqual((await call('GET', `${base}/items/live/6/epg`)).json(), []);
  });

  it('handles an account with no content', async () => {
    const { call, base } = await withAccount({ ...demo(), username: 'empty', password: 'empty-pass' });
    for (const kind of ['live', 'movies', 'series']) {
      assert.deepEqual((await call('GET', `${base}/${kind}`)).json(), { items: [], total: 0 });
      assert.deepEqual((await call('GET', `${base}/${kind}/categories`)).json(), []);
    }
  });
});
