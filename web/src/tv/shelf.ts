import type { Keeper } from '../../../server/cache.ts';
import type { CatalogItem } from '../../../server/normalise.ts';

// Keeps the provider's lists on the TV, so that the app opens with them instead of downloading and reading
// tens of megabytes again. Works without: every failure here only means that the list is downloaded.

type Row = [id: string, name: string, image: string | null, number: number | null, year: string | null, rating: string | null, categoryIds: string[], ext: string];
const isItem = (x: unknown): x is CatalogItem => typeof x === 'object' && x !== null && 'categoryIds' in x;

/** As text, which is read back several times faster than the objects themselves. */
export function pack(at: number, value: unknown): string {
  const items = Array.isArray(value) && isItem(value[0]);
  return JSON.stringify({ v: 1, at, items, value: items ? (value as CatalogItem[]).map((i): Row => [i.id, i.name, i.image, i.number, i.year, i.rating, i.categoryIds, i.ext]) : value });
}
export function unpack(text: string): { at: number; value: unknown } | null {
  const s = JSON.parse(text) as { v: number; at: number; items: boolean; value: unknown };
  if (s.v !== 1) return null;
  return { at: s.at, value: s.items ? (s.value as Row[]).map(([id, name, image, number, year, rating, categoryIds, ext]): CatalogItem => ({ id, name, image, number, year, rating, categoryIds, ext })) : s.value };
}

const NAME = 'lists';
let db: Promise<IDBDatabase> | undefined;
const open = () => db ??= new Promise((done, fail) => {
  const r = indexedDB.open('iptv-player', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore(NAME); };
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error);
});
async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await open()).transaction(NAME, mode);
  const r = act(t.objectStore(NAME));
  return new Promise((done, fail) => { t.oncomplete = () => done(r.result); t.onabort = t.onerror = () => fail(t.error); });
}

export const shelf: Keeper = {
  async load(key) {
    const text = await run<unknown>('readonly', (s) => s.get(key));
    return typeof text === 'string' ? unpack(text) : null;
  },
  save: async (key, value) => { await run('readwrite', (s) => s.put(pack(Date.now(), value), key)); },
  clear: async (prefix) => { await run('readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))); },
};
