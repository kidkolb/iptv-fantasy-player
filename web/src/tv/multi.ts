// Up to six channels at once, each chosen by the viewer. What is on, and where on the TV.
import { useSyncExternalStore } from 'react';

export const MOST = 6;
export interface Channel { accountId: string; id: string }
/** `screen` is the player it runs on, which stays the same when it moves. */
export interface Tile extends Channel { screen: number }
export interface Multi {
  tiles: Tile[];
  /** The place a channel is being chosen for. At the end of the list, a new one. */
  picking: number | null;
}

let now: Multi | null = null;
const listeners = new Set<() => void>();
const set = (next: Multi | null) => { now = next; listeners.forEach((l) => l()); };
export const useMulti = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => now);

const free = (tiles: Tile[]) => [0, 1, 2, 3, 4, 5].find((n) => !tiles.some((t) => t.screen === n))!;

/** Starts with the channel that was on, and asks for the second. */
export const openMulti = (first: Channel) => set({ tiles: [{ ...first, screen: 0 }], picking: 1 });
export const closeMulti = () => set(null);
export const pick = (place: number | null) => { if (now) set({ ...now, picking: place }); };
export function choose(c: Channel) {
  if (!now || now.picking === null) return;
  const tiles = [...now.tiles], at = now.picking, old = tiles[at];
  tiles[at] = { accountId: c.accountId, id: c.id, screen: old?.screen ?? free(tiles) };
  set({ tiles, picking: null });
}
export function remove(at: number) {
  if (!now) return;
  const tiles = now.tiles.filter((_, i) => i !== at);
  set(tiles.length ? { ...now, tiles } : null);
}
/** Changes places with the big one, without a break in either. */
export function enlarge(at: number) {
  if (!now) return;
  const tiles = [...now.tiles];
  [tiles[0], tiles[at]] = [tiles[at]!, tiles[0]!];
  set({ ...now, tiles });
}

export type Box = [x: number, y: number, w: number, h: number];
const T = 1 / 3;
/** Every picture keeps the shape of the TV, so they can only be as wide as they are high. */
const LAYOUTS: Box[][] = [
  [[0, 0, 1, 1]],
  [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]],
  [[0, T / 2, 2 * T, 2 * T], [2 * T, T / 2, T, T], [2 * T, T * 1.5, T, T]],
  [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  [[0, 0, 2 * T, 2 * T], [2 * T, 0, T, T], [2 * T, T, T, T], [0, 2 * T, T, T], [T, 2 * T, T, T]],
  [[0, 0, 2 * T, 2 * T], [2 * T, 0, T, T], [2 * T, T, T, T], [0, 2 * T, T, T], [T, 2 * T, T, T], [2 * T, 2 * T, T, T]],
];
export const layout = (count: number) => LAYOUTS[Math.min(MOST, Math.max(1, count)) - 1]!;
export const hasBig = (count: number) => count === 3 || count > 4;

/** The screen next to this one in a direction, or the same one at the edge. */
export function beside(boxes: Box[], from: number, way: 'up' | 'down' | 'left' | 'right'): number {
  const [x, y, w, h] = boxes[from]!, flat = way === 'left' || way === 'right';
  let best = from, least = Infinity;
  boxes.forEach(([a, b, c, d], i) => {
    if (i === from) return;
    const gap = way === 'right' ? a - (x + w) : way === 'left' ? x - (a + c) : way === 'down' ? b - (y + h) : y - (b + d);
    const shared = flat ? Math.min(y + h, b + d) - Math.max(y, b) : Math.min(x + w, a + c) - Math.max(x, a);
    if (gap < -0.01 || shared < 0.01) return;
    const score = gap * 10 + (flat ? b : a);
    if (score < least) { least = score; best = i; }
  });
  return best;
}
