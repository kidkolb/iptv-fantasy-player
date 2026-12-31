// What was not watched to the end, for "Continue watching". Kept on this device only.
import { useSyncExternalStore } from 'react';

export interface Watched {
  accountId: string;
  kind: 'movies' | 'series';
  /** The movie or the series. */
  id: string;
  /** Of a series: which episode. */
  episode?: { id: string; title: string };
  name: string; image: string | null;
  /** Seconds. */
  position: number; duration: number;
}
export type Watchable = Omit<Watched, 'position' | 'duration'>;

const KEY = 'watching', MOST = 40;
const same = (a: Watchable, b: Watchable) => a.accountId === b.accountId && a.kind === b.kind && a.id === b.id;

/** The list after watching up to `position`; the same list when nothing worth keeping changed. */
export function watched(list: Watched[], what: Watchable, position: number, duration: number): Watched[] {
  if (!(duration > 0)) return list;
  const old = list.find((w) => same(w, what)), rest = list.filter((w) => w !== old);
  const known = old && old.episode?.id === what.episode?.id;
  // The last bit is only the credits.
  if (duration - position <= Math.min(300, duration * 0.05)) return known ? rest : list;
  if (!known && position < Math.min(30, duration * 0.05)) return list; // Only a look.
  if (known && list[0] === old && Math.abs(old.position - position) < Math.min(10, duration * 0.05)) return list;
  return [{ ...what, position: Math.round(position), duration: Math.round(duration) }, ...rest].slice(0, MOST);
}

const read = (): Watched[] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
let list: Watched[] | null = null;
const listeners = new Set<() => void>();
const now = () => list ??= read();
function set(next: Watched[]) {
  if (next === now()) return;
  list = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export const useWatching = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, now);
export const watch = (what: Watchable) => (position: number, duration: number) => set(watched(now(), what, position, duration));
export const forget = (what: Watchable) => set(now().filter((w) => !same(w, what)));
export const forgetAll = (accountId: string, kind: Watched['kind']) => set(now().filter((w) => w.accountId !== accountId || w.kind !== kind));
/** A little before where it stopped, to get back into it. */
export const resumeAt = (w: Watched | undefined) => (w ? Math.max(0, w.position - Math.min(5, w.duration * 0.02)) : 0);

/** 43:10 or 1:03:10. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds)), two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
