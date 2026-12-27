/** How a stream recovers from running dry: wait for a reserve of video, not just the next frame. */
const AFTER_STALL = [4, 8, 14]; // Seconds. Each further stall asks for more.
export const SMOOTH_START = 10;

export function cushionFor(stalls: number, smooth: boolean): number {
  if (stalls === 0) return smooth ? SMOOTH_START : 0;
  const s = AFTER_STALL[Math.min(stalls, AFTER_STALL.length) - 1]!;
  return smooth ? Math.max(s, SMOOTH_START) : s;
}

/**
 * Live speed for the current reserve. Playing slightly slowly while it is low lets video arrive
 * faster than it is used, which often avoids a stall. Pitch is kept, so it is hard to notice.
 * Speed returns to normal only at a higher level than it dropped, so it does not flicker.
 */
export function liveSpeed(ahead: number, current: number): number {
  if (ahead < 3) return 0.9;
  if (ahead < 6) return 0.95;
  return ahead < 9 && current < 1 ? 0.95 : 1;
}

/** Seconds of video loaded beyond the current position. */
export function secondsAhead(video: Pick<HTMLVideoElement, 'buffered' | 'currentTime'>): number {
  const { buffered, currentTime } = video;
  for (let i = 0; i < buffered.length; i++) {
    // The small tolerance covers streams that start slightly after the position.
    if (buffered.start(i) <= currentTime + 0.5 && buffered.end(i) > currentTime) return buffered.end(i) - currentTime;
  }
  return 0;
}

const KEY = 'smooth-playback';
export const loadSmooth = () => localStorage.getItem(KEY) === 'true';
export const saveSmooth = (on: boolean) => localStorage.setItem(KEY, String(on));
