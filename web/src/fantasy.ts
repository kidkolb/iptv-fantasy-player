import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { BIG, change, playOf, round, type FantasyScores, type FantasySettings, type FantasySide, type Play } from '../../shared/fantasy.ts';
import { api } from './api.ts';
import { extraDelay } from './player/behind.ts';

export const useFantasy = () =>
  useQuery({ queryKey: ['fantasy'], queryFn: () => api<FantasySettings>('/fantasy') });

export function useSaveFantasy() {
  const client = useQueryClient();
  return useMutation({
    scope: { id: 'fantasy' }, // One at a time, in order.
    mutationFn: (part: Partial<FantasySettings>) => api('/fantasy', { method: 'PUT', body: part }),
    onMutate: (part) => client.setQueryData<FantasySettings>(['fantasy'], (s) => s && { ...s, ...part }),
    onError: () => client.invalidateQueries({ queryKey: ['fantasy'] }),
    onSuccess: (_r, part) => {
      if ('mine' in part || 'theirs' in part || 'away' in part || 'league' in part) void client.invalidateQueries({ queryKey: ['fantasy-scores'] });
    },
  });
}

/** Shows a change on screen without saving it yet. */
export function usePreviewFantasy() {
  const client = useQueryClient();
  return (part: Partial<FantasySettings>) => client.setQueryData<FantasySettings>(['fantasy'], (s) => s && { ...s, ...part });
}

const lineupKey = (s: FantasySettings | undefined) => (s?.league
  ? `league ${s.league.leagueId} ${s.league.teamId}`
  : [s?.away, ...s?.mine ?? [], '-', ...s?.theirs ?? []].map((p) => (typeof p === 'object' ? p.id : p)).join());

export const useScores = (s: FantasySettings | undefined) =>
  useQuery({
    queryKey: ['fantasy-scores', lineupKey(s)],
    queryFn: () => api<FantasyScores>('/fantasy/scores'),
    enabled: !!s && (!!s.league || s.mine.length + s.theirs.length > 0),
    staleTime: 2_000,
    placeholderData: (old) => old, // A changed lineup keeps the old scores up until the new ones arrive.
    refetchInterval: (q) => (q.state.data?.refresh ?? 60) * 1000,
  });

type Totals = [home: number, away: number];
export interface Popup {
  items: { id: string; name: string; side: 0 | 1; mine: boolean; text: string; points: number; play: Play | null }[];
  names: [home: string, away: string];
  before: Totals;
  after: Totals;
}

/** Gets the flat animation, where there are no films. */
export const isBig = (p: Popup) => p.items.some((i) => i.points >= BIG);

/** Compares two looks at the scores. Null when nothing is worth interrupting for. */
export function popupFor(before: FantasyScores, after: FantasyScores, minYards: number): Popup | null {
  if (!before.home || !before.away || !after.home || !after.away) return null;
  const plays = (was: FantasySide, now: FantasySide, side: 0 | 1) => now.players.flatMap((p) => {
    const old = was.players.find((x) => x.id === p.id);
    const c = old && change(old, p, minYards);
    return c ? [{ id: p.id, name: p.name, side, mine: now.mine, ...c, play: playOf(old!, p) }] : [];
  });
  const items = [...plays(before.home, after.home, 0), ...plays(before.away, after.away, 1)].sort((a, b) => b.points - a.points);
  if (!items.length) return null;
  // ESPN's league totals can trail the play by a few seconds; count the play in meanwhile.
  const settle = (was: number, now: number, side: 0 | 1) => (was !== now ? now
    : round(now + items.filter((i) => i.side === side).reduce((n, i) => n + i.points, 0)));
  const from: Totals = [before.home.total, before.away.total];
  return {
    items, names: [after.home.name, after.away.name], before: from,
    after: [settle(from[0], after.home.total, 0), settle(from[1], after.away.total, 1)],
  };
}

const GAP = 90_000; // After sleep or a lost connection, catch up quietly instead of replaying it all.
const popupListeners = new Set<(p: Popup) => void>();
export const showPopup = (p: Popup) => popupListeners.forEach((l) => l(p));
export function onPopup(listener: (p: Popup) => void) {
  popupListeners.add(listener);
  return () => { popupListeners.delete(listener); };
}

// What the screen shows, which trails the latest scores by the chosen delay.
let shown: { key: string; scores: FantasyScores; at: number } | null = null;
const shownListeners = new Set<() => void>();
const setShown = (next: typeof shown) => { shown = next; shownListeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { shownListeners.add(l); return () => { shownListeners.delete(l); }; };
export const useShownScores = () => useSyncExternalStore(subscribe, () => shown)?.scores ?? null;

// When each play reached this app, to measure how far a stream runs behind.
const arrivals = new Map<string, number>();
export const arrivedAt = (playId: string) => arrivals.get(playId) ?? Date.now();
function noteArrivals(scores: FantasyScores, at: number) {
  for (const { play } of scores.games) {
    if (!play || arrivals.has(play.id)) continue;
    arrivals.set(play.id, at);
    if (arrivals.size > 200) arrivals.delete(arrivals.keys().next().value!);
  }
}

/** Splits off the updates old enough to show: as old as the chosen delay plus what the stream has fallen behind. */
export function due<T extends { at: number }>(waiting: T[], now: number, delay: number, extra: number): [show: T[], wait: T[]] {
  const n = waiting.findIndex((w) => now - w.at < Math.max(0, delay + extra) * 1000);
  return n < 0 ? [waiting, []] : [waiting.slice(0, n), waiting.slice(n)];
}

/** Follows the scores on every screen. Used once, at the top of the app. */
export function useWatchScores() {
  const settings = useFantasy().data;
  const { data, dataUpdatedAt, isPlaceholderData } = useScores(settings);
  const key = lineupKey(settings);
  const active = !!settings;
  const { popups = false, minYards = 5, delay = 0 } = settings ?? {};

  const waiting = useRef<{ key: string; scores: FantasyScores; at: number }[]>([]);
  const release = useRef(() => {});
  release.current = () => {
    waiting.current = waiting.current.filter((w) => w.key === key);
    const [show, wait] = due(waiting.current, Date.now(), delay, extraDelay());
    waiting.current = wait;
    for (const next of show) {
      const last = shown;
      setShown(next);
      if (!popups || !last || next.at - last.at > GAP) continue;
      const popup = popupFor(last.scores, next.scores, minYards);
      if (popup) showPopup(popup);
    }
  };

  useEffect(() => {
    if (!active || !data || isPlaceholderData) return;
    noteArrivals(data, dataUpdatedAt);
    const next = { key, scores: data, at: dataUpdatedAt };
    if (shown?.key !== key) return setShown(next); // Another lineup is shown at once, and silently.
    if (dataUpdatedAt > (waiting.current.at(-1)?.at ?? shown.at)) waiting.current.push(next);
    release.current();
  }, [active, data, dataUpdatedAt, isPlaceholderData, key]);
  useEffect(() => {
    const t = setInterval(() => release.current(), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => () => setShown(null), []); // Signing out.
}
