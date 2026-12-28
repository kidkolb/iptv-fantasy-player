import type { Kind, PlayKind, Source } from '../shared/types.ts';
import { AppError, badRequest } from './errors.ts';
import { parseLogin, type ProviderInfo } from './normalise.ts';
import type { Upstream } from './upstream.ts';

export interface Credentials { serverUrl: string; username: string; password: string }

/**
 * Accepts what people paste: a bare host, a base address, or a full player_api.php / get.php link.
 * Any login in the link is dropped here so it is never stored as part of the address.
 */
export function normaliseServerUrl(input: string): string {
  const text = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  if (!URL.canParse(withScheme)) throw badRequest('Enter a valid server address, such as https://example.com:8080.');
  const url = new URL(withScheme);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw badRequest('The server address must use http or https.');
  const path = url.pathname.replace(/\/[^/]+\.php$/i, '').replace(/\/+$/, '');
  return url.origin + path;
}

const ACTIONS = {
  live: { categories: 'get_live_categories', items: 'get_live_streams' },
  movies: { categories: 'get_vod_categories', items: 'get_vod_streams' },
  series: { categories: 'get_series_categories', items: 'get_series' },
} as const;

/** The only place that builds provider URLs. Uses the player_api.php actions common to Xtream panels. */
export class Xtream {
  #http: Pick<Upstream, 'json'>;
  constructor(http: Pick<Upstream, 'json'>) {
    this.#http = http;
  }

  async #call(c: Credentials, params: Record<string, string> = {}): Promise<unknown> {
    const url = new URL(`${c.serverUrl}/player_api.php`);
    url.search = new URLSearchParams({ username: c.username, password: c.password, ...params }).toString();
    const raw = await this.#http.json(url);
    if (parseLogin(raw) === 'denied') throw new AppError(502, 'provider_auth', 'The provider rejected this username or password.');
    return raw;
  }

  async login(c: Credentials): Promise<ProviderInfo> {
    const info = parseLogin(await this.#call(c));
    if (!info || info === 'denied') {
      throw new AppError(502, 'provider_bad_response', 'This server did not answer like a supported provider. Check the address.');
    }
    return info;
  }

  categories(c: Credentials, kind: Kind) { return this.#call(c, { action: ACTIONS[kind].categories }); }
  items(c: Credentials, kind: Kind) { return this.#call(c, { action: ACTIONS[kind].items }); }
  movieInfo(c: Credentials, id: string) { return this.#call(c, { action: 'get_vod_info', vod_id: id }); }
  seriesInfo(c: Credentials, id: string) { return this.#call(c, { action: 'get_series_info', series_id: id }); }
  shortEpg(c: Credentials, id: string) { return this.#call(c, { action: 'get_short_epg', stream_id: id, limit: '12' }); }
  fullEpg(c: Credentials, id: string) { return this.#call(c, { action: 'get_simple_data_table', stream_id: id }); }

  /** Media addresses contain the login: they must be sealed before leaving the server. */
  sources(c: Credentials, kind: PlayKind, id: string, ext: string, formats: string[] | null): Source[] {
    const url = (folder: string, e: string) =>
      `${c.serverUrl}/${folder}/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${id}.${e}`;
    if (kind !== 'live') return [{ type: ext === 'm3u8' ? 'hls' : 'file', url: url(kind === 'movie' ? 'movie' : 'series', ext) }];

    const hls: Source = { type: 'hls', url: url('live', 'm3u8') };
    const ts: Source = { type: 'mpegts', url: url('live', 'ts') };
    if (!formats) return [hls, ts];
    const allowed = [...(formats.includes('m3u8') ? [hls] : []), ...(formats.includes('ts') ? [ts] : [])];
    return allowed.length ? allowed : [hls, ts];
  }
}
