// Thinks away from the page, so the board never freezes.
import { choose, Engine } from './engine.ts';
import { skillFor } from './levels.ts';
import { Position, type Move } from './rules.ts';

const engine = new Engine();
onmessage = ({ data }: MessageEvent<{ moves: Move[]; elo: number; id: number }>) => {
  const p = new Position();
  for (const m of data.moves) p.play(m);
  postMessage({ id: data.id, move: choose(engine, p, skillFor(data.elo)) });
};
