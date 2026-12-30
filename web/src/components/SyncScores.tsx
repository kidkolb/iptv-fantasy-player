import { useState } from 'react';
import { gameName, type Game } from '../../../shared/fantasy.ts';
import { arrivedAt, useFantasy, useSaveFantasy, useScores } from '../fantasy.ts';
import { saveMatched } from '../player/behind.ts';

const MARGIN = 5; // The feed is read every few seconds, so a play may be a little older than it looks.
const real = (g: Game) => g.state === 'in' && g.play !== null && !/timeout|two-minute|^end |^end$/i.test(g.play.text);

/** Measures how far the stream runs behind the scores: the user says when a play they were told about happens. */
export function SyncScores({ gameId, close }: { gameId: string | null; close: () => void }) {
  const settings = useFantasy().data;
  const games = (useScores(settings).data?.games ?? []).filter((g) => g.state === 'in');
  const save = useSaveFantasy();
  const [chosen, setChosen] = useState(gameId);
  const [skipped, setSkipped] = useState<string | null>(null);
  const [play, setPlay] = useState<Game['play']>(null);
  const [done, setDone] = useState<number | null>(null);
  const game = games.find((g) => g.id === chosen);
  // Stays on one play until the user has seen it, however many follow.
  if (game && !play && real(game) && game.play!.id !== skipped) setPlay(game.play);

  const seen = () => {
    const total = (Date.now() - arrivedAt(play!.id)) / 1000;
    const delay = Math.min(300, Math.max(0, Math.round(total + MARGIN)));
    saveMatched();
    save.mutate({ delay });
    setDone(Math.round(total));
  };
  return (
    <div className="sync-scores" role="dialog" aria-label="Match scores to the video">
      {done !== null ? (
        <>
          <p>Done. Your stream runs about {done} seconds behind, so scores and alerts now wait for it.</p>
          <div><button type="button" onClick={close}>Close</button></div>
        </>
      ) : (
        <>
          <label>
            Game on screen
            <select value={game?.id ?? ''} onChange={(e) => { setChosen(e.target.value); setPlay(null); setSkipped(null); }}>
              <option value="" disabled>{games.length ? 'Choose' : 'No game is on'}</option>
              {games.map((g) => <option key={g.id} value={g.id}>{gameName(g)}</option>)}
            </select>
          </label>
          {game && (play ? (
            <>
              <p>Press the button the moment this play ends on your screen:</p>
              <p><strong>{play.text}</strong></p>
              <div>
                <button type="button" className="primary" onClick={seen}>I see it now</button>
                <button type="button" onClick={() => { setSkipped(play.id); setPlay(null); }}>Already happened</button>
                <button type="button" onClick={close}>Cancel</button>
              </div>
            </>
          ) : <p role="status">Waiting for the next play…</p>)}
          {!play && <div><button type="button" onClick={close}>Cancel</button></div>}
        </>
      )}
    </div>
  );
}
