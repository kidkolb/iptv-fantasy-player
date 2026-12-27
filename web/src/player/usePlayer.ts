import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Playback } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { attach, type Failure } from './attach.ts';
import { decide } from './retry.ts';

export type PlayerState =
  | { phase: 'loading' | 'retrying' | 'buffering' | 'ready' }
  | { phase: 'error'; message: string };

const START_TIMEOUT = 25_000;
const STALL_TIMEOUT = 20_000;
const STABLE_AFTER = 15_000;

/** Plays the item at `path` and recovers from failures. A new path replaces the current item. */
export function usePlayer(videoRef: RefObject<HTMLVideoElement | null>, path: string) {
  const [state, setState] = useState<PlayerState>({ phase: 'loading' });
  const [run, setRun] = useState(0);
  const resumeAt = useRef({ path, time: 0 });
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

    const watch = (ms: number) => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => fail({ code: 'provider_timeout', message: 'The stream stopped responding.' }), ms);
    };

    function fail(f: Failure) {
      if (signal.aborted) return;
      clearTimeout(watchdog);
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
        const stop = await attach(video, playback.sources[source]!, playback.live ? 0 : resumeAt.current.time, fail);
        if (signal.aborted) return stop();
        detach = stop;
        // Autoplay may be blocked; the native controls then offer Play.
        video.play().catch(() => {});
      } catch (err) {
        if (signal.aborted) return;
        fail(err instanceof ApiError ? err : { code: 'internal', message: 'The player could not be loaded. Check your network and try again.' });
      }
    }

    const on = (type: string, fn: () => void) => video.addEventListener(type, fn, { signal });
    const ready = () => {
      clearTimeout(watchdog);
      setState((s) => (s.phase === 'ready' ? s : { phase: 'ready' }));
    };
    on('canplay', ready);
    on('playing', () => { playingSince ||= performance.now(); ready(); });
    on('waiting', () => {
      if (!video.currentSrc) return;
      setState((s) => (s.phase === 'ready' ? { phase: 'buffering' } : s));
      watch(STALL_TIMEOUT);
    });
    on('timeupdate', () => { if (!playback?.live && video.currentTime > 0) resumeAt.current.time = video.currentTime; });
    on('ended', () => {
      if (playback?.live) fail({ code: 'network', message: 'The channel stopped sending video.' });
      else resumeAt.current.time = 0;
    });

    setState({ phase: 'loading' });
    void start();
    return () => {
      abort.abort();
      clearTimeout(watchdog);
      clearTimeout(pending);
      detach();
    };
  }, [videoRef, path, run]);

  // Pick up by itself when the network returns.
  const failed = state.phase === 'error';
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed, retry]);

  return { state, retry };
}
