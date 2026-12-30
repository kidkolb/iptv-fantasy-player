import { duel, DUEL_SIZE } from './duel.ts';

/** The duel, drawn as it happens. */
export async function spar() {
  const stage = document.createElement('canvas'), ratio = Math.min(devicePixelRatio, 2);
  stage.width = DUEL_SIZE[0] * ratio; stage.height = DUEL_SIZE[1] * ratio;
  const pen = stage.getContext('2d')!, draw = duel(Math.random() < 0.5 ? 0 : 1);
  pen.scale(ratio, ratio);
  return { stage: stage as HTMLElement, draw: (t: number) => draw(pen, t), close() {} };
}
