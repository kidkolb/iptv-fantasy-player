import { useRef, useState } from 'react';
import { loadSmooth, saveSmooth } from './cushion.ts';
import { usePlayer } from './usePlayer.ts';

const LABEL = { loading: 'Starting…', retrying: 'Having trouble. Trying again…', buffering: 'Buffering…' };

export function Player({ path, title }: { path: string; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [smooth, setSmooth] = useState(loadSmooth);
  const { state, retry } = usePlayer(video, path, smooth);
  return (
    <>
    <div className="player">
      <video ref={video} controls playsInline aria-label={title} />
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
