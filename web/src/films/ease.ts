// Ways to get from one value to another.
export const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** How far `t` is from `a` to `b`, 0 to 1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => k * k * (3 - 2 * k);
export const fast = (k: number) => 1 - (1 - k) ** 3;
export const slow = (k: number) => k * k * k;
/** Overshoots, then settles. */
export const spring = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
export const bounce = (k: number): number => { const n = 7.5625; return k < 1 / 2.75 ? n * k * k : k < 2 / 2.75 ? n * (k -= 1.5 / 2.75) * k + 0.75 : k < 2.5 / 2.75 ? n * (k -= 2.25 / 2.75) * k + 0.9375 : n * (k -= 2.625 / 2.75) * k + 0.984375; };
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Values at a time, eased between keyframes of [time, ...values]. */
export function keys(t: number, frames: number[][], ease = smooth): number[] {
  const i = frames.findIndex((f) => f[0]! > t);
  if (i === 0) return frames[0]!.slice(1);
  if (i < 0) return frames.at(-1)!.slice(1);
  const a = frames[i - 1]!, b = frames[i]!;
  const k = ease(span(t, a[0]!, b[0]!));
  return a.slice(1).map((v, n) => mix(v, b[n + 1]!, k));
}
