import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Playback } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { attach, type Failure } from './attach.ts';
import { cushionFor, liveSpeed, secondsAhead } from './cushion.ts';
import { decide } from './retry.ts';

export type PlayerState =
  | { phase: 'loading' | 'retrying' | 'buffering' | 'ready' }
  | { phase: 'error'; message: string };

export interface PlayerProps {
  path: string; title: string; onClose?: () => void;
  /** Seconds. */
  startAt?: number;
  /** How far a film is, in seconds, every now and then. */
  onProgress?: (position: number, duration: number) => void;
}

const START_TIMEOUT = 25_000;
const STALL_TIMEOUT = 20_000;
const FROZEN_CHECKS = 4; // Half a second apart.
const STABLE_AFTER = 15_000;
const CALM_AFTER = 5 * 60_000;

/** Plays the item at `path` and recovers from failures. A new path replaces the current item. */
export function usePlayer(videoRef: RefObject<HTMLVideoElement | null>, path: string, smooth: boolean, startAt = 0, onProgress?: (position: number, duration: number) => void) {
  const progress = useRef(onProgress);
  progress.current = onProgress;
  const [state, setState] = useState<PlayerState>({ phase: 'loading' });
  const [run, setRun] = useState(0);
  const resumeAt = useRef({ path, time: startAt });
  const retry = useCallback(() => setRun((n) => n + 1), []);

  useEffect(() => {
    const video = videoRef.current!;
    if (resumeAt.current.path !== path) resumeAt.current = { path, time: 0 };
    const abort = new AbortController();
    const { signal } = abort;

    let playback: Playback | null = null;
    let attempt = 1;
    let source = 0;
    let playingSince = 0;
    let detach = () => {};
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;

    // Holding: the picture is frozen on purpose (rate 0, so the controls still say "playing")
    // until enough video is in reserve.
    let hold: ReturnType<typeof setInterval> | undefined;
    let speed = 1; // Restored afterwards, in case the viewer chose another one.
    let stalls = 0;
    let lastStall = 0;
    const release = () => {
      if (!hold) return;
      clearInterval(hold);
      hold = undefined;
      video.playbackRate = speed;
    };
    const holdFor = (cushion: number) => {
      release();
      if (cushion === 0) return;
      const began = performance.now();
      let best = 0;
      speed = video.playbackRate || 1;
      video.playbackRate = 0;
      hold = setInterval(() => {
        const ahead = secondsAhead(video);
        const left = Number.isFinite(video.duration) ? video.duration - video.currentTime - 0.5 : Infinity;
        if (ahead > best + 0.1) {
          best = ahead;
          watch(STALL_TIMEOUT);
        }
        // Some providers never offer that much, so settle for what there is after a while.
        const waited = (performance.now() - began) / 1000 > cushion * 1.5 + 2;
        if (ahead >= Math.min(cushion, left) || (waited && ahead > 1)) {
          release();
          ready();
        }
      }, 200);
    };

    let ownSpeed = 1;
    let lastTime = -1;
    let still = 0;
    const pace = setInterval(() => {
      // The browser does not always report a freeze, so also check that the picture moves.
      const moved = video.currentTime !== lastTime;
      lastTime = video.currentTime;
      if (moved || hold || !playingSince || video.paused || video.ended || video.seeking) {
        if (moved && still >= FROZEN_CHECKS) ready();
        still = 0;
      } else if (++still === FROZEN_CHECKS) {
        setState((s) => (s.phase === 'ready' ? { phase: 'buffering' } : s));
        watch(STALL_TIMEOUT);
      }

      // Leave the speed alone while holding or paused, and when the viewer picked one.
      if (hold || !playback?.live || !playingSince || video.paused || video.playbackRate !== ownSpeed) return;
      ownSpeed = liveSpeed(secondsAhead(video), ownSpeed);
      if (video.playbackRate !== ownSpeed) video.playbackRate = ownSpeed;
    }, 500);

    const watch = (ms: number) => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => fail({ code: 'provider_timeout', message: 'The stream stopped responding.' }), ms);
    };

    function fail(f: Failure) {
      if (signal.aborted) return;
      clearTimeout(watchdog);
      release();
      detach();
      detach = () => {};
      const wasStable = playingSince > 0 && performance.now() - playingSince > STABLE_AFTER;
      if (wasStable) attempt = 1;
      playingSince = 0;
      const next = decide(f, { attempt, source, sourceCount: playback?.sources.length ?? 1, wasStable });
      if (next.action === 'give-up') return setState({ phase: 'error', message: f.message });
      attempt++;
      source = next.source;
      if (next.newLinks) playback = null;
      setState({ phase: 'retrying' });
      pending = setTimeout(start, next.delayMs);
    }

    async function start() {
      try {
        playback ??= await api<Playback>(path, { signal });
        if (signal.aborted) return;
        watch(START_TIMEOUT);
        ownSpeed = 1; // Disconnecting the last source reset the element to normal speed.
        const stop = await attach(video, playback.sources[source]!, playback.live ? 0 : resumeAt.current.time, fail, playback.live);
        if (signal.aborted) return stop();
        detach = stop;
        holdFor(cushionFor(stalls, smooth)); // After attaching, which resets the speed.
        // Autoplay may be blocked; the native controls then offer Play.
        video.play().catch(() => {});
      } catch (err) {
        if (signal.aborted) return;
        fail(err instanceof ApiError ? err : { code: 'internal', message: 'The player could not be loaded. Check your network and try again.' });
      }
    }

    const on = (type: string, fn: () => void) => video.addEventListener(type, fn, { signal });
    const ready = () => {
      if (hold) return;
      clearTimeout(watchdog);
      setState((s) => (s.phase === 'ready' ? s : { phase: 'ready' }));
    };
    on('canplay', ready);
    on('playing', () => { if (!hold) playingSince ||= performance.now(); ready(); });
    on('waiting', () => {
      if (!video.currentSrc) return;
      setState((s) => (s.phase === 'ready' ? { phase: 'buffering' } : s));
      watch(STALL_TIMEOUT);
      // Seeking, and the first frames, also report waiting; only running dry counts as a stall.
      if (hold || video.seeking || !playingSince) return;
      const now = performance.now();
      if (now - lastStall > CALM_AFTER) stalls = 0;
      lastStall = now;
      stalls++;
      holdFor(cushionFor(stalls, smooth));
    });
    on('timeupdate', () => {
      if (!playback || playback.live || video.currentTime <= 0) return;
      resumeAt.current.time = video.currentTime;
      if (Number.isFinite(video.duration)) progress.current?.(video.currentTime, video.duration);
    });
    on('ended', () => {
      if (playback?.live) fail({ code: 'network', message: 'The channel stopped sending video.' });
      else resumeAt.current.time = 0;
    });

    // Changing channel keeps the same video element, so begin at normal speed.
    video.playbackRate = 1;
    setState({ phase: 'loading' });
    void start();
    return () => {
      abort.abort();
      clearInterval(pace);
      clearTimeout(watchdog);
      clearTimeout(pending);
      release();
      detach();
    };
  }, [videoRef, path, run, smooth]);

  // Pick up by itself when the network returns.
  const failed = state.phase === 'error';
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed, retry]);

  return { state, retry };
}
