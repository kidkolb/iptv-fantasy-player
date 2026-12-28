import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { change, round, type FantasyScores, type FantasySettings, type FantasySide } from '../../shared/fantasy.ts';
import { STORE } from '../../shared/edition.ts';
import { api } from './api.ts';

export const useFantasy = () =>
  useQuery({ queryKey: ['fantasy'], queryFn: () => api<FantasySettings>('/fantasy'), enabled: !STORE });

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
  items: { id: string; name: string; side: 0 | 1; mine: boolean; text: string; points: number }[];
  names: [home: string, away: string];
  before: Totals;
  after: Totals;
}

/** A play worth this many points gets the full animation. */
export const BIG = 5;
export const isBig = (p: Popup) => p.items.some((i) => i.points >= BIG);

/** Compares two looks at the scores. Null when nothing is worth interrupting for. */
export function popupFor(before: FantasyScores, after: FantasyScores, minYards: number): Popup | null {
  if (!before.home || !before.away || !after.home || !after.away) return null;
  const plays = (was: FantasySide, now: FantasySide, side: 0 | 1) => now.players.flatMap((p) => {
    const old = was.players.find((x) => x.id === p.id);
    const c = old && change(old, p, minYards);
    return c ? [{ id: p.id, name: p.name, side, mine: now.mine, ...c }] : [];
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

/** Follows the scores on every screen. Used once, at the top of the app. */
export function useWatchScores() {
  const settings = useFantasy().data;
  const { data, dataUpdatedAt, isPlaceholderData } = useScores(settings);
  const key = lineupKey(settings);
  const active = !!settings;
  const { popups = false, minYards = 5, delay = 0 } = settings ?? {};

  useEffect(() => {
    if (!active || !data || isPlaceholderData) return;
    const apply = () => {
      const last = shown;
      if (last && last.at >= dataUpdatedAt && last.key === key) return;
      setShown({ key, scores: data, at: dataUpdatedAt });
      if (!popups || last?.key !== key || dataUpdatedAt - last.at > GAP) return;
      const popup = popupFor(last.scores, data, minYards);
      if (popup) showPopup(popup);
    };
    if (delay === 0 || shown?.key !== key) return apply();
    // Not cancelled by the next update: each one is shown in its turn.
    setTimeout(() => { if (shown?.key === key) apply(); }, delay * 1000);
  }, [active, data, dataUpdatedAt, isPlaceholderData, key, popups, minYards, delay]);

  useEffect(() => () => setShown(null), []); // Signing out.
}
