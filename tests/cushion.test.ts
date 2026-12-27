import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cushionFor, liveSpeed, secondsAhead } from '../web/src/player/cushion.ts';

it('starts at once by default and asks for more reserve after each stall', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map((n) => cushionFor(n, false)), [0, 4, 8, 14, 14]);
  assert.deepEqual([0, 1, 3].map((n) => cushionFor(n, true)), [10, 10, 14]);
});

it('slows slightly while the reserve is low, and recovers without flickering', () => {
  assert.equal(liveSpeed(12, 1), 1);
  assert.equal(liveSpeed(7, 1), 1);
  assert.equal(liveSpeed(5, 1), 0.95);
  assert.equal(liveSpeed(2, 0.95), 0.9);
  assert.equal(liveSpeed(7, 0.95), 0.95);
  assert.equal(liveSpeed(9, 0.95), 1);
});

it('measures only the video that follows the current position', () => {
  const at = (currentTime: number, ...r: [number, number][]) => secondsAhead({
    currentTime, buffered: { length: r.length, start: (i) => r[i]![0], end: (i) => r[i]![1] },
  });
  assert.equal(at(5, [0, 4], [5, 12], [20, 30]), 7);
  assert.equal(at(15, [0, 12], [20, 30]), 0);
  assert.equal(at(0), 0);
});
