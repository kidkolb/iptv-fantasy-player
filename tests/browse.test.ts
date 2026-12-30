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
      assert.deepEqual((await call('GET', `${base}/${kind}`)).json(), { items: [], total: 0, hidden: 0 });
      assert.deepEqual((await call('GET', `${base}/${kind}/categories`)).json(), []);
    }
  });

  it('puts favorite categories first, apart from favorite items', async () => {
    const { call, base } = await withAccount();
    const list = async () => (await call('GET', `${base}/live/categories`)).json() as { id: string; favorite: boolean }[];
    const before = await list();
    const last = before.at(-1)!.id;
    const pin = (favorite: boolean) => call('POST', `${base}/live/favorites`, { id: last, favorite, target: 'categories' });
    assert.equal((await pin(true)).statusCode, 200);
    assert.deepEqual((await list()).map((c) => [c.id, c.favorite]), [[last, true], ...before.slice(0, -1).map((c) => [c.id, false])]);
    assert.equal((await call('GET', `${base}/live?favorites=true`)).json().total, 0);
    await pin(false);
    assert.deepEqual(await list(), before);
  });

  it('keeps favorites in order, per section, even when their category is hidden', async () => {
    const { call, base } = await withAccount();
    const star = (kind: string, id: string, favorite: boolean) => call('POST', `${base}/${kind}/favorites`, { id, favorite });
    const list = async (kind: string, query = '') =>
      (await call('GET', `${base}/${kind}?favorites=true${query}`)).json().items.map((i: { id: string }) => i.id);
    for (const id of ['102', '1', '101', '1']) assert.equal((await star('live', id, true)).statusCode, 200);
    assert.deepEqual(await list('live'), ['102', '1', '101']);
    assert.deepEqual(await list('live', '&q=colour'), ['1']);
    assert.deepEqual(await list('movies'), []);
    assert.equal((await call('GET', `${base}/items/live/1`)).json().favorite, true);

    await call('POST', `${base}/live/hidden`, { target: 'categories', hide: true, ids: ['1', '2', '3'] });
    assert.deepEqual(await list('live'), ['102', '1', '101']);
    await star('live', '1', false);
    assert.deepEqual(await list('live'), ['102', '101']);
    assert.equal((await star('live', '../x', true)).statusCode, 400);
  });

  it('hides and restores categories and searched channels in bulk', async () => {
    const { call, base } = await withAccount();
    const hide = async (body: object) => (await call('POST', `${base}/live/hidden`, body)).json().changed as string[];
    const total = async (query = '') => (await call('GET', `${base}/live${query}`)).json().total as number;

    assert.deepEqual(await hide({ target: 'categories', hide: true, ids: ['2'] }), ['2']);
    assert.equal(await total(), 54);
    assert.equal(await total('?category=2'), 0);
    assert.deepEqual((await call('GET', `${base}/live/categories`)).json().map((c: { id: string }) => c.id), ['1', '3']);
    assert.equal((await call('GET', `${base}/live/categories?manage=true`)).json().length, 3);

    // A search only touches what the manage view lists: channels in shown categories.
    const shown = await total('?q=harbour&manage=true');
    const changed = await hide({ target: 'items', hide: true, match: { q: 'harbour', category: '' } });
    assert.equal(changed.length, shown);
    assert.equal(await total('?q=harbour'), 0);
    assert.equal((await call('GET', `${base}/live?q=harbour&manage=true`)).json().items[0].hidden, true);
    assert.equal((await call('GET', `${base}/live`)).json().hidden, 96 + shown);

    assert.equal((await hide({ target: 'items', hide: false, ids: changed })).length, shown);
    await hide({ target: 'categories', hide: false, ids: ['2'] });
    assert.equal(await total(), 150);
    assert.equal((await call('GET', `${base}/movies`)).json().total, 90);
  });
});
