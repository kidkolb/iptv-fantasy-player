// The contract between server and web app. Nothing here may carry provider credentials or URLs
// that contain them.

export type ErrorCode =
  | 'bad_request' | 'unauthenticated' | 'forbidden' | 'not_found' | 'rate_limited' | 'internal'
  | 'scores_unavailable' | 'link_expired' | 'credentials_unreadable' | 'no_space' | 'not_a_file'
  | 'provider_auth' | 'provider_refused' | 'provider_not_found' | 'provider_timeout'
  | 'provider_unreachable' | 'provider_bad_response' | 'provider_blocked_address';

export interface ApiErrorBody { error: { code: ErrorCode; message: string } }

export interface SessionInfo { user: { username: string } | null; registrationOpen: boolean; desktop: boolean }

export interface Account {
  id: string;
  name: string;
  serverUrl: string;
  /** The built-in demo, which plays test videos from the app itself. */
  demo: boolean;
  /** Masked, for example "jo•••". */
  usernameHint: string;
}

export interface AccountStatus {
  status: string;
  expiresAt: number | null;
  activeConnections: number | null;
  maxConnections: number | null;
  trial: boolean;
}

export type Kind = 'live' | 'movies' | 'series';

export type HideTarget = 'categories' | 'items';

/** `hidden` is only ever true in the manage view, which lists hidden entries too. Favorites come first in the other. */
export interface Category { id: string; name: string; count: number; hidden: boolean; favorite: boolean }

export interface Item {
  id: string;
  name: string;
  image: string | null;
  /** Channel number (live only). */
  number: number | null;
  year: string | null;
  rating: string | null;
  hidden: boolean;
  favorite: boolean;
  categoryIds: string[];
}

/** `hidden` counts everything the owner has hidden in this section, whatever the filter. */
export interface Page<T> { items: T[]; total: number; hidden: number }

export interface HideRequest {
  target: HideTarget;
  hide: boolean;
  /** Either explicit ids, or every item matching a filter. */
  ids?: string[];
  match?: { q: string; category: string };
}
export interface HideResult { changed: string[] }

export interface Programme { id: string; title: string; description: string; start: number; end: number }

export interface Details {
  plot: string | null;
  genre: string | null;
  cast: string | null;
  director: string | null;
  duration: string | null;
}

export interface MovieDetail extends Item, Details { ext: string }

export interface Episode {
  id: string;
  number: number | null;
  title: string;
  plot: string | null;
  duration: string | null;
  ext: string;
}
export interface Season { number: number; name: string; episodes: Episode[] }
export interface SeriesDetail extends Item, Details { seasons: Season[] }

export type PlayKind = 'live' | 'movie' | 'episode';
export interface Source { type: 'hls' | 'mpegts' | 'file'; url: string }
/** Sources in order of preference; the player falls through them on failure. */
export interface Playback { sources: Source[]; live: boolean }
