// What the films share: who is on the field, how a ball flies, and how to celebrate.
import type { ball } from './props.ts';
import { player, type Build, type Player } from './props.ts';
import { mix, smooth, span } from './ease.ts';
import type { Stage } from './stage.ts';

export type Spot = [x: number, y: number, z: number];
export type Ball = ReturnType<typeof ball>;
type Extra = Omit<Build, 'color'>;

/** Someone on the side that made the play, and someone on the other. */
export const hero = (s: Stage, extra: Extra = {}) => s.add(player({ color: s.main, ...extra }));
export const rival = (s: Stage, extra: Extra = {}) => s.add(player({ color: s.other, ...extra }));

export function place(p: Player, x: number, z: number, face = p.rotation.y, y = 0) { p.position.set(x, y, z); p.rotation.y = face; }
export const hop = (t: number, rate = 7, high = 0.4) => Math.abs(Math.sin(t * rate)) * high;

/** Throws a ball from one spot to another. It only shows while it flies. */
export function toss(b: Ball, t: number, start: number, end: number, from: Spot, to: Spot, high: number, wobble = 0.1): boolean {
  const k = (t - start) / (end - start);
  b.visible = k >= 0 && k < 1;
  if (!b.visible) return false;
  const at = (n: number): Spot => [mix(from[0], to[0], n), mix(from[1], to[1], n) + 4 * high * n * (1 - n), mix(from[2], to[2], n)];
  b.position.set(...at(k));
  b.lookAt(...at(k + 0.03));
  b.rotateX(Math.sin(t * 27) * wobble);
  b.rotateY(Math.cos(t * 27) * wobble);
  b.spin(t * 22);
  return true;
}

/** A celebration from a moment on: turns to the viewer, dances, and changes the dance now and then. */
export function party(p: Player, t: number, since: number, move = 0, face = 0) {
  const n = t - since;
  p.rotation.y = mix(p.rotation.y, face, smooth(span(n, 0, 0.35)));
  p.position.y = 0;
  p.dizzy(t, false);
  p.dance(t, move + Math.floor(n / 1.6));
}

/** A referee who waddles in from the side and puts both arms up. */
export function official(s: Stage, x: number, z: number, from: number, size: Extra['size'] = 'big') {
  const r = s.add(player({ color: '#ffffff', referee: true, size }));
  return (t: number, at: number) => {
    const k = span(t, at - 0.9, at);
    r.position.set(mix(from, x, k), 0, z);
    r.rotation.y = k < 1 ? (from < x ? 1.4 : -1.4) : mix(r.rotation.y, 0, 0.2);
    if (k < 1) { r.run(t * 19, 0.75); return; }
    r.stand();
    const up = span(t, at, at + 0.18), bob = Math.sin(t * 9);
    r.arm(-1, 0.1 + 3.04 * up, 0.05, 0); r.arm(1, 0.1 + 3.04 * up, 0.05, 0);
    r.core.position.y = 1 + Math.abs(bob) * 0.08; r.gape(0.8);
  };
}
