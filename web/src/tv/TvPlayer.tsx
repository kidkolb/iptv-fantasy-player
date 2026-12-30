import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Playback, Programme } from '../../../shared/types.ts';
import { AppError, statusError } from '../../../server/errors.ts';
import { api, ApiError } from '../api.ts';
import { OpacitySlider } from '../components/OpacitySlider.tsx';
import { Scoreboard } from '../components/Scoreboard.tsx';
import { SideLineups } from '../components/SideLineups.tsx';
import { useFantasy, useSaveFantasy, useShownScores } from '../fantasy.ts';
import type { Failure } from '../player/attach.ts';
import { liveSpeed, loadSmooth, saveSmooth, SMOOTH_START } from '../player/cushion.ts';
import { decide } from '../player/retry.ts';
import { focusOn, move, press, remember, takeKeys } from './focus.ts';
import { onTv, type Key, type PlayerEvent } from './native.ts';

type State = { phase: 'loading' | 'retrying' | 'buffering' | 'ready' } | { phase: 'error'; message: string };
const LABEL = { loading: 'Starting…', retrying: 'Having trouble. Trying again…', buffering: 'Buffering…' };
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

/** Plays through the TV's own player and recovers from failures, with the same rules as elsewhere. */
function usePlayback(path: string, smooth: boolean) {
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [info, setInfo] = useState({ live: true, playing: true, position: 0, duration: 0 });
  const [run, setRun] = useState(0);
  const resume = useRef({ path, at: 0 });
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
      window.Tv.stop();
      id = 0;
      const wasStable = since > 0 && performance.now() - since > STABLE_AFTER;
      if (wasStable) attempt = 1;
      since = 0;
      const next = decide(f, { attempt, source, sourceCount: playback?.sources.length ?? 1, wasStable });
      if (next.action === 'give-up') return setState({ phase: 'error', message: f.message });
      attempt++;
      source = next.source;
      setState({ phase: 'retrying' });
      pending = setTimeout(start, next.delayMs);
    }
    async function start() {
      try {
        playback ??= await api<Playback>(path);
        if (over || asleep) return;
        const s = playback.sources[source]!;
        id = nextId++;
        speed = 1;
        watch();
        window.Tv.play(JSON.stringify({
          id, url: s.url, type: s.type, live: playback.live, start: playback.live ? 0 : resume.current.at,
          startBuffer: smooth ? SMOOTH_START * 1000 : 2_000, rebuffer: smooth ? 14_000 : 5_000,
        }));
      } catch (err) {
        if (!over) fail(err instanceof ApiError || err instanceof AppError ? err : { code: 'internal', message: 'The player could not be started.' });
      }
    }
    const off = onTv((e) => {
      if (e.type === 'sleep') { // Another app is in front: the stream is let go, and must not be asked for again.
        id = 0;
        asleep = true;
        clearTimeout(watchdog);
        clearTimeout(pending);
        return;
      }
      if (e.type === 'wake') return retry();
      if (e.type !== 'player' || e.id !== id || !id) return;
      const live = playback?.live ?? true;
      if (e.state === 'error') return fail(failure(e));
      if (e.state === 'ended') {
        if (live) return fail({ code: 'network', message: 'The channel stopped sending video.' });
        resume.current.at = 0;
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
      if (!live && e.position > 0 && e.state === 'ready') resume.current.at = e.position;
      setState((s) => (s.phase === 'ready' ? s : { phase: 'ready' }));
      // HLS paces itself in the TV's player; a plain stream is slowed a little while its reserve is low.
      if (live && playback!.sources[source]!.type === 'mpegts' && e.playing) {
        const next = liveSpeed(e.ahead / 1000, speed);
        if (next !== speed) window.Tv.speed(speed = next);
      }
    });
    const stalled = setInterval(() => { if (!watchdog && !asleep && buffering.current) watch(); }, 1_000);
    setState({ phase: 'loading' });
    void start();
    return () => {
      over = true;
      off();
      clearInterval(stalled);
      clearTimeout(watchdog);
      clearTimeout(pending);
      window.Tv.stop();
    };
  }, [path, run, smooth, retry]);

  const buffering = useRef(false);
  buffering.current = state.phase === 'buffering';
  return { state, info, retry };
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** What is on this channel, shown with the controls. */
function OnNow({ path }: { path: string }) {
  const channel = /^\/accounts\/([^/]+)\/play\/live\/(\d+)/.exec(path);
  const epg = useQuery({
    queryKey: ['epg', channel?.[1], channel?.[2], false],
    queryFn: () => api<Programme[]>(`/accounts/${channel![1]}/items/live/${channel![2]}/epg?full=false`),
    enabled: channel !== null,
  });
  const upcoming = (epg.data ?? []).filter((p) => p.end > Date.now()).slice(0, 2);
  if (!upcoming.length) return null;
  return (
    <div className="tv-now">
      {upcoming.map((p) => <p key={p.id}><span className="muted">{p.start <= Date.now() ? `Until ${hour.format(p.end)}` : hour.format(p.start)}</span> {p.title}</p>)}
    </div>
  );
}

