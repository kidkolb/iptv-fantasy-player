import { useCallback, useEffect, useRef, useState } from 'react';
import type { Playback } from '../../../shared/types.ts';
import { AppError, statusError } from '../../../server/errors.ts';
import { api, ApiError } from '../api.ts';
import type { Failure } from '../player/attach.ts';
import { liveSpeed, SMOOTH_START } from '../player/cushion.ts';
import { decide } from '../player/retry.ts';
import { local } from './downloads.ts';
import { playing } from './playing.ts';
import { onTv, type Place, type PlayerEvent, type PlayRequest, type Track } from './native.ts';

export type State = { phase: 'loading' | 'retrying' | 'buffering' | 'ready' } | { phase: 'error'; message: string };
export const LABEL = { loading: 'Starting…', retrying: 'Having trouble. Trying again…', buffering: 'Buffering…' };
const STALL_TIMEOUT = 25_000;
const STABLE_AFTER = 15_000;
let nextId = 1;

function failure(e: PlayerEvent): Failure {
  if (e.code === 'http') { const { code, message } = statusError(e.status ?? 0); return { code, message }; }
  if (e.code === 'timeout') return { code: 'provider_timeout', message: 'The stream stopped responding.' };
  if (e.code === 'unsupported') return { code: 'unsupported', message: 'This TV cannot play the video format your provider uses here.' };
  if (e.code === 'format') return { code: 'provider_bad_response', message: 'The provider did not return a playable stream for this item.' };
  return { code: 'network', message: 'The connection to the stream was lost.' };
}

const AUDIO = 'audio-language', TEXT = 'subtitle-language';
/** Remembered for the next movie. */
export function chooseTrack(text: boolean, track: Track | null) {
  if (track?.language || text) localStorage.setItem(text ? TEXT : AUDIO, track?.language ?? '');
  window.Tv.choose(text, track?.key ?? -1);
}
const wanted = () => ({ audio: localStorage.getItem(AUDIO) ?? '', text: localStorage.getItem(TEXT) ?? '' });

const WHOLE: Place = { screen: 0, x: 0, y: 0, w: 1, h: 1, loud: true };

/** Plays through the TV's own player and recovers from failures, with the same rules as elsewhere. */
export function usePlayback(path: string, smooth: boolean, place = WHOLE, of = 1, startAt = 0, onProgress?: (position: number, duration: number) => void) {
  const progress = useRef(onProgress);
  progress.current = onProgress;
  const { screen } = place;
  const now = useRef({ place, of });
  now.current = { place, of };
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [info, setInfo] = useState({ live: true, playing: true, position: 0, duration: 0 });
  const [tracks, setTracks] = useState<{ audio: Track[]; text: Track[] }>({ audio: [], text: [] });
  const [run, setRun] = useState(0);
  const resume = useRef({ path, at: startAt * 1000 });
  const retry = useCallback(() => setRun((n) => n + 1), []);

  useEffect(() => {
    if (resume.current.path !== path) resume.current = { path, at: 0 };
    let over = false;
    let asleep = false;
    let id = 0;
    let playback: Playback | null = null;
    let attempt = 1;
    let source = 0;
    let since = 0;
    let speed = 1;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;

    const watch = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => fail({ code: 'provider_timeout', message: 'The stream stopped responding.' }), STALL_TIMEOUT);
    };
    function fail(f: Failure) {
      if (over || asleep) return;
      clearTimeout(watchdog);
      window.Tv.stop(screen);
      id = 0;
      const wasStable = since > 0 && performance.now() - since > STABLE_AFTER;
      if (wasStable) attempt = 1;
      since = 0;
      const next = decide(f, { attempt, source, sourceCount: playback?.sources.length ?? 1, wasStable });
      if (next.action === 'give-up') { playing(screen, null); return setState({ phase: 'error', message: f.message }); }
      attempt++;
      source = next.source;
      setState({ phase: 'retrying' });
      pending = setTimeout(start, next.delayMs);
    }
    async function start() {
      try {
        playing(screen, path); // A download makes way if it has to.
        playback ??= local(path) ?? await api<Playback>(path);
        if (over || asleep) return;
        const s = playback.sources[source]!;
        id = nextId++;
        speed = 1;
        watch();
        window.Tv.play(JSON.stringify({
          ...now.current.place, of: now.current.of, id, url: s.url, type: s.type, live: playback.live, start: playback.live ? 0 : resume.current.at,
          startBuffer: smooth ? SMOOTH_START * 1000 : 2_000, rebuffer: smooth ? 14_000 : 5_000, ...wanted(),
        } satisfies PlayRequest));
      } catch (err) {
        if (!over) fail(err instanceof ApiError || err instanceof AppError ? err : { code: 'internal', message: 'The player could not be started.' });
      }
    }
    const off = onTv((e) => {
      if (e.type === 'sleep') { // Another app is in front: the stream is let go, and must not be asked for again.
        id = 0;
        asleep = true;
        playing(screen, null);
        clearTimeout(watchdog);
        clearTimeout(pending);
        return;
      }
      if (e.type === 'wake') return retry();
      if (e.type === 'tracks' && e.id === id && id) return setTracks({ audio: e.audio, text: e.text });
      if (e.type !== 'player' || e.id !== id || !id) return;
      const live = playback?.live ?? true;
      if (e.state === 'error') return fail(failure(e));
      if (e.state === 'ended') {
        if (live) return fail({ code: 'network', message: 'The channel stopped sending video.' });
        resume.current.at = 0;
        if (e.duration > 0) progress.current?.(e.duration / 1000, e.duration / 1000);
      }
      // On a live channel nothing on screen follows the position, so the page need not be drawn twice a second.
      const next = { live, playing: e.playing, position: live ? 0 : e.position, duration: live ? 0 : e.duration };
      setInfo((i) => (i.live === next.live && i.playing === next.playing && i.position === next.position && i.duration === next.duration ? i : next));
      if (e.state === 'buffering') {
        if (since) setState((s) => (s.phase === 'ready' ? { phase: 'buffering' } : s));
        return;
      }
      clearTimeout(watchdog);
      watchdog = undefined;
      since ||= performance.now();
      if (!live && e.position > 0 && e.state === 'ready') {
        resume.current.at = e.position;
        if (e.duration > 0) progress.current?.(e.position / 1000, e.duration / 1000);
      }
      setState((s) => (s.phase === 'ready' ? s : { phase: 'ready' }));
      // HLS paces itself in the TV's player; a plain stream is slowed a little while its reserve is low.
      if (live && playback!.sources[source]!.type === 'mpegts' && e.playing) {
        const next = liveSpeed(e.ahead / 1000, speed);
        if (next !== speed) window.Tv.speed(screen, speed = next);
      }
    });
    const stalled = setInterval(() => { if (!watchdog && !asleep && buffering.current) watch(); }, 1_000);
    setState({ phase: 'loading' });
    setTracks({ audio: [], text: [] });
    void start();
    return () => {
      over = true;
      off();
      clearInterval(stalled);
      clearTimeout(watchdog);
      clearTimeout(pending);
      playing(screen, null);
      window.Tv.stop(screen);
    };
  }, [path, run, smooth, retry, screen]);

  const buffering = useRef(false);
  buffering.current = state.phase === 'buffering';
  return { state, info, tracks, retry };
}
