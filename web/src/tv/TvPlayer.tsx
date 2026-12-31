import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Programme } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { OverlaySlider } from '../components/OverlaySlider.tsx';
import { Scoreboard } from '../components/Scoreboard.tsx';
import { SideLineups } from '../components/SideLineups.tsx';
import { useFantasy, useSaveFantasy, useShownScores } from '../fantasy.ts';
import type { PlayerProps } from '../player/usePlayer.ts';
import { loadSmooth, saveSmooth } from '../player/cushion.ts';
import { Menu, type Choice } from './Menu.tsx';
import { focusOn, move, press, remember, takeKeys } from './focus.ts';
import { choose, closeMulti, openMulti, useMulti } from './multi.ts';
import type { Key } from './native.ts';
import { chooseTrack, LABEL, usePlayback } from './playback.ts';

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

const LIVE = /^\/accounts\/([^/]+)\/play\/live\/([^/?]+)/;

/** A channel opened while choosing one for multiview goes there instead. */
export function Player(p: PlayerProps) {
  const multi = useMulti(), channel = LIVE.exec(p.path);
  const picked = multi !== null && multi.picking !== null && channel !== null;
  const leave = useRef(p.onClose);
  leave.current = p.onClose;
  useEffect(() => {
    if (picked) { choose({ accountId: channel![1]!, id: channel![2]! }); leave.current?.(); } else if (multi && multi.picking !== null) closeMulti();
  }, []); // Only as it opens.
  return multi && multi.picking === null || picked ? null : <OnScreen {...p} />;
}

function OnScreen({ path, title, onClose, startAt, onProgress }: PlayerProps) {
  const [smooth, setSmooth] = useState(loadSmooth);
  const { state, info, tracks, retry } = usePlayback(path, smooth, undefined, undefined, startAt, onProgress);
  const [menu, setMenu] = useState<'audio' | 'text' | null>(null);
  const [shown, setShown] = useState(true);
  const channel = LIVE.exec(path);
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
  const open = (which: 'audio' | 'text') => { wake(3_600_000); setMenu(which); };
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
            {(tracks.text.length > 0 || !info.live) && state.phase === 'ready' && (
              <button type="button" disabled={!tracks.text.length} onClick={() => open('text')}>Subtitles: {tracks.text.find((t) => t.on)?.name ?? (tracks.text.length ? 'off' : 'none')}</button>
            )}
            {tracks.audio.length > 1 && <button type="button" onClick={() => open('audio')}>Language: {tracks.audio.find((t) => t.on)?.name ?? 'default'}</button>}
            {channel && <button type="button" onClick={() => { onClose?.(); openMulti({ accountId: channel[1]!, id: channel[2]! }); }}>Multiview</button>}
            <button type="button" aria-pressed={smooth} onClick={() => { saveSmooth(!smooth); setSmooth(!smooth); }}>{smooth ? 'Smoother playback: on' : 'Smoother playback: off'}</button>
            {hasScores && <button type="button" onClick={() => saveFantasy.mutate({ board: !board })}>{board ? 'Hide scores' : 'Show scores'}</button>}
            {hasScores && <button type="button" onClick={() => saveFantasy.mutate({ lineups: !lineups })}>{lineups ? 'Hide lineups' : 'Show lineups'}</button>}
            {hasScores && (board || lineups) && <div className="overlay-sliders"><OverlaySlider of="opacity" label="Opacity" /><OverlaySlider of="size" label="Size" /></div>}
          </div>
          <p className="muted">{info.live ? 'Up and down change channel. Back returns to the list.' : 'Left and right skip 10 seconds. Back returns to the details.'}</p>
        </div>
      )}
      {menu && (
        <Menu label={menu === 'text' ? 'Subtitles' : 'Language'} onClose={() => { setMenu(null); wake(); }} choices={[
          ...(menu === 'text' ? [['Off', () => chooseTrack(true, null), !tracks.text.some((t) => t.on)] satisfies Choice] : []),
          ...tracks[menu].map((t): Choice => [t.name, () => chooseTrack(menu === 'text', t), t.on]),
        ]} />
      )}
    </div>,
    document.body,
  );
}
