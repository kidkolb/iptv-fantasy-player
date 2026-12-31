import type { FantasySettings } from '../../../shared/fantasy.ts';
import type { HideTarget, Kind, PlayKind } from '../../../shared/types.ts';
import type { OpenAccount } from '../../../server/accounts.ts';
import { Cache, type Keeper } from '../../../server/cache.ts';
import { Catalog } from '../../../server/catalog.ts';
import { AppError, badRequest, notFound, statusError } from '../../../server/errors.ts';
import { ESPN, Fantasy } from '../../../server/fantasy.ts';
import type { FavoriteList } from '../../../server/favorites.ts';
import type { HiddenSets } from '../../../server/hidden.ts';
import { normaliseServerUrl, Xtream, type Credentials } from '../../../server/xtream.ts';

// The TV app has no server. This answers the same requests on the device, using the server's own
// provider, catalog and scoring code. Requests to the outside go through the Android side.

type ByKind<T> = Partial<Record<Kind, T>>;
interface Saved {
  accounts: OpenAccount[];
  hidden: Record<string, ByKind<Record<HideTarget, string[]>>>;
  favorites: Record<string, Partial<Record<FavoriteList, string[]>>>;
  fantasy: string | null;
}

const ME = 1;

/** What this needs from the device. The page provides it, because this runs beside the page, not in it. */
export interface Device {
  /** The saved data, as last given to `save`. */
  saved: string;
  save(data: string): void;
  /** Bytes from one of the addresses in Local.java. The note says what went wrong, or is 'ok'. */
  fetch(address: string, timeout: number): Promise<{ status: number; note: string; body: ArrayBuffer }>;
  espnFound(): Promise<string>;
  /** Where lists stay when the app closes. */
  lists?: Keeper;
}
let device: Device;

async function get(route: string, param: string, timeout: number): Promise<{ status: number; text: string }> {
  const { status, note, body } = await device.fetch(`${route}${encodeURIComponent(param)}`, timeout);
  if (note === 'timeout') throw new AppError(504, 'provider_timeout', 'The provider took too long to respond.');
  if (note !== 'ok') throw new AppError(502, 'provider_unreachable', 'Could not connect to the provider. Check the address and your network.');
  return { status, text: new TextDecoder().decode(body) };
}

async function json(url: URL): Promise<unknown> {
  const load = () => get('/native/get?u=', url.href, 120_000);
  const res = await load().catch((err: AppError) => (err.code === 'provider_unreachable' ? load() : Promise.reject(err)));
  if (res.status !== 200) throw statusError(res.status);
  const text = res.text.trim();
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(502, 'provider_bad_response', 'The provider sent a reply that is not valid playlist data. Check the server address.');
  }
}

