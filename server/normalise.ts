// Turns loosely-typed provider JSON into our own shapes. Panels disagree on types (numbers as
// strings, objects in place of arrays, [] in place of {}), so nothing here trusts the input.
import type { AccountStatus, Details, Programme, Season } from '../shared/types.ts';

type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

export function str(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s === '' ? null : s;
}

function num(v: unknown): number | null {
  const s = str(v);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** A list of objects from an array, or from an object used as a map. */
export function list(v: unknown): Obj[] {
  if (Array.isArray(v)) return v.filter(isObj);
  if (isObj(v) && !('user_info' in v)) return Object.values(v).filter(isObj);
  return [];
}

/** Only digits: ids are placed in provider URLs. */
export const safeId = (v: unknown) => {
  const s = str(v);
  return s && /^\d{1,20}$/.test(s) ? s : null;
};
export const safeExt = (v: unknown) => {
  const s = str(v)?.toLowerCase();
  return s && /^[a-z0-9]{1,5}$/.test(s) ? s : 'mp4';
};

/** Checked in full only for what is shown: there can be a hundred thousand. */
const likelyUrl = (v: unknown) => {
  const s = str(v);
  return s && s.length < 2048 && /^https?:\/\/[^\s/?#]/i.test(s) ? s : null;
};
const httpUrl = (v: unknown) => {
  const s = str(v);
  return s && s.length < 2048 && /^https?:\/\//i.test(s) && URL.canParse(s) ? s : null;
};

export const searchable = (s: string) => (/^[\x00-\x7f]*$/.test(s) ? s : s.normalize('NFD').replace(/\p{M}/gu, '')).toLowerCase();

export interface CatalogItem {
  id: string;
  name: string;
  /** Made when first searched: that takes a while for a long list. */
  search?: string;
  image: string | null;
  number: number | null;
  year: string | null;
  rating: string | null;
  categoryIds: string[];
  ext: string;
}

const yearOf = (o: Obj) =>
  /\b(?:19|20)\d\d\b/.exec(str(o.year) ?? str(o.releaseDate) ?? str(o.release_date) ?? str(o.releasedate) ?? '')?.[0] ?? null;

const ratingOf = (o: Obj) => {
  const n = num(o.rating);
  return n !== null && n > 0 && n <= 10 ? String(Math.round(n * 10) / 10) : null;
};

export function parseCatalog(raw: unknown, idField: 'stream_id' | 'series_id'): CatalogItem[] {
  const seen = new Set<string>();
  const out: CatalogItem[] = [];
  for (const o of list(raw)) {
    const id = safeId(o[idField]);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = str(o.name) ?? str(o.title) ?? 'Untitled';
    const many = Array.isArray(o.category_ids) ? o.category_ids : [];
    out.push({
      id,
      name,
      image: likelyUrl(o.stream_icon) ?? likelyUrl(o.cover),
      number: num(o.num),
      year: yearOf(o),
      rating: ratingOf(o),
      categoryIds: [...new Set([o.category_id, ...many].map(str).filter((c) => c !== null))],
      ext: safeExt(o.container_extension),
    });
  }
  return out;
}

export const parseCategories = (raw: unknown) =>
  list(raw).flatMap((o) => {
    const id = str(o.category_id);
    return id ? [{ id, name: str(o.category_name) ?? 'Unnamed category' }] : [];
  });

/** EPG text is normally base64, but some panels send it plain. */
export function decodeEpgText(v: unknown): string {
  const s = str(v);
  if (!s) return '';
  if (/^[A-Za-z0-9+/\s]+={0,2}$/.test(s) && s.replace(/\s/g, '').length % 4 === 0) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
      if (!/[\x00-\x08\x0e-\x1f]/.test(text)) return text.trim();
    } catch { /* Not base64-encoded UTF-8: use as is. */ }
  }
  return s;
}

