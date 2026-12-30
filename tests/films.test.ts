import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shuffled } from '../web/src/films/bag.ts';
import { BIG_PLAYS } from '../web/src/films/bigplays.ts';
import { Stage } from '../web/src/films/stage.ts';
import { TOUCHDOWNS } from '../web/src/films/touchdowns.ts';

// Only the pictures on signs need a page; nothing here draws.
const pen = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => ({ addColorStop() {} })), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } });

describe('big play films', () => {
  it('has ten for touchdowns and ten for big plays, short enough for the score card', () => {
    assert.deepEqual([TOUCHDOWNS.length, BIG_PLAYS.length], [10, 10]);
    const all = [...TOUCHDOWNS, ...BIG_PLAYS];
    assert.equal(new Set(all.map((f) => f.name)).size, 20);
    for (const f of all) assert.ok(f.hit > 1 && f.hit + 2 < f.length && f.length < 8, f.name);
  });

  it('plays every film to the end, for either side and direction', () => {
    for (const [films, text] of [[TOUCHDOWNS, 'TOUCHDOWN!'], [BIG_PLAYS, 'BIG PLAY!']] as const) for (const film of films) for (const way of [true, false]) {
      const s = new Stage(film, { mine: way, toRight: way, text, full: true });
      s.resize(16 / 9);
      while (s.time < film.length) {
        s.step(1 / 30);
        assert.ok(s.camera.position.toArray().every(Number.isFinite), film.name);
      }
      for (const scene of [s.scene, s.hud]) scene.traverse((o) => assert.ok([...o.position.toArray(), ...o.scale.toArray(), o.rotation.x, o.rotation.y, o.rotation.z].every(Number.isFinite), film.name));
    }
  });

  it('shows all ten before any comes again, and never one twice in a row', () => {
    const next = shuffled(10);
    let last = -1;
    for (let round = 0; round < 50; round++) {
      const seen = Array.from({ length: 10 }, next);
      assert.equal(new Set(seen).size, 10);
      assert.notEqual(seen[0], last);
      last = seen[9]!;
    }
  });
});
