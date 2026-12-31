// The Android side of the TV app (android/.../Bridge.java). Everything here is on the device.

/** Where a screen is on the TV, as parts of the whole. Without a width it plays on out of sight. */
export interface Place { screen: number; x: number; y: number; w: number; h: number; loud: boolean }
export interface PlayRequest extends Place {
  /** How many screens there are. */
  of: number;
  id: number; url: string; type: 'hls' | 'mpegts' | 'file'; live: boolean;
  /** Milliseconds. */
  start: number; startBuffer: number; rebuffer: number;
  /** Languages to prefer, or nothing. */
  audio?: string; text?: string;
}

export interface Native {
  /** Saved app data, encrypted on the device by the Android side. Empty the first time. */
  load(): string;
  save(data: string): void;
  play(request: string): void;
  /** Moves screens and the sound, given as a list of Place. */
  arrange(places: string): void;
  stop(screen: number): void;
  pause(paused: boolean): void;
  seek(ms: number): void;
  /** Subtitles or sound in another language: the key of a Track, or -1 for no subtitles. */
  choose(text: boolean, key: number): void;
  speed(screen: number, rate: number): void;
  /** Opens a box to type in, given as a TypeRequest. A 'text' event follows when it closes. */
  type(request: string): void;
  /** Opens ESPN's own site over the app. */
  espn(): void;
  /** The league last opened there, as JSON, or an empty string. */
  espnFound(): string;
  /** Of the installed app. */
  version(): string;
  /** Downloads and installs a version, given as 1.2.3. 'update' events follow. */
  update(version: string): void;
  /** Fetches a movie to the TV, given as JSON: id, file, url and the size if known. 'download' events follow. */
  getFile(request: string): void;
  /** Breaks that off; what is there stays, to go on from. */
  stopFile(): void;
  dropFile(file: string): void;
  exit(): void;
}

export interface TypeRequest {
  label: string; value: string; max: number;
  kind: 'text' | 'exact' | 'url' | 'password' | 'number';
}

export interface PlayerEvent {
  type: 'player'; id: number;
  state: 'buffering' | 'ready' | 'ended' | 'error';
  playing: boolean; position: number; duration: number; ahead: number;
  /** With an error: what went wrong, and the provider's HTTP status if it sent one. */
  code?: 'http' | 'timeout' | 'network' | 'format' | 'unsupported'; status?: number;
}
export interface Track { key: number; name: string; language?: string; on: boolean }
export interface TracksEvent { type: 'tracks'; id: number; audio: Track[]; text: Track[] }
export interface UpdateEvent { type: 'update'; state: 'downloading' | 'permission' | 'asked' | 'cancelled' | 'key' | 'failed'; percent: number }
/** Sizes in bytes. */
export interface DownloadEvent { type: 'download'; id: number; state: 'going' | 'done' | 'error'; bytes: number; size: number; code?: 'http' | 'space' | 'page' | 'network'; status?: number; free?: number }
export type Key = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'playpause' | 'play' | 'pause' | 'rewind' | 'forward' | 'channelup' | 'channeldown' | 'menu';
export type TvEvent = PlayerEvent | TracksEvent | UpdateEvent | DownloadEvent | { type: 'key'; key: Key; repeat?: boolean } | { type: 'text'; value: string } | { type: 'sleep' } | { type: 'wake' };

declare global {
  interface Window { Tv: Native; tvEvent: (e: TvEvent) => void }
}

const listeners = new Set<(e: TvEvent) => void>();
window.tvEvent = (e) => [...listeners].forEach((l) => l(e));
export function onTv(listener: (e: TvEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
