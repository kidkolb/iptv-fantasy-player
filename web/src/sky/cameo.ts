// How the intruder crosses the page: he runs on the spot in his clip, and the clip moves. Around him it gets dark.
import { playable } from './clip.ts';
import { DREAD } from './dread.ts';
import film from './intruder.webm?url';

export async function cameo() {
  const { video, close } = await playable(film, true);
  const stage = document.createElement('div'), dark = document.createElement('div');
  stage.className = 'intruder'; dark.className = 'dread';
  stage.append(dark, video);
  // From one side to somewhere in the middle, and there he stays until he is gone.
  const middle = 35 + Math.random() * 30, flip = Math.random() < 0.5 ? ' scaleX(-1)' : '', x = flip ? 100 - middle : middle;
  const at = (n: number) => `translateX(-50%) translateX(${flip ? 100 - n : n}vw)${flip}`;
  dark.style.setProperty('--x', `${x}%`);
  let moves: Animation[] = [];
  return {
    stage: stage as HTMLElement,
    async start() {
      const time = { duration: DREAD.length * 1000, fill: 'both' } as const, when = (t: number) => t / DREAD.length;
      const { stop, point, gone, length } = DREAD;
      moves = [
        video.animate([{ offset: 0, transform: at(-24) }, { offset: when(stop - 0.3), transform: at(middle - 5), easing: 'ease-out' }, { offset: when(stop), transform: at(middle) }, { offset: 1, transform: at(middle) }], time),
        dark.animate([{ offset: 0, opacity: 0 }, { offset: when(stop), opacity: 0 }, { offset: when(point), opacity: 0.85 }, { offset: when(gone), opacity: 1 }, { offset: when(gone + 0.3), opacity: 1 }, { offset: when(length), opacity: 0 }], time),
      ];
      for (const m of moves) m.pause();
      await video.play();
      for (const m of moves) m.play();
    },
    draw() { for (const m of moves) if (!video.ended && Math.abs(Number(m.currentTime) - video.currentTime * 1000) > 120) m.currentTime = video.currentTime * 1000; },
    close() { for (const m of moves) m.cancel(); close(); stage.remove(); },
  };
}
