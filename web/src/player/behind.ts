// How far each playing live stream runs behind the newest video its provider has sent.
const streams = new Map<HTMLVideoElement, () => number>();

export const follow = (video: HTMLVideoElement, seconds: () => number) => { streams.set(video, seconds); };
export const unfollow = (video: HTMLVideoElement) => { streams.delete(video); };

/** Seconds behind, of the stream furthest behind when several play. Grows while one is paused or stalls. */
const behind = () => Math.max(0, ...[...streams.values()].map((seconds) => seconds()).filter(Number.isFinite));

// What the stream was behind when the user matched the scores to it, which that delay already includes.
const KEY = 'matched-behind';
export const saveMatched = () => localStorage.setItem(KEY, String(Math.round(behind())));
export const clearMatched = () => localStorage.removeItem(KEY);

/** Seconds to add to the chosen delay for how far behind the stream is now. */
export const extraDelay = () => (streams.size === 0 ? 0 : Math.min(300, behind()) - (Number(localStorage.getItem(KEY)) || 0));