export function localBackend(on: Device) {
  device = on;
  const saved: Saved = { accounts: [], hidden: {}, favorites: {}, fantasy: null, ...JSON.parse(device.saved || '{}') };
  const save = () => device.save(JSON.stringify(saved));

  const hidden = {
    get(account: string, kind: Kind): HiddenSets {
      const h = saved.hidden[account]?.[kind];
      return cachedSets(h);
    },
    set(account: string, kind: Kind, target: HideTarget, ids: string[], hide: boolean): string[] {
      const old = saved.hidden[account]?.[kind] ?? { categories: [], items: [] };
      const now = new Set(old[target]);
      const changed = [...new Set(ids)].filter((id) => now.has(id) !== hide);
      for (const id of changed) if (hide) now.add(id); else now.delete(id);
      (saved.hidden[account] ??= {})[kind] = { ...old, [target]: [...now] };
      save();
      return changed;
    },
    forget() {},
  };
  // Read for every item on screen, so the sets are built once per saved list.
  const sets = new WeakMap<object, HiddenSets>();
  const NONE: HiddenSets = { categories: new Set(), items: new Set() };
  function cachedSets(h: Record<HideTarget, string[]> | undefined): HiddenSets {
    if (!h) return NONE;
    let s = sets.get(h);
    if (!s) sets.set(h, s = { categories: new Set(h.categories), items: new Set(h.items) });
    return s;
  }
  const stars = new WeakMap<string[], ReadonlySet<string>>();
  const NO_STARS: string[] = [];
  const favorites = {
    get(account: string, kind: FavoriteList) {
      const list = saved.favorites[account]?.[kind] ?? NO_STARS;
      let s = stars.get(list);
      if (!s) stars.set(list, s = new Set(list));
      return s;
    },
    set(account: string, kind: FavoriteList, id: string, favorite: boolean) {
      const rest = (saved.favorites[account]?.[kind] ?? []).filter((x) => x !== id);
      (saved.favorites[account] ??= {})[kind] = favorite ? [...rest, id] : rest;
      save();
    },
    forget() {},
  };

  const xtream = new Xtream({ json });
  const catalog = new Catalog(xtream, new Cache(300_000, device.lists), {
    image: (_user, url) => `/native/image?u=${encodeURIComponent(url)}`,
    media: (_user, _account, url) => url, // Goes straight to the player on this device.
  }, hidden, favorites, { ttlMs: 12 * 3_600_000, staleMs: 14 * 24 * 3_600_000, keep: true }); // Reading a long list takes a TV many seconds, so an old one is shown first.
  const fantasy = new Fantasy(
    { load: () => saved.fantasy, save: (_user, data) => { saved.fantasy = data; save(); } },
    (url) => get('/native/get?u=', url, 15_000),
    ESPN,
    {
      get: (path, players) => get(`/native/league?${players ? `players=${players}&` : ''}p=`, path, 15_000),
      found: async () => JSON.parse(await device.espnFound() || 'null'),
    },
    undefined,
    (_user, url) => `/native/image?u=${encodeURIComponent(url)}`,
  );

  const account = (id: string) => {
    const a = saved.accounts.find((x) => x.id === id);
    if (!a) throw notFound('This account');
    return a;
  };

  async function handle(method: string, url: URL, body: any): Promise<unknown> {
    const q = url.searchParams;
    const [root, id = '', a = '', b = '', c = '', d] = url.pathname.slice(1).split('/');
    if (root === 'session') return { user: { username: 'TV' }, registrationOpen: false, desktop: true };
    if (root === 'fantasy') {
      if (id === 'scores') return fantasy.scores(ME);
      if (id === 'players') return fantasy.search(q.get('q') ?? '');
      if (id === 'league') return { league: await fantasy.look(body?.leagueId) };
      if (method === 'PUT') { fantasy.save(ME, body as Partial<FantasySettings>); return { ok: true }; }
      return fantasy.settings(ME);
    }
    if (root !== 'accounts') throw notFound('This page');

    if (!id) {
      if (method === 'GET') {
        return saved.accounts.map((x) => ({ id: x.id, name: x.name, serverUrl: x.credentials.serverUrl, demo: false, usernameHint: `${x.credentials.username.slice(0, 2)}•••` }));
      }
      if (!body.authorised) throw badRequest('Confirm that you are authorised to use this subscription.');
      if (!body.username || !body.password) throw badRequest('Enter the username and password from your provider.');
      const credentials: Credentials = { serverUrl: normaliseServerUrl(body.serverUrl), username: body.username, password: body.password };
      await xtream.login(credentials);
      const added = { id: crypto.randomUUID(), name: body.name, revision: 1, credentials };
      saved.accounts.push(added);
      save();
      return { id: added.id };
    }

    const own = account(id);
    if (!a) {
      if (method === 'DELETE') {
        saved.accounts = saved.accounts.filter((x) => x !== own);
        delete saved.hidden[id];
        delete saved.favorites[id];
      } else {
        const old = own.credentials;
        const serverUrl = normaliseServerUrl(body.serverUrl);
        if (serverUrl !== old.serverUrl && !(body.username && body.password)) {
          throw badRequest('Enter the username and password again when changing the server address.');
        }
        const next = { serverUrl, username: body.username || old.username, password: body.password || old.password };
        if (JSON.stringify(next) !== JSON.stringify(old)) await xtream.login(next);
        if (serverUrl !== old.serverUrl) {
          delete saved.hidden[id];
          delete saved.favorites[id];
        }
        Object.assign(own, { name: body.name, credentials: next, revision: own.revision + 1 });
      }
      catalog.forget(id);
      save();
      return { id };
    }
    if (a === 'status') return catalog.status(own);
    if (a === 'play') return catalog.playback(ME, own, b as PlayKind, c, q.get('ext') ?? 'mp4');
    if (a === 'items') {
      if (d === 'epg') return catalog.epg(own, c, q.get('full') === 'true');
      if (b === 'live') return catalog.channel(ME, own, c);
      return b === 'movies' ? catalog.movie(ME, own, c) : catalog.series(ME, own, c);
    }
    const kind = a as Kind;
    if (b === 'categories') return catalog.categories(own, kind, q.get('manage') === 'true');
    if (b === 'favorites') { catalog.setFavorite(own, kind, body.id, body.favorite, body.target); return { ok: true }; }
    if (b === 'hidden') return { changed: await catalog.setHidden(own, kind, body) };
    if (b === 'refresh') { await catalog.refresh(own, kind); return { ok: true }; }
    return catalog.items(ME, own, kind, {
      category: q.get('category') || undefined, q: q.get('q') || undefined,
      manage: q.get('manage') === 'true', favorites: q.get('favorites') === 'true',
      offset: Number(q.get('offset') ?? 0), limit: Number(q.get('limit') ?? 60),
    });
  }

  return (method: string, path: string, body: unknown) => handle(method, new URL(path, location.origin), body);
}
