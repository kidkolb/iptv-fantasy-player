import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { OverlaySlider } from '../components/OverlaySlider.tsx';
import { Scoreboard } from '../components/Scoreboard.tsx';
import { SideLineups } from '../components/SideLineups.tsx';
import { SyncScores } from '../components/SyncScores.tsx';
import { useFantasy, useSaveFantasy, useShownScores } from '../fantasy.ts';
import { useDesktop } from '../games.ts';
import { loadSmooth, saveSmooth } from './cushion.ts';
import { useLanguages } from './languages.ts';
import { usePlayer, type PlayerProps } from './usePlayer.ts';

const LABEL = { loading: 'Starting…', retrying: 'Having trouble. Trying again…', buffering: 'Buffering…' };

// Full screen has to cover the whole player, not just the video, or nothing could be shown on top of it.
// iPhones only allow it on the video itself, so they keep the built-in button.
const OWN_FULLSCREEN = document.fullscreenEnabled && 'controlsList' in HTMLVideoElement.prototype;

function useFullscreen() {
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(false);
  const sleep = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      clearTimeout(sleep.current);
    };
  }, []);
  const wake = () => {
    setAwake(true);
    clearTimeout(sleep.current);
    sleep.current = setTimeout(() => setAwake(false), 3_000);
  };
  const toggle = () => {
    void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {});
  };
  return { box, full, awake, wake, toggle };
}

export function Player({ path, title, startAt, onProgress }: PlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [smooth, setSmooth] = useState(loadSmooth);
  const { box, full, awake, wake, toggle } = useFullscreen();
  const { board = false, lineups = false } = useFantasy().data ?? {};
  const scores = useShownScores();
  const hasScores = scores?.home != null;
  const [params] = useSearchParams();
  const [syncing, setSyncing] = useState(false);
  const canSync = useDesktop() && hasScores && path.includes('/play/live/') && scores.games.some((g) => g.state === 'in');
  const saveFantasy = useSaveFantasy();
  const { state, retry } = usePlayer(video, path, smooth, startAt, onProgress);
  const languages = useLanguages(video);
  return (
    <>
    <div className={`player ${awake || state.phase === 'buffering' || state.phase === 'retrying' ? 'awake' : ''}`} ref={box} onPointerMove={wake} onPointerDown={wake}>
      <video ref={video} controls controlsList={OWN_FULLSCREEN ? 'nofullscreen' : undefined} playsInline aria-label={title}
        onDoubleClick={OWN_FULLSCREEN ? toggle : undefined} />
      <SideLineups />
      <Scoreboard />
      {syncing && <SyncScores gameId={params.get('game')} close={() => setSyncing(false)} />}
      <div className="player-buttons">
        {state.phase !== 'error' && <button type="button" title="Reconnect if the video freezes" onClick={retry}>Refresh</button>}
        {languages.list.length > 1 && (
          <select aria-label="Language" value={languages.list.findIndex((l) => l.on)} onChange={(e) => languages.choose(Number(e.target.value))}>
            {languages.list.map((l, i) => <option key={i} value={i}>{l.name}</option>)}
          </select>
        )}
        {hasScores && (board || lineups) && <div className="overlay-sliders"><OverlaySlider of="opacity" label="Opacity" /><OverlaySlider of="size" label="Size" /></div>}
        {hasScores && (
          <button type="button" aria-pressed={board} onClick={() => saveFantasy.mutate({ board: !board })}>{board ? 'Hide scores' : 'Show scores'}</button>
        )}
        {hasScores && (
          <button type="button" className="lineups-button" aria-pressed={lineups} onClick={() => saveFantasy.mutate({ lineups: !lineups })}>{lineups ? 'Hide lineups' : 'Show lineups'}</button>
        )}
        {canSync && !syncing && <button type="button" title="Hold scores and alerts back until this stream catches up" onClick={() => setSyncing(true)}>Match scores to video</button>}
        {OWN_FULLSCREEN && <button type="button" onClick={toggle}>{full ? 'Exit full screen' : 'Full screen'}</button>}
      </div>
      {state.phase === 'error' ? (
        <div className="player-overlay solid" role="alert">
          <p>{state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      ) : (
        <div className="player-overlay" role="status">
          {state.phase !== 'ready' && <><span className="spinner" aria-hidden="true" /><p>{LABEL[state.phase]}</p></>}
        </div>
      )}
    </div>
    <label className="check smooth">
      <input type="checkbox" checked={smooth} onChange={(e) => { setSmooth(e.target.checked); saveSmooth(e.target.checked); }} />
      Smoother playback (waits up to about 15 seconds before starting)
    </label>
    </>
  );
}