export function Player({ path, title, onClose }: { path: string; title: string; onClose?: () => void }) {
  const [smooth, setSmooth] = useState(loadSmooth);
  const { state, info, retry } = usePlayback(path, smooth);
  const [shown, setShown] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const enter = useRef(false); // Focus the buttons once they are on screen.
  const hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { board = false, lineups = false } = useFantasy().data ?? {};
  const hasScores = useShownScores()?.home != null;
  const saveFantasy = useSaveFantasy();

  const wake = useCallback((ms = 6_000) => {
    setShown(true);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setShown(false), ms);
  }, []);
  // A new channel shows its name for a moment.
  useEffect(() => { wake(4_000); return () => clearTimeout(hide.current); }, [path, wake]);
  useEffect(() => {
    document.documentElement.classList.add('tv-watching');
    return () => document.documentElement.classList.remove('tv-watching');
  }, []);
  useEffect(() => { if (state.phase === 'error') focusOn(box.current?.querySelector('.tv-error button')); }, [state.phase]);

  /** The list is still there underneath, in the order the viewer chose. */
  const zap = (by: 1 | -1) => {
    const rows = [...document.querySelectorAll<HTMLAnchorElement>('.channels a.channel')];
    const next = rows[rows.findIndex((r) => r.hasAttribute('aria-current')) + by];
    if (!next) return;
    remember(next.getAttribute('href')!);
    next.scrollIntoView({ block: 'center' }); // So that the list loads further ahead.
    next.click();
  };
  const seek = (by: number) => {
    window.Tv.seek(Math.max(0, Math.min(info.duration - 1_000, info.position + by)));
    wake();
  };
  const pause = (paused: boolean) => { window.Tv.pause(paused); wake(); };

  const keys = (key: Key): boolean => {
    const failed = state.phase === 'error';
    if (key === 'back') {
      if (shown && !failed) setShown(false); else onClose?.();
    } else if (key === 'playpause') pause(info.playing);
    else if (key === 'play') pause(false);
    else if (key === 'pause') pause(true);
    else if (info.live && key === 'channelup') zap(1);
    else if (info.live && key === 'channeldown') zap(-1);
    else if (!info.live && (key === 'rewind' || key === 'forward')) seek(key === 'rewind' ? -30_000 : 60_000);
    else if (failed) return false;
    else if (!shown) {
      if (info.live && key === 'up') zap(1);
      else if (info.live && key === 'down') zap(-1);
      else if (!info.live && key === 'left') seek(-10_000);
      else if (!info.live && key === 'right') seek(10_000);
      else {
        enter.current = true;
        wake();
      }
    } else {
      wake();
      const inside = box.current?.querySelector('.tv-controls')?.contains(document.activeElement);
      if (!inside) {
        // Only the name is showing: the arrows still change channel or position.
        if (info.live && (key === 'up' || key === 'down')) zap(key === 'up' ? 1 : -1);
        else if (!info.live && (key === 'left' || key === 'right')) seek(key === 'left' ? -10_000 : 10_000);
        else focusOn(box.current?.querySelector('.tv-controls button'));
      } else if (key === 'ok') press();
      else if (document.activeElement instanceof HTMLInputElement) return false; // The slider.
      else move(key);
    }
    return true;
  };
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => takeKeys((k) => latest.current(k)), []);
  useEffect(() => {
    if (!shown && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (shown && enter.current) focusOn(box.current?.querySelector('.tv-controls button'));
    enter.current = false;
  }, [shown]);

  return createPortal(
    <div className="tv-player" ref={box}>
      <SideLineups />
      <Scoreboard />
      {state.phase === 'error' ? (
        <div className="tv-error" role="alert">
          <h2>{title}</h2>
          <p>{state.message}</p>
          <div className="actions">
            <button type="button" onClick={retry}>Try again</button>
            <button type="button" onClick={onClose}>Go back</button>
          </div>
        </div>
      ) : state.phase !== 'ready' && (
        <div className="player-overlay" role="status"><span className="spinner" aria-hidden="true" /><p>{LABEL[state.phase]}</p></div>
      )}
      {state.phase !== 'error' && (
        <div className={`tv-controls ${shown ? '' : 'away'}`}>
          <div className="tv-title"><h2>{title}</h2><OnNow path={path} /></div>
          {!info.live && info.duration > 0 && (
            <div className="tv-progress"><span>{clock(info.position)}</span><progress max={info.duration} value={info.position} aria-label="Position" /><span>{clock(info.duration)}</span></div>
          )}
          <div className="actions">
            <button type="button" onClick={() => pause(info.playing)}>{info.playing ? 'Pause' : 'Play'}</button>
            {!info.live && <button type="button" onClick={() => seek(-10_000)}>Back 10 s</button>}
            {!info.live && <button type="button" onClick={() => seek(30_000)}>Skip 30 s</button>}
            <button type="button" onClick={retry}>Refresh</button>
            <button type="button" aria-pressed={smooth} onClick={() => { saveSmooth(!smooth); setSmooth(!smooth); }}>{smooth ? 'Smoother playback: on' : 'Smoother playback: off'}</button>
            {hasScores && <button type="button" onClick={() => saveFantasy.mutate({ board: !board })}>{board ? 'Hide scores' : 'Show scores'}</button>}
            {hasScores && <button type="button" onClick={() => saveFantasy.mutate({ lineups: !lineups })}>{lineups ? 'Hide lineups' : 'Show lineups'}</button>}
            {hasScores && (board || lineups) && <OpacitySlider label="Opacity" />}
          </div>
          <p className="muted">{info.live ? 'Up and down change channel. Back returns to the list.' : 'Left and right skip 10 seconds. Back returns to the details.'}</p>
        </div>
      )}
    </div>,
    document.body,
  );
}
