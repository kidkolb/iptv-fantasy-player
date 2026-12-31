import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Cache, type Keeper } from '../server/cache.ts';
import { parseCatalog } from '../server/normalise.ts';
import { groupOf, groupsOf } from '../shared/groups.ts';
import { pack, unpack } from '../web/src/tv/shelf.ts';

describe('category groups', () => {
  it('finds the label in front of a name', () => {
    for (const [name, label] of [['US| SPORTS', 'US'], ['[UK] News', 'UK'], ['|FR| Cinéma', 'FR'], ['EX-YU: Film', null], ['CA - French', 'CA'], ['NFL ┃ Teams', 'NFL'],
      ['Movies: Action', null], ['PAY-TV', null], ['Kids', null], ['24/7 Shows', null], ['US Sports', null], ['4K| UHD', '4K']] as const) assert.equal(groupOf(name), label, name);
  });
  it('puts the largest first and the rest last', () => {
    const c = (name: string, i: number) => ({ id: String(i), name, count: 1, hidden: false, favorite: false });
    assert.deepEqual(groupsOf(['Kids', 'Other', 'Third', 'UK| a', 'US| a', 'US| b'].map(c)).map((g) => [g.label, g.categories.length]), [['US', 2], ['UK', 1], [null, 3]]);
  });
});

describe('lists kept on the device', () => {
  const policy = { ttlMs: 60_000, staleMs: 60_000, keep: true };
  const keeper = () => {
    const kept = new Map<string, string>();
    return { kept, load: async (k: string) => (kept.has(k) ? unpack(kept.get(k)!) : null), save: async (k: string, v: unknown) => { kept.set(k, pack(Date.now(), v)); }, clear: async (p: string) => { for (const k of kept.keys()) if (k.startsWith(p)) kept.delete(k); } };
  };
  it('come back as they were, without asking the provider', async () => {
    const items = parseCatalog([{ stream_id: 1, name: 'Ä', num: 3, category_id: '2', stream_icon: 'http://a.test/x.png' }], 'stream_id');
    const k = keeper();
    await new Cache(10, k).get('a:live', policy, async () => items);
    const back = await new Cache(10, k).get('a:live', policy, async () => { throw new Error('asked'); });
    assert.deepEqual(back, items);
    const c = new Cache(10, k);
    c.clear('a:');
    assert.equal(k.kept.size, 0);
  });
  it('are loaded again when too old, on request, and when the copy is unreadable', async () => {
    const k = keeper();
    k.kept.set('old', pack(Date.now() - 200_000, ['old']));
    k.kept.set('late', pack(Date.now() - 90_000, ['late']));
    const get = (key: string, refresh = false) => new Cache(10, k).get(key, policy, async () => ['new'], refresh);
    assert.deepEqual(await get('old'), ['new']);
    assert.deepEqual(await get('late'), ['late']);
    assert.deepEqual(await get('late', true), ['new']);
    const broken: Keeper = { load: async () => { throw new Error('x'); }, save: async () => { throw new Error('x'); }, clear: async () => { throw new Error('x'); } };
    assert.deepEqual(await new Cache(10, broken).get('k', policy, async () => ['new']), ['new']);
  });
});
