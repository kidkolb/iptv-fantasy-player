import type { Category, HideTarget, Item, Kind, Page, Playback, PlayKind, HideRequest, Programme, MovieDetail, SeriesDetail, AccountStatus } from '../shared/types.ts';
import type { OpenAccount } from './accounts.ts';
import type { Game } from '../shared/fantasy.ts';
import { busyWith, guideScore, nameScore, SURE } from './games.ts';
import type { Cache, CachePolicy } from './cache.ts';
import { notFound } from './errors.ts';
import type { FavoriteStore } from './favorites.ts';
import type { HiddenSets, HiddenStore } from './hidden.ts';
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

export interface ItemQuery { category?: string; q?: string; manage: boolean; favorites: boolean; offset: number; limit: number }

/** An item in several categories stays visible until all of them are hidden. */
const inVisibleCategory = (i: CatalogItem, h: HiddenSets) =>
  i.categoryIds.length === 0 || i.categoryIds.some((c) => !h.categories.has(c));
const isVisible = (i: CatalogItem, h: HiddenSets) => !h.items.has(i.id) && inVisibleCategory(i, h);

/** Keeps the starred items, in the order they were starred. */
function inOrder(items: CatalogItem[], ids: ReadonlySet<string>) {
  const byId = new Map(items.filter((i) => ids.has(i.id)).map((i) => [i.id, i]));
  return [...ids].flatMap((id) => byId.get(id) ?? []);
}

function filterItems(items: CatalogItem[], f: { q?: string; category?: string }) {
  const words = searchable(f.q ?? '').split(/\s+/).filter(Boolean);
  return items.filter((i) =>
    (!f.category || i.categoryIds.includes(f.category)) && words.every((w) => (i.search ??= searchable(i.name)).includes(w)));
}

type Links = Pick<MediaLinks, 'image' | 'media'>;
type Hidden = Pick<HiddenStore, 'get' | 'set' | 'forget'>;
type Favorites = Pick<FavoriteStore, 'get' | 'set' | 'forget'>;

/** Browsing: joins the provider client, the cache and link sealing. */
export class Catalog {
  #xtream: Xtream;
  #cache: Cache;
  #links: Links;
  #hidden: Hidden;
  #favorites: Favorites;
  #lists: CachePolicy;
  /** The list asked for last, which is nearly always asked for again, for its next page. */
  #last: { from: unknown[]; matches: CatalogItem[]; hidden: number } | null = null;

  constructor(xtream: Xtream, cache: Cache, links: Links, hidden: Hidden, favorites: Favorites, lists: CachePolicy = POLICY.lists) {
    this.#lists = lists;
    this.#favorites = favorites;
    this.#hidden = hidden;
    this.#xtream = xtream;
    this.#cache = cache;
    this.#links = links;
  }

  // The revision in the key keeps data loaded with an old login from being reused.
  #key = (a: OpenAccount, name: string) => `${a.id}:${a.revision}:${name}`;

