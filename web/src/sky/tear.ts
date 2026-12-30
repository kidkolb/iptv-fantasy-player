// The panel that Bigfoot tears up: cut into pieces, thrown about, and taped back together.
import { fast, mix, rand, slow, smooth, span, spring } from '../films/ease.ts';

const { PI, sin, cos, max, min } = Math;
export const VISIT = 15;
/** When he grabs it, tears it, throws it, eats some, is caught, and has tidied up. */
export const GRAB = 3, RIP = 3.7, THROW = 4.9, EAT = 7.2, CAUGHT = 9, FIX = 9.9, DONE = 12.3;
export const fixAt = (i: number) => FIX + 0.12 + i * 0.21;
export const hopping = (t: number) => t > THROW + 0.35 && t < EAT - 0.3;
export const walk = (t: number) => { const walking = t < 1.95; return { walking, leaving: t > DONE + 0.85, stride: walking ? t * 7.2 : t * 19 }; };
/** How far he has pulled it apart, 0 to 1. */
export const pulled = (t: number) => fast(span(t, RIP, RIP + 0.35));

const EATEN = 2, SPARE = 16; // Room around a piece for its ragged edge.
export interface Point { x: number; y: number }
type Pose = [x: number, y: number, turn: number, size: number];

/** Cuts a panel up. The real one stays in its place, unseen, and still works. */
export function tear(target: HTMLElement, layer: HTMLElement) {
  const vw = innerWidth, vh = innerHeight;
  const seen = target.getBoundingClientRect(), [top, left, right, bottom] = [max(0, seen.top), max(0, seen.left), min(vw, seen.right), min(vh, seen.bottom)];
  const w = right - left, h = bottom - top, rows = max(2, min(4, Math.round(h / 110)));
  /** Only what shows between two heights. The rest just keeps its place, because lists can be long. */
  const copy = (from: HTMLElement, low: number, high: number): HTMLElement => {
    const r = from.getBoundingClientRect(), c = from.cloneNode(false) as HTMLElement;
    c.removeAttribute('id');
    if (from !== target && (r.bottom < low || r.top > high) && getComputedStyle(from).display !== 'inline') {
      if (r.height) Object.assign(c.style, { width: `${r.width}px`, height: `${r.height}px`, minHeight: '0', boxSizing: 'border-box' });
      c.style.visibility = 'hidden';
      c.append(' '); // Some things are styled to vanish when empty.
      return c;
    }
    for (const n of from.childNodes) c.append(n instanceof HTMLElement ? copy(n, low, high) : n.cloneNode(true));
    return c;
  };
  const edge = (n: number) => (x: number) => sin(x * 0.13 + n * 9) * 5 + sin(x * 0.41 + n * 5) * 4 + sin(x * 1.07 + n) * 2.5;

  const pieces = Array.from({ length: rows * 2 }, (_, i) => {
    const col = i % 2, row = Math.floor(i / 2), all = document.createElement('div'), paper = document.createElement('div'), front = document.createElement('div');
    const mid = w / 2, y0 = h * row / rows, y1 = h * (row + 1) / rows, x0 = col ? mid : 0, x1 = col ? w : mid;
    // Each piece is only as large as it has to be: every one of them is a picture for the graphics chip to hold.
    const bx = max(0, x0 - SPARE), by = max(0, y0 - SPARE), bw = min(w, x1 + SPARE) - bx, bh = min(h, y1 + SPARE) - by;
    const home = { x: left + (x0 + x1) / 2, y: top + (y0 + y1) / 2 };
    /** The outline of a piece: wavy where torn, straight at the panel's own edges. */
    const outline = (inset: number) => {
      const p: string[] = [], N = 26, put = (x: number, y: number) => p.push(`${(x - bx).toFixed(1)}px ${(y - by).toFixed(1)}px`);
      const across = (y: number, n: number, torn: boolean) => (x: number) => y + (torn ? edge(n)(x) : 0), down = (y: number) => edge(3)(y) * 1.6;
      const topAt = across(y0, row + 10 * col, row > 0), lowAt = across(y1, row + 1 + 10 * col, row < rows - 1);
      const wall = (x: number, y: number) => (x === mid ? mid + down(y) + (col ? inset : -inset) : x);
      for (let k = 0; k <= N; k++) { const x = mix(x0, x1, k / N); put(k % N ? x : wall(x, y0), topAt(x) + (row ? inset : 0)); }
      for (let k = 1; k <= N / 2; k++) { const y = mix(y0, y1, k / (N / 2)); put(wall(x1, y), y); }
      for (let k = N; k >= 0; k--) { const x = mix(x0, x1, k / N); put(k % N ? x : wall(x, y1), lowAt(x) - (row < rows - 1 ? inset : 0)); }
      for (let k = N / 2 - 1; k > 0; k--) { const y = mix(y0, y1, k / (N / 2)); put(wall(x0, y), y); }
      return `polygon(${p.join(',')})`;
    };
    all.className = 'shred'; paper.className = 'paper'; front.className = 'front';
    Object.assign(all.style, { left: `${left + bx}px`, top: `${top + by}px`, width: `${bw}px`, height: `${bh}px`, transformOrigin: `${home.x - left - bx}px ${home.y - top - by}px` });
    paper.style.clipPath = outline(0);
    const whole = copy(target, top + by, top + by + bh);
    Object.assign(whole.style, { position: 'absolute', left: `${seen.left - left - bx}px`, top: `${seen.top - top - by}px`, width: `${seen.width}px`, height: `${seen.height}px`, margin: '0', boxSizing: 'border-box' });
    front.append(whole);
    all.append(paper, front); layer.append(all);
    whole.scrollTop = target.scrollTop;
    return {
      all, col, row, home, start: null as Pose | null,
      torn(on: boolean) { paper.style.visibility = on ? '' : 'hidden'; front.style.clipPath = outline(on ? 3 : -1); },
      put: ([x, y, turn, size]: Pose) => `translate(${(x - home.x).toFixed(1)}px, ${(y - home.y).toFixed(1)}px) rotate(${turn.toFixed(4)}rad) scale(${size.toFixed(3)})`,
    };
  });
  const lands = pieces.map((p, i) => ({ x: max(60, min(vw - 60, p.home.x + (p.col ? 1 : -1) * rand(60, 330))), y: vh - rand(24, 70), turn: rand(-2.4, 2.4), up: rand(0.25, 0.55) * vh, late: i * 0.03, dx: rand(-7, 7), dy: rand(-5, 5), tilt: rand(-0.055, 0.055) }));
  const tapes = Array.from({ length: rows * 2 - 1 }, (_, i) => {
    const el = document.createElement('div'), row = i < rows ? (i + 0.5) / rows : (i - rows + 1) / rows, turn = rand(-0.35, 0.35) + (i < rows ? 0 : PI / 2);
    el.className = 'tape'; if (i === 1) el.textContent = 'good as new';
    Object.assign(el.style, { left: `${left + w * (i < rows ? 0.5 : i % 2 ? 0.24 : 0.76)}px`, top: `${top + h * row}px` });
    layer.append(el);
    return { el, at: fixAt(i) + 0.3, put: (k: number) => `translate(-50%, -50%) rotate(${turn}rad) scale(${k})` };
  });

  /** Where every piece is, given his hands and where they took hold, in pixels. Must be asked in order of time. */
  const poses = (t: number, held: Point[], grabbed: Point[]): Pose[] => {
    const { walking, stride } = walk(t), apart = pulled(t);
    const thud = walking ? max(0, cos(stride * 2)) ** 8 * 3 * span(t, 0.4, 1.9) : t > RIP - 0.55 && t < RIP ? sin(t * 90) * 3 : 0;
    return pieces.map((p, i) => {
      if (t < RIP) return [p.home.x, p.home.y + thud, 0, 1];
      const s = p.col, way = s ? 1 : -1, hand = held[s]!, g = grabbed[s]!, swing = way * apart * 0.3 + way * smooth(span(t, THROW - 0.45, THROW)) * 0.5 + sin(t * 9 + p.row) * 0.03;
      const dx = p.home.x - g.x, dy = p.home.y - g.y, swung: Pose = [hand.x + dx * cos(swing) - dy * sin(swing), hand.y + dx * sin(swing) + dy * cos(swing), swing, 1];
      if (t < THROW) return swung;
      const l = lands[i]!, back = smooth(span(t, fixAt(i), fixAt(i) + 0.24)), k = span(t, THROW + l.late, THROW + l.late + 1.15), from = p.start ??= swung;
      let px = mix(from[0], l.x, k), py = mix(from[1], l.y, k < 0.7 ? slow(k / 0.7) : 1) - sin(min(1, k / 0.7) * PI) * l.up + (k > 0.7 ? -sin((k - 0.7) / 0.3 * PI) * 26 : 0), turn = mix(from[2], l.turn, fast(k)), size = mix(1, 0.62, k);
      if (hopping(t) && k === 1) py -= max(0, cos((t - THROW - 0.35) * 10.8)) * 9;
      if (i === EATEN && t > EAT + 0.2) {
        const h1 = held[1]!, near = span(t, EAT + 0.2, EAT + 0.3), bite = span(t, EAT + 0.65, EAT + 0.95);
        px = mix(px, h1.x, near); py = mix(py, h1.y, near); turn = t * 0.8; size = 0.62 * (1 - bite) * mix(1, 0.7, span(t, EAT + 0.2, EAT + 0.6));
      }
      return [mix(px, p.home.x + l.dx, back), mix(py, p.home.y + l.dy, back) - sin(back * PI) * 60, mix(turn, l.tilt, back), mix(size, 1, back)];
    });
  };
  const stuck = (t: number) => tapes.map((a) => a.put(spring(span(t, a.at, a.at + 0.18))));

  let torn: boolean | null = null;
  const rip = (now: boolean) => { if (now !== torn) { torn = now; for (const p of pieces) p.torn(now); } };
  rip(false);
  return {
    pieces, left, top, w, h, rip,
    set(t: number, held: Point[], grabbed: Point[]) {
      rip(t > RIP);
      poses(t, held, grabbed).forEach((p, i) => { pieces[i]!.all.style.transform = pieces[i]!.put(p); });
      stuck(t).forEach((p, i) => { tapes[i]!.el.style.transform = p; });
    },
    /** The whole visit worked out beforehand, so that it plays without any script running. */
    score(hands: Point[][], grabbed: Point[], rate: number): Animation[] {
      const parts = [...pieces.map((p) => p.all), ...tapes.map((a) => a.el)], tracks: Keyframe[][] = parts.map(() => []), last = hands.length - 1;
      hands.forEach((held, f) => {
        [...poses(f / rate, held, grabbed).map((p, i) => pieces[i]!.put(p)), ...stuck(f / rate)].forEach((transform, i) => {
          const track = tracks[i]!, before = track.at(-1);
          if (before?.transform === transform && f !== last) return;
          // It held still until the frame before this one.
          if (before && (before.offset as number) * last < f - 1.5) track.push({ transform: before.transform, offset: (f - 1) / last });
          track.push({ transform, offset: f / last });
        });
      });
      return parts.map((e, i) => { const a = e.animate(tracks[i]!, { duration: last / rate * 1000, fill: 'both' }); a.pause(); return a; });
    },
  };
}
