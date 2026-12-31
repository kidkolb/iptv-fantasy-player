import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { duel, DUEL } from '../web/src/sky/duel.ts';
import { feed, GROW, hunger, REBIRTH, scenery } from '../web/src/sky/hole.ts';
import { wait } from '../web/src/visitors.ts';

describe('black hole', () => {
  it('goes from a speck to more than the screen in a quarter of an hour, then starts over', () => {
    assert.equal(GROW, 15 * 60);
    assert.ok(scenery(0, 0).size < 0.005 && scenery(0.5, 0).size < 0.1 && scenery(1, 0).size > 1.5);
    let last = 0;
    for (let k = 0; k <= 1; k += 0.01) { const { size } = scenery(k, 0); assert.ok(size > last); last = size; }
    feed(0);
    assert.equal(hunger(13_000).eaten, 0.5); // Half a minute when asked for,
    assert.equal(hunger(33_000).reborn, 0.5);
    assert.ok(hunger(41_000).eaten < 0.01); // and then at its own pace.
    assert.ok(Math.abs(hunger(40_000 + GROW * 500).eaten - 0.5) < 0.001);
    assert.ok(hunger(40_000 + (GROW + REBIRTH) * 3_000 + 1_000).eaten < 0.01); // However long nobody looked.
    const back = scenery(1, 1);
    assert.deepEqual([back.size, back.galaxy, back.planet, back.light, back.flash], [0, 1, 1, 1, 0]);
  });
});

describe('surprise visitors', () => {
  it('come every three to five minutes', () => {
    assert.deepEqual([wait(0), wait(1)], [180_000, 300_000]);
    for (let i = 0; i < 100; i++) assert.ok(wait() >= 180_000 && wait() <= 300_000);
  });

  it('fight the duel to the end, both ways, leaving the pen as it was', () => {
    for (const ending of [0, 1] as const) {
      let depth = 0;
      const state: Record<string, unknown> = { globalAlpha: 1 };
      const pen = new Proxy(state, {
        get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => {
          if (k === 'save') depth++;
          if (k === 'restore') depth--;
          for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), k);
          if (k === 'createRadialGradient') assert.ok((a[2] as number) >= 0 && (a[5] as number) >= 0);
          return { addColorStop() {} };
        },
      }) as unknown as CanvasRenderingContext2D;
      const draw = duel(ending, 0.37);
      for (let t = 0; t <= DUEL; t += 1 / 30) { draw(pen, t); assert.equal(depth, 0); }
    }
  });
});