/** Entries without Unix timestamps are dropped: the text times have no reliable time zone. */
export function parseEpg(raw: unknown): Programme[] {
  const byStart = new Map<number, Programme>();
  for (const o of list(obj(raw).epg_listings)) {
    const start = num(o.start_timestamp);
    const end = num(o.stop_timestamp);
    if (!start || !end || end <= start) continue;
    byStart.set(start, {
      id: String(start),
      title: decodeEpgText(o.title) || 'Untitled programme',
      description: decodeEpgText(o.description),
      start: start * 1000,
      end: end * 1000,
    });
  }
  return [...byStart.values()].sort((a, b) => a.start - b.start);
}

export interface ProviderInfo extends AccountStatus { formats: string[] | null }

/** Returns null when the reply is not an Xtream login reply, and "denied" for bad credentials. */
export function parseLogin(raw: unknown): ProviderInfo | 'denied' | null {
  const user = obj(raw).user_info;
  if (!isObj(user)) return null;
  if (num(user.auth) === 0) return 'denied';
  const expires = num(user.exp_date);
  const formats = Array.isArray(user.allowed_output_formats)
    ? user.allowed_output_formats.map(str).filter((f) => f !== null) : [];
  return {
    status: str(user.status) ?? 'Unknown',
    expiresAt: expires ? expires * 1000 : null,
    activeConnections: num(user.active_cons),
    maxConnections: num(user.max_connections),
    trial: num(user.is_trial) === 1,
    formats: formats.length ? formats : null,
  };
}

const duration = (o: Obj) => {
  const s = str(o.duration);
  return s && !/^[0:]+$/.test(s) ? s : null;
};

function details(info: Obj): Details {
  return {
    plot: str(info.plot) ?? str(info.description),
    genre: str(info.genre),
    cast: str(info.cast) ?? str(info.actors),
    director: str(info.director),
    duration: duration(info),
  };
}

export const parseMovieInfo = (raw: unknown) => {
  const info = obj(obj(raw).info);
  return {
    ...details(info),
    image: httpUrl(info.movie_image) ?? httpUrl(info.cover_big),
    year: yearOf(info),
    rating: ratingOf(info),
    ext: str(obj(obj(raw).movie_data).container_extension),
  };
};

export function parseSeriesInfo(raw: unknown) {
  const root = obj(raw);
  const info = obj(root.info);
  const names = new Map(list(root.seasons).map((s) => [num(s.season_number), str(s.name)]));

  // `episodes` is { "1": [...] } on most panels and [[...], [...]] on some.
  const groups: [string, unknown][] = isObj(root.episodes)
    ? Object.entries(root.episodes)
    : Array.isArray(root.episodes) ? root.episodes.map((g, i) => [String(i + 1), g]) : [];

  const seasons = new Map<number, Season>();
  for (const [key, group] of groups) {
    for (const e of Array.isArray(group) ? group.filter(isObj) : isObj(group) ? [group] : []) {
      const id = safeId(e.id);
      if (!id) continue;
      const seasonNo = num(e.season) ?? num(key) ?? 1;
      let season = seasons.get(seasonNo);
      if (!season) {
        season = { number: seasonNo, name: names.get(seasonNo) ?? (seasonNo === 0 ? 'Specials' : `Season ${seasonNo}`), episodes: [] };
        seasons.set(seasonNo, season);
      }
      const epInfo = obj(e.info);
      const number = num(e.episode_num);
      season.episodes.push({
        id,
        number,
        title: str(e.title) ?? `Episode ${number ?? season.episodes.length + 1}`,
        plot: str(epInfo.plot),
        duration: duration(epInfo),
        ext: safeExt(e.container_extension),
      });
    }
  }
  return {
    ...details(info),
    name: str(info.name),
    image: httpUrl(info.cover),
    year: yearOf(info),
    rating: ratingOf(info),
    seasons: [...seasons.values()].sort((a, b) => (a.number || Infinity) - (b.number || Infinity)),
  };
}
