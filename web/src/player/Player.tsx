import { useRef } from 'react';
import { usePlayer } from './usePlayer.ts';

const LABEL = { loading: 'Starting…', retrying: 'Having trouble. Trying again…', buffering: 'Buffering…' };

export function Player({ path, title }: { path: string; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, retry } = usePlayer(video, path);
  return (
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
  );
}