  forget(accountId: string) {
    this.#hidden.forget(accountId);
    this.#favorites.forget(accountId);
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
    return this.#cache.get(this.#key(a, `${kind}:items`), this.#lists, async () =>
      parseCatalog(await this.#xtream.items(a.credentials, kind), kind === 'series' ? 'series_id' : 'stream_id'), refresh);
  }

  async refresh(a: OpenAccount, kind: Kind) {
    await Promise.all([this.#items(a, kind, true), this.#categories(a, kind, true)]);
  }

  #categories(a: OpenAccount, kind: Kind, refresh = false) {
    return this.#cache.get(this.#key(a, `${kind}:categories`), this.#lists, async () =>
      parseCategories(await this.#xtream.categories(a.credentials, kind)), refresh);
  }

  async categories(a: OpenAccount, kind: Kind, manage: boolean): Promise<Category[]> {
    const [categories, items] = await Promise.all([this.#categories(a, kind), this.#items(a, kind)]);
    const counts = new Map<string, number>();
    const hidden = this.#hidden.get(a.id, kind);
    for (const item of items) if (manage || isVisible(item, hidden)) for (const id of item.categoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const favorites = this.#favorites.get(a.id, `${kind}:categories`);
    const shown = categories
      .map((c) => ({ ...c, count: counts.get(c.id) ?? 0, hidden: hidden.categories.has(c.id), favorite: favorites.has(c.id) }))
      .filter((c) => c.count > 0 && (manage || !c.hidden));
    if (manage || favorites.size === 0) return shown;
    const order = [...favorites];
    return [...shown.filter((c) => c.favorite).sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id)), ...shown.filter((c) => !c.favorite)];
  }

  #publicItem(userId: number, a: OpenAccount, kind: Kind, i: CatalogItem): Item {
    return {
      id: i.id, name: i.name, number: i.number, year: i.year, rating: i.rating,
      hidden: this.#hidden.get(a.id, kind).items.has(i.id),
      favorite: this.#favorites.get(a.id, kind).has(i.id),
      image: i.image && URL.canParse(i.image) ? this.#links.image(userId, i.image) : null,
      categoryIds: i.categoryIds,
    };
  }

  async items(userId: number, a: OpenAccount, kind: Kind, query: ItemQuery): Promise<Page<Item>> {
    const all = await this.#items(a, kind);
    const hidden = this.#hidden.get(a.id, kind);
    const favorites = this.#favorites.get(a.id, kind);
    // All of these are replaced, never changed, so the same ones mean the same list.
    const from = [all, hidden, favorites, query.category, query.q, query.manage, query.favorites];
    if (!this.#last || from.some((x, i) => x !== this.#last!.from[i])) this.#last = { from, ...this.#match(all, hidden, favorites, query) };
    const { matches, hidden: count } = this.#last;
    return {
      total: matches.length,
      hidden: count,
      items: matches.slice(query.offset, query.offset + query.limit).map((i) => this.#publicItem(userId, a, kind, i)),
    };
  }

  #match(all: CatalogItem[], hidden: HiddenSets, favorites: ReadonlySet<string>, query: ItemQuery) {
    // Favorites are shown even when hidden, so it is possible to hide everything else.
    const matches = query.favorites ? inOrder(filterItems(all, query), favorites) : filterItems(all, query).filter((i) =>
      query.manage ? inVisibleCategory(i, hidden) : isVisible(i, hidden));
    const anyHidden = hidden.items.size > 0 || hidden.categories.size > 0;
    return {
      matches,
      hidden: anyHidden ? all.reduce((n, i) => n + (isVisible(i, hidden) ? 0 : 1), 0) : 0,
    };
  }

  setFavorite(a: OpenAccount, kind: Kind, id: string, favorite: boolean, target: HideTarget = 'items') {
    this.#favorites.set(a.id, target === 'items' ? kind : `${kind}:categories`, id, favorite);
  }

  /** Hides or shows many entries at once. A filter matches exactly what the manage view lists for it. */
  async setHidden(a: OpenAccount, kind: Kind, r: HideRequest): Promise<string[]> {
    let ids = r.ids ?? [];
    if (r.match && r.target === 'items') {
      const hidden = this.#hidden.get(a.id, kind);
      ids = filterItems(await this.#items(a, kind), r.match).filter((i) => inVisibleCategory(i, hidden)).map((i) => i.id);
    }
    return this.#hidden.set(a.id, kind, r.target, ids, r.hide);
  }

  async #find(a: OpenAccount, kind: Kind, id: string) {
    const item = (await this.#items(a, kind)).find((i) => i.id === id);
    if (!item) throw notFound('This title');
    return item;
  }

  async channel(userId: number, a: OpenAccount, id: string): Promise<Item> {
    return this.#publicItem(userId, a, 'live', await this.#find(a, 'live', id));
  }

  async movie(userId: number, a: OpenAccount, id: string): Promise<MovieDetail> {
    const [item, info] = await Promise.all([
      this.#find(a, 'movies', id),
      // Details are a bonus: the film can still be played from the list entry alone.
      this.#cache.get(this.#key(a, `movie:${id}`), POLICY.info, async () =>
        parseMovieInfo(await this.#xtream.movieInfo(a.credentials, id))).catch(() => parseMovieInfo(null)),
    ]);
    const { ext, image, year, rating, ...details } = info;
    const base = this.#publicItem(userId, a, 'movies', item);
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
    const base = this.#publicItem(userId, a, 'series', item);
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

  /** The channels most likely to show a game, best first. */
  async channelsFor(userId: number, a: OpenAccount, game: Game, all: Game[]): Promise<{ channel: Item; sure: boolean }[]> {
    const [items, categories] = await Promise.all([this.#items(a, 'live'), this.#categories(a, 'live')]);
    const groups = new Map(categories.map((c) => [c.id, c.name]));
    const hidden = this.#hidden.get(a.id, 'live');
    const favorites = this.#favorites.get(a.id, 'live');
    const busy = busyWith(game, all);
    const best = items.map((i) => ({
      item: i,
      score: nameScore({
        name: i.name, group: i.categoryIds.map((c) => groups.get(c) ?? '').join(' '),
        favorite: favorites.has(i.id), hidden: !isVisible(i, hidden),
      }, game, busy),
    })).filter((x) => x.score > 0).sort((x, y) => y.score - x.score).slice(0, 12);
    // The guide costs the provider a request per channel, so it is asked only when names leave doubt.
    if (best.length && best[0]!.score < 85) {
      const queue = [...best];
      await Promise.all(Array.from({ length: 3 }, async () => {
        for (let x = queue.shift(); x; x = queue.shift()) {
          const guide = await this.epg(a, x.item.id, false).catch(() => []);
          x.score = guideScore(x.score, guide, game, all);
        }
      }));
      best.sort((x, y) => y.score - x.score);
    }
    return best.map((x) => ({ channel: this.#publicItem(userId, a, 'live', x.item), sure: x.score >= SURE }));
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
