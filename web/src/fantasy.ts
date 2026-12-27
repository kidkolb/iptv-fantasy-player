import { useQuery } from '@tanstack/react-query';
import { change, total, type FantasyPlayer, type FantasyScores, type FantasySettings } from '../../shared/fantasy.ts';
import { api } from './api.ts';

export const useFantasy = () =>
  useQuery({ queryKey: ['fantasy'], queryFn: () => api<FantasySettings>('/fantasy') });

export const useScores = (settings: FantasySettings | undefined) =>
  useQuery({
    // A changed lineup needs new scores, but the old ones stay up meanwhile.
    queryKey: ['fantasy-scores', [...settings?.mine ?? [], ...settings?.theirs ?? []].map((p) => p.id).join()],
    queryFn: () => api<FantasyScores>('/fantasy/scores'),
    enabled: !!settings && settings.mine.length + settings.theirs.length > 0,
    staleTime: 5_000,
    placeholderData: (old) => old,
    refetchInterval: (q) => (q.state.data?.refresh ?? 60) * 1000,
  });

export interface Popup {
  items: { id: string; name: string; side: 'mine' | 'theirs'; text: string; points: number }[];
  before: { mine: number; theirs: number };
  after: { mine: number; theirs: number };
}

/** Compares two looks at the scores. Null when nothing is worth interrupting for. */
export function popupFor(before: FantasyScores, after: FantasyScores, s: FantasySettings): Popup | null {
  const side = (players: FantasyPlayer[], name: 'mine' | 'theirs') => players.flatMap((p) => {
    const a = before.players[p.id];
    const b = after.players[p.id];
    const c = a && b && change(a, b, s.minYards);
    return c ? [{ id: p.id, name: p.name, side: name, ...c }] : [];
  });
  const items = [...side(s.mine, 'mine'), ...side(s.theirs, 'theirs')];
  const totals = (x: FantasyScores) => ({ mine: total(s.mine, x), theirs: total(s.theirs, x) });
  return items.length ? { items, before: totals(before), after: totals(after) } : null;
}

const listeners = new Set<(p: Popup) => void>();
export const showPopup = (p: Popup) => listeners.forEach((l) => l(p));
export function onPopup(listener: (p: Popup) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
