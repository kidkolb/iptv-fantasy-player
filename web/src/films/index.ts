import { shuffled } from './bag.ts';
import { BIG_PLAYS } from './bigplays.ts';
import { open, type Film } from './stage.ts';
import { TOUCHDOWNS } from './touchdowns.ts';

const films = { touchdown: TOUCHDOWNS, big: BIG_PLAYS };
const next = { touchdown: shuffled(TOUCHDOWNS.length), big: shuffled(BIG_PLAYS.length) };

export interface Showing { film: Film; stop: () => void }

/** Gets the next film ready on a canvas and starts it. Fails without a graphics card that can draw it. */
export async function play(canvas: HTMLCanvasElement, scene: keyof typeof films, look: { mine: boolean; toRight: boolean }): Promise<Showing> {
  const touchdown = scene === 'touchdown';
  const film = films[scene][next[scene]()]!;
  await document.fonts.load('900 40px "Archivo Variable"').catch(() => {}); // For the signs.
  const show = open(canvas, film, { ...look, text: touchdown ? 'TOUCHDOWN!' : 'BIG PLAY!', full: touchdown });
  try { await show.ready(); } catch (err) { show.close(); throw err; }
  show.draw();

  const sizes = new ResizeObserver(() => show.resize());
  sizes.observe(canvas);
  let last = performance.now(), slow = 0, stopped = false;
  let frame = requestAnimationFrame(function draw(now) {
    let dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    // Slower machines get fewer pixels rather than fewer pictures.
    slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 8) { slow = -20; show.coarser(); }
    for (; dt > 0; dt -= 1 / 30) show.stage.step(Math.min(dt, 1 / 30));
    show.draw();
    if (show.stage.time < film.length) frame = requestAnimationFrame(draw); else stop();
  });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    show.close();
  };
  return { film, stop };
}
