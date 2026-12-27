import type { Category, Item, Kind, Page, Playback, PlayKind, Programme, MovieDetail, SeriesDetail, AccountStatus } from '../shared/types.ts';
import type { OpenAccount } from './accounts.ts';
import type { Cache, CachePolicy } from './cache.ts';
import { notFound } from './errors.ts';
import type { MediaLinks } from './media.ts';
import { parseCatalog, parseCategories, parseEpg, parseMovieInfo, parseSeriesInfo, safeExt, searchable, type CatalogItem } from './normalise.ts';
import type { Xtream } from './xtream.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const POLICY = {
  login: { ttlMs: MIN, staleMs: 0 },
  lists: { ttlMs: HOUR, staleMs: 24 * HOUR },
  info: { ttlMs: 6 * HOUR, staleMs: 24 * HOUR },
  epg: { ttlMs: 10 * MIN, staleMs: HOUR },
} satisfies Record<string, CachePolicy>;

export interface ItemQuery { category?: string; q?: string; offset: number; limit: number }

/** Browsing: joins the provider client, the cache and link sealing. */
export class Catalog {
  #xtream: Xtream;
  #cache: Cache;
  #links: MediaLinks;

  constructor(xtream: Xtream, cache: Cache, links: MediaLinks) {
    this.#xtream = xtream;
    this.#cache = cache;
    this.#links = links;
  }

  // The revision in the key keeps data loaded with an old login from being reused.
  #key = (a: OpenAccount, name: string) => `${a.id}:${a.revision}:${name}`;

  forget(accountId: string) {
    this.#cache.clear(`${accountId}:`);
  }

  #login(a: OpenAccount) {
    return this.#cache.get(this.#key(a, 'login'), POLICY.login, () => this.#xtream.login(a.credentials));
  }

  async status(a: OpenAccount): Promise<AccountStatus> {
    const { formats: _, ...status } = await this.#login(a);
    return status;
  }

  #items(a: OpenAccount, kind: Kind, refresh = false) {
    return this.#cache.get(this.#key(a, `${kind}:items`), POLICY.lists, async () =>
      parseCatalog(await this.#xtream.items(a.credentials, kind), kind === 'series' ? 'series_id' : 'stream_id'), refresh);
  }

  async refresh(a: OpenAccount, kind: Kind) {
    await Promise.all([this.#items(a, kind, true), this.#categories(a, kind, true)]);
  }

  #categories(a: OpenAccount, kind: Kind, refresh = false) {
    return this.#cache.get(this.#key(a, `${kind}:categories`), POLICY.lists, async () =>
      parseCategories(await this.#xtream.categories(a.credentials, kind)), refresh);
  }

  async categories(a: OpenAccount, kind: Kind): Promise<Category[]> {
    const [categories, items] = await Promise.all([this.#categories(a, kind), this.#items(a, kind)]);
    const counts = new Map<string, number>();
    for (const item of items) for (const id of item.categoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    return categories.map((c) => ({ ...c, count: counts.get(c.id) ?? 0 })).filter((c) => c.count > 0);
  }

  #publicItem(userId: number, i: CatalogItem): Item {
    return {
      id: i.id, name: i.name, number: i.number, year: i.year, rating: i.rating,
      image: i.image && this.#links.image(userId, i.image),
    };
  }

  async items(userId: number, a: OpenAccount, kind: Kind, query: ItemQuery): Promise<Page<Item>> {
    const words = searchable(query.q ?? '').split(/\s+/).filter(Boolean);
    const matches = (await this.#items(a, kind)).filter((i) =>
      (!query.category || i.categoryIds.includes(query.category)) && words.every((w) => i.search.includes(w)));
    return {
      total: matches.length,
      items: matches.slice(query.offset, query.offset + query.limit).map((i) => this.#publicItem(userId, i)),
    };
  }

  async #find(a: OpenAccount, kind: Kind, id: string) {
    const item = (await this.#items(a, kind)).find((i) => i.id === id);
    if (!item) throw notFound('This title');
    return item;
  }

  async channel(userId: number, a: OpenAccount, id: string): Promise<Item> {
    return this.#publicItem(userId, await this.#find(a, 'live', id));
  }

  async movie(userId: number, a: OpenAccount, id: string): Promise<MovieDetail> {
    const [item, info] = await Promise.all([
      this.#find(a, 'movies', id),
      // Details are a bonus: the film can still be played from the list entry alone.
      this.#cache.get(this.#key(a, `movie:${id}`), POLICY.info, async () =>
        parseMovieInfo(await this.#xtream.movieInfo(a.credentials, id))).catch(() => parseMovieInfo(null)),
    ]);
    const { ext, image, year, rating, ...details } = info;
    const base = this.#publicItem(userId, item);
    return {
      ...base, ...details,
      image: image ? this.#links.image(userId, image) : base.image,
      year: base.year ?? year,
      rating: base.rating ?? rating,
      ext: ext ? safeExt(ext) : item.ext,
    };
  }

  async series(userId: number, a: OpenAccount, id: string): Promise<SeriesDetail> {
    const [item, info] = await Promise.all([
      this.#find(a, 'series', id),
      this.#cache.get(this.#key(a, `series:${id}`), POLICY.info, async () =>
        parseSeriesInfo(await this.#xtream.seriesInfo(a.credentials, id))),
    ]);
    const base = this.#publicItem(userId, item);
    return {
      ...base, ...info,
      name: base.name,
      image: info.image ? this.#links.image(userId, info.image) : base.image,
      year: base.year ?? info.year,
      rating: base.rating ?? info.rating,
    };
  }

  async epg(a: OpenAccount, id: string, full: boolean): Promise<Programme[]> {
    const all = await this.#cache.get(this.#key(a, `epg:${full}:${id}`), POLICY.epg, async () =>
      parseEpg(await (full ? this.#xtream.fullEpg(a.credentials, id) : this.#xtream.shortEpg(a.credentials, id))));
    return all.filter((p) => p.end > Date.now());
  }

  async playback(userId: number, a: OpenAccount, kind: PlayKind, id: string, ext: string): Promise<Playback> {
    // Knowing the allowed formats is only an optimisation, so failure here must not stop playback.
    const formats = kind === 'live' ? await this.#login(a).then((l) => l.formats, () => null) : null;
    return {
      live: kind === 'live',
      sources: this.#xtream.sources(a.credentials, kind, id, ext, formats)
        .map((s) => ({ type: s.type, url: this.#links.media(userId, a, s.url) })),
    };
  }
}
