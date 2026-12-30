// Now and then something odd happens: a duel among the stars, or Bigfoot and the guide.
import { duel, DUEL, DUEL_SIZE } from './sky/duel.ts';

const KEY = 'visitors';
const sky = () => import('./sky/index.ts');
export type Visitor = 'duel' | 'bigfoot';
export const visitorsOn = () => localStorage.getItem(KEY) !== 'off';
export const setVisitors = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');

/** Every three to five minutes. */
export const wait = (random = Math.random()) => (180 + random * 120) * 1000;

/** Something the user is doing, or watching full screen, that must not be disturbed. */
const busy = () => document.hidden || document.fullscreenElement !== null || matchMedia('(prefers-reduced-motion: reduce)').matches
  || document.querySelector('.fantasy-popups, .game-picker, .context-menu, dialog[open], .visitor') !== null || (document.activeElement?.matches('input:not([type=checkbox], [type=range]), select, textarea') ?? false);

/** Something with enough on screen to be worth tearing up. */
function prey(selectors: string) {
  const found = [...document.querySelectorAll<HTMLElement>(selectors)].filter((e) => {
    const r = e.getBoundingClientRect();
    return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > 140 && Math.min(r.right, innerWidth) - Math.max(r.left, 0) > 200;
  });
  return found[Math.floor(Math.random() * found.length)] ?? null;
}

/** Plays frames until the end, or until told to stop. */
function run(length: number, draw: (t: number) => boolean | void, end: () => void) {
  let last = performance.now(), t = 0, frame = 0, over = false;
  const stop = () => { if (over) return; over = true; cancelAnimationFrame(frame); end(); };
  const next = (now: number) => {
    t += Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    try { if (t >= length || draw(t) === false) return stop(); } catch (err) { console.warn('A visitor tripped:', err); return stop(); }
    frame = requestAnimationFrame(next);
  };
  frame = requestAnimationFrame(next);
  return stop;
}

let leave: (() => void) | null = null;

export async function invite(who: Visitor, anywhere = false): Promise<boolean> {
  if (leave) return false;
  leave = () => {};
  const gone = () => { leave = null; };
  try {
    if (who === 'duel') {
      const home = document.querySelector('.sky');
      if (!home) return gone(), false;
      const canvas = document.createElement('canvas'), ratio = Math.min(devicePixelRatio, 2);
      canvas.className = 'duel';
      canvas.width = DUEL_SIZE[0] * ratio; canvas.height = DUEL_SIZE[1] * ratio;
      canvas.style.left = `${20 + Math.random() * 60}%`; canvas.style.top = `${28 + Math.random() * 38}%`;
      const pen = canvas.getContext('2d')!, draw = duel(Math.random() < 0.5 ? 0 : 1);
      pen.scale(ratio, ratio);
      home.append(canvas);
      leave = run(DUEL, (t) => draw(pen, t), () => { canvas.remove(); gone(); });
      return true;
    }
    const target = prey('.guide, .channels') ?? (anywhere ? prey('main') : null);
    if (!target) return gone(), false;
    const m = await sky(), act = m.visit(target);
    await act.ready().catch(() => {});
    // Whoever wants to use the app gets it back at once.
    const abort = new AbortController(), shoo = (e: Event) => { if (e.type !== 'resize' || e.target === window) leave?.(); }; // Videos have a resize of their own.
    for (const type of ['pointerdown', 'keydown', 'wheel', 'resize', 'popstate', 'fullscreenchange']) window.addEventListener(type, shoo, { signal: abort.signal, capture: true, passive: true });
    leave = run(m.VISIT, (t) => { if (!target.isConnected) return false; act.draw(t); }, () => { abort.abort(); act.close(); gone(); });
    return true;
  } catch (err) {
    console.warn('No visitor:', err);
    gone();
    return false;
  }
}

/** Waits for a good moment, for as long as the app is open. */
export function expectVisitors() {
  let last: Visitor | null = null;
  const come = async () => {
    if (!visitorsOn()) return void setTimeout(come, wait());
    if (busy()) return void setTimeout(come, 15_000);
    const order: Visitor[] = last === 'duel' || (last === null && Math.random() < 0.5) ? ['bigfoot', 'duel'] : ['duel', 'bigfoot'];
    for (const who of order) if (await invite(who)) { last = who; break; }
    setTimeout(come, wait());
  };
  setTimeout(come, wait());
}
