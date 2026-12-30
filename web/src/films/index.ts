import { wentWrong, type Play } from '../../../shared/fantasy.ts';
import { shuffled } from './bag.ts';
import { BIG_CATCH, BIG_RUN, BLOCKED, FIELD_GOAL, FUMBLE, INTERCEPTION, MISSED, SACK } from './plays.ts';
import { open, type Film } from './stage.ts';
import { CATCH_TD, PASS_TD, RETURN_TD, RUN_TD } from './touchdowns.ts';

/** The words for each play, and the films that go with it. */
export const FILMS: Record<Play, [words: string, films: Film[]]> = {
  passTd: ['TOUCHDOWN!', PASS_TD], recTd: ['TOUCHDOWN!', CATCH_TD], rushTd: ['TOUCHDOWN!', RUN_TD], returnTd: ['TOUCHDOWN!', RETURN_TD],
  int: ['INTERCEPTION!', INTERCEPTION], passInt: ['PICKED OFF!', INTERCEPTION], fumble: ['FUMBLE!', FUMBLE], fumLost: ['FUMBLE!', FUMBLE],
  sack: ['SACK!', SACK], safety: ['SAFETY!', SACK], fieldGoal: ["IT'S GOOD!", FIELD_GOAL], miss: ['NO GOOD!', MISSED], block: ['BLOCKED!', BLOCKED],
  bigCatch: ['BIG CATCH!', BIG_CATCH], bigPass: ['BIG PASS!', BIG_CATCH], bigRun: ['BIG RUN!', BIG_RUN],
};
const bags = new Map<Film[], () => number>();

export interface Showing { film: Pick<Film, 'hit' | 'length' | 'full'>; stop: () => void }

/** Gets a film for the play ready inside an element and starts it. Fails without a graphics card that can draw it. */
export async function show(box: HTMLElement, play: Play, player: { mine: boolean; toRight: boolean }): Promise<Showing> {
  const [text, films] = FILMS[play];
  if (!bags.has(films)) bags.set(films, shuffled(films.length));
  const film = films[bags.get(films)!()]!;
  // The hero is whoever came out ahead, which is not the one who lost the ball.
  const mine = player.mine !== wentWrong(play);
  await document.fonts.load('900 40px "Archivo Variable"').catch(() => {}); // For the numbers.
  const canvas = document.createElement('canvas');
  box.append(canvas);
  let screen: ReturnType<typeof open>;
  try { screen = open(canvas, film, { mine, toRight: player.toRight, text, full: !!film.full }); } catch (err) { canvas.remove(); throw err; }
  try { await screen.ready(); } catch (err) { screen.close(); canvas.remove(); throw err; }
  screen.draw();

  const sizes = new ResizeObserver(() => screen.resize());
  sizes.observe(canvas);
  let last = performance.now(), slow = 0, stopped = false;
  let frame = requestAnimationFrame(function draw(now) {
    let dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    // Slower machines get fewer pixels rather than fewer pictures.
    slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 8) { slow = -20; screen.coarser(); }
    for (; dt > 0; dt -= 1 / 30) screen.stage.step(Math.min(dt, 1 / 30));
    screen.draw();
    if (screen.stage.time < film.length) frame = requestAnimationFrame(draw); else stop();
  });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    screen.close();
    canvas.remove();
  };
  return { film, stop };
}
