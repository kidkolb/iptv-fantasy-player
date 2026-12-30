import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { duel, DUEL } from '../web/src/sky/duel.ts';
import { wait } from '../web/src/visitors.ts';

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
