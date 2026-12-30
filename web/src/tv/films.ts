// Stands in for web/src/films in the TV app: the same films, played instead of drawn.
import { wentWrong, type Play } from '../../../shared/fantasy.ts';
import { shuffled } from '../films/bag.ts';
import type { Showing } from '../films/index.ts';
import { clip } from './clip.ts';
import list from './media/films.json';

const bags = new Map<Play, () => number>();

export async function show(box: HTMLElement, play: Play, player: { mine: boolean }): Promise<Showing> {
  const films = list[play];
  if (!bags.has(play)) bags.set(play, shuffled(films.length));
  const film = films[bags.get(play)!()]!;
  const { video, close } = await clip(`${film.file}-${player.mine !== wentWrong(play) ? 'gold' : 'red'}`, !film.full);
  box.append(video);
  video.onended = close;
  try { await video.play(); } catch (err) { close(); throw err; }
  return { film, stop: close };
}
