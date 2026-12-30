import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';
import { gameName, playersIn, type FantasyScores, type Game } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { useWatchGame } from '../games.ts';
import { useScreen } from './FantasyPopups.tsx';

const SHOWN = 25_000;
const AGAIN = 120_000; // The feed blinks between plays, so the same drive is announced once.

export interface Chance { key: string; game: Game; team: string; text: string; players: string[] }

/** The user's players whose team has the ball inside the 20. */
export const chances = (scores: FantasyScores): Chance[] => scores.games.flatMap((game) => {
  if (!game.redZone) return [];
  const { teamId, text } = game.redZone;
  const players = playersIn(scores, game).mine.filter((p) => p.teamId === teamId && p.pos !== 'D/ST').map((p) => p.name);
  return players.length ? [{ key: `${game.id} ${teamId}`, game, team: game.teams.find((t) => t.id === teamId)!.name, text, players }] : [];
});

export function RedZone() {
  const on = useFantasy().data?.redZone ?? false;
  const scores = useShownScores();
  const [alerts, setAlerts] = useState<(Chance & { until: number })[]>([]);
  const seen = useRef(new Map<string, number>());
  const [params] = useSearchParams();
  const watch = useWatchGame();
  const screen = useScreen();

  useEffect(() => {
    if (!on || !scores) return setAlerts([]);
    const now = Date.now();
    const all = chances(scores);
    const fresh = all.filter((c) => now - (seen.current.get(c.key) ?? 0) > AGAIN);
    for (const c of all) seen.current.set(c.key, now);
    setAlerts((old) => {
      const kept = old.filter((a) => a.until > now && !fresh.some((f) => f.key === a.key))
        .map((a) => ({ ...a, ...all.find((c) => c.key === a.key) }));
      return [...fresh.map((c) => ({ ...c, until: now + SHOWN })), ...kept].slice(0, 3);
    });
  }, [on, scores]);
  useEffect(() => {
    if (!alerts.length) return;
    const t = setTimeout(() => setAlerts((a) => a.filter((x) => x.until > Date.now())), Math.max(100, Math.min(...alerts.map((a) => a.until)) - Date.now() + 50));
    return () => clearTimeout(t);
  }, [alerts]);

  const close = (key: string) => setAlerts((a) => a.filter((x) => x.key !== key));
  return createPortal(
    <div className="red-zone" role="status">
      {alerts.map((a) => (
        <div key={a.key} className="red-zone-card">
          <p><strong>{a.team} in the red zone</strong></p>
          <p>{a.players.join(', ')}</p>
          <p className="muted">{[gameName(a.game), a.text].filter(Boolean).join(', ')}</p>
          <div>
            {params.get('game') !== a.game.id && <button type="button" className="primary" onClick={() => { close(a.key); void watch(a.game); }}>Watch</button>}
            <button type="button" onClick={() => close(a.key)}>Dismiss</button>
          </div>
        </div>
      ))}
    </div>,
    screen ?? document.body,
  );
}
