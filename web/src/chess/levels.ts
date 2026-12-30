import type { Skill } from './engine.ts';

const steps = (first: number, last: number, by: number) => Array.from({ length: (last - first) / by + 1 }, (_, i) => first + i * by);
export const LEVELS = [...steps(100, 1000, 50), ...steps(1250, 2000, 250)];

/** From `from` at the first level to `to` at the last. */
const between = (elo: number, [first, last]: [number, number], [from, to]: [number, number]) => from + ((to - from) * (elo - first)) / (last - first);

/**
 * How each level plays. 1250 and up were matched against Stockfish set to a known rating. Below its lowest
 * setting, levels are spaced by playing them against each other, so those numbers are a rough guide.
 */
export function skillFor(elo: number): Skill {
  if (elo <= 500) return { depth: 1, error: 150, slip: between(elo, [100, 500], [0.42, 0]) };
  if (elo <= 1000) return { depth: 2, error: between(elo, [550, 1000], [220, 88]) };
  return { 1250: { depth: 2, error: 55 }, 1500: { nodes: 350 }, 1750: { nodes: 2_000 }, 2000: { nodes: 6_000 } }[elo]!;
}
