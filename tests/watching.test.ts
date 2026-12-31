import assert from 'node:assert/strict';
import { it } from 'node:test';
import { clock, resumeAt, watched, type Watchable, type Watched } from '../web/src/watching.ts';

const film = (id: string): Watchable => ({ accountId: 'a', kind: 'movies', id, name: id, image: null });
it('keeps what was not finished, the last one first', () => {
  let l: Watched[] = [];
  l = watched(l, film('1'), 10, 6000);
  assert.equal(l.length, 0); // Only a look.
  l = watched(l, film('1'), 600, 6000);
  l = watched(l, film('2'), 900, 6000);
  assert.deepEqual(l.map((w) => w.id), ['2', '1']);
  assert.equal(watched(l, film('2'), 904, 6000), l); // Not written all the time.
  assert.equal(watched(l, film('2'), 911, 6000)[0]!.position, 911);
  assert.equal(watched(l, film('2'), 200, 6000)[0]!.position, 200); // Skipped back.
  assert.deepEqual(watched(l, film('2'), 5800, 6000).map((w) => w.id), ['1']); // The credits.
  assert.equal(watched(l, film('3'), 60, 0), l);
  assert.equal(resumeAt(l[0]), 895);
});
it('has one entry for a series: the episode seen last', () => {
  const episode = (id: string): Watchable => ({ accountId: 'a', kind: 'series', id: 's', name: 'S', image: null, episode: { id, title: id } });
  let l = watched([], episode('e1'), 600, 2000);
  l = watched(l, episode('e2'), 5, 2000);
  assert.equal(l[0]!.episode!.id, 'e1');
  l = watched(l, episode('e2'), 100, 2000);
  assert.deepEqual(l.map((w) => w.episode!.id), ['e2']);
  assert.deepEqual([clock(63), clock(3790)], ['1:03', '1:03:10']);
});
