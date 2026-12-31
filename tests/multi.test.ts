import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { beside, hasBig, layout, MOST } from '../web/src/tv/multi.ts';

describe('multiview on a TV', () => {
  it('keeps every screen on the TV and off the others, from one to six', () => {
    for (let n = 1; n <= MOST; n++) {
      const boxes = layout(n);
      assert.equal(boxes.length, n);
      for (const [i, [x, y, w, h]] of boxes.entries()) {
        assert.ok(x >= 0 && y >= 0 && x + w <= 1.0001 && y + h <= 1.0001);
        for (const [a, b, c, d] of boxes.slice(i + 1)) assert.ok(x + w <= a + 0.0001 || a + c <= x + 0.0001 || y + h <= b + 0.0001 || b + d <= y + 0.0001, `${n} overlap`);
      }
      assert.equal(hasBig(n), n > 1 && boxes[0]![2] > boxes[1]![2]);
    }
    assert.deepEqual(layout(2).map((b) => b[1]), [0, 0.5]); // Top and bottom.
  });

  it('reaches every screen with the arrows, and stays put at the edge', () => {
    for (let n = 2; n <= MOST; n++) {
      const boxes = layout(n), seen = new Set([0]), todo = [0];
      while (todo.length) { const at = todo.pop()!; for (const way of ['up', 'down', 'left', 'right'] as const) { const to = beside(boxes, at, way); if (!seen.has(to)) { seen.add(to); todo.push(to); } } }
      assert.equal(seen.size, n);
      assert.equal(beside(boxes, 0, 'up'), 0);
      assert.equal(beside(boxes, 0, 'left'), 0);
    }
  });
});
