import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { shuffled } from '../web/src/films/bag.ts';
import { FILMS } from '../web/src/films/index.ts';
import { Stage } from '../web/src/films/stage.ts';
import { BATTLE, SCENE } from '../web/src/sky/battle.ts';

// Only the pictures on signs need a page; nothing here draws.
const pen = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => ({ addColorStop() {} })), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } });

const all = [...new Set(Object.values(FILMS).flatMap(([, films]) => films))];

describe('play films', () => {
  it('has one for every play, short enough for the score card', () => {
    for (const [words, films] of Object.values(FILMS)) assert.ok(films.length > 0 && films.every((f) => !!f.full === (words === 'TOUCHDOWN!')), words);
    assert.equal(new Set(all.map((f) => f.name)).size, 26);
    for (const f of all) assert.ok(f.hit > 1 && f.hit + 2 < f.length && f.length < 8, f.name);
  });

  it('plays every film to the end, for either side and direction', () => {
    for (const [text, films] of Object.values(FILMS)) for (const film of films) for (const way of [true, false]) {
      const s = new Stage(film, { mine: way, toRight: way, text, full: !!film.full });
      s.resize(16 / 9);
      while (s.time < film.length) {
        s.step(1 / 30);
        assert.ok(s.camera.position.toArray().every(Number.isFinite), film.name);
      }
      for (const scene of [s.scene, s.hud]) scene.traverse((o) => assert.ok([...o.position.toArray(), ...o.scale.toArray(), o.rotation.x, o.rotation.y, o.rotation.z].every(Number.isFinite), film.name));
    }
  });

  it('fights the whole battle, and has a film of every scene for computers and TVs', () => {
    for (const [i, film] of BATTLE.entries()) {
      const s = new Stage(film, { mine: true, toRight: true, text: '', full: true });
      s.resize(16 / 9);
      while (s.time < SCENE) s.step(1 / 24);
      s.scene.traverse((o) => assert.ok([...o.position.toArray(), ...o.scale.toArray(), o.rotation.x, o.rotation.y, o.rotation.z].every(Number.isFinite), film.name));
      for (const file of ['sky/battle/battle', 'tv/media/battle']) assert.ok(existsSync(new URL(`../web/src/${file}-${i + 1}.webm`, import.meta.url)), 'run dev/tv-media/render.ts');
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

  it('has an up to date clip of every film for the TV', () => {
    const media = new URL('../web/src/tv/media/', import.meta.url), clips: Record<string, { file: string; hit: number; length: number; full: boolean }[]> = JSON.parse(readFileSync(new URL('films.json', media), 'utf8'));
    for (const [play, [, films]] of Object.entries(FILMS)) {
      assert.deepEqual(clips[play]!.map(({ hit, length, full }) => ({ hit, length, full })), films.map((f) => ({ hit: f.hit, length: f.length, full: !!f.full })), 'run dev/tv-media/render.ts');
      for (const { file } of clips[play]!) for (const side of ['gold', 'red']) assert.ok(existsSync(new URL(`${file}-${side}.webm`, media)), `${file}-${side}`);
    }
  });
});
