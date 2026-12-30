// Stands in for web/src/sky in the TV app: the visitors, played instead of drawn.
import { RIP, tear } from '../sky/tear.ts';
import { clip } from './clip.ts';
import notes from './media/bigfoot.json';

/** The part of the screen in Bigfoot's clip. */
const [LEFT, TOP, WIDTH, HEIGHT] = notes.crop as [number, number, number, number];

export function visit(target: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'visitor'; layer.setAttribute('aria-hidden', 'true'); layer.inert = true;
  document.body.append(layer);
  const sheet = tear(target, layer), before = target.style.opacity;
  target.style.opacity = '0';
  // He was filmed at the channel list. For anything else he stands where its middle is.
  const aside = sheet.left + sheet.w / 2 - notes.middle, move = (p: { x: number; y: number }) => ({ x: p.x + aside, y: p.y });
  let him: Awaited<ReturnType<typeof clip>> | null = null, pieces: Animation[] = [], open = true;
  return {
    async ready() {
      him = await clip('bigfoot', true);
      if (!open) return him.close();
      Object.assign(him.video.style, { left: `${LEFT + aside}px`, top: `${TOP}px`, width: `${WIDTH}px`, height: `${HEIGHT}px` });
      layer.append(him.video);
      pieces = sheet.score(notes.hands.map((h) => h.map(move)), notes.grabbed.map(move), notes.rate);
      await him.video.play();
      for (const p of pieces) p.play();
    },
    draw() {
      const t = him!.video.currentTime;
      sheet.rip(t > RIP);
      // He leads, and the paper follows.
      if (pieces[0] && Math.abs(Number(pieces[0].currentTime) - t * 1000) > 120) for (const p of pieces) p.currentTime = t * 1000;
    },
    close() { if (!open) return; open = false; for (const p of pieces) p.cancel(); him?.close(); target.style.opacity = before; layer.remove(); },
  };
}

export async function spar() {
  const { video, close } = await clip(`duel-${1 + Math.floor(Math.random() * 4)}`, true);
  void video.play().catch(() => {});
  return { stage: video as HTMLElement, draw() {}, close };
}
