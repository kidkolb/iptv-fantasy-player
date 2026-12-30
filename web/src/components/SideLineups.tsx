import type { CSSProperties } from 'react';
import { gameOf, isOn, pairUp, type Game, type ScoredPlayer } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { useDesktop, useWatchGame } from '../games.ts';

/** Both lineups down the sides of the video: home on the left, away on the right, quarterback first. */
export function SideLineups() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  const desktop = useDesktop();
  const watch = useWatchGame();
  if (!settings?.lineups || !scores?.home || !scores.away) return null;
  const rows = pairUp(scores.home.players, scores.away.players);
  if (!rows.length) return null;
  return (
    <div className="side-lineups" style={{ '--opacity': `${settings.opacity}%` } as CSSProperties}>
      {(['home', 'away'] as const).map((side) => (
        <ol key={side} className={side} aria-label={`${scores[side]!.name} lineup`}>
          {/* Gaps are kept, so the same place is at the same height on both sides. */}
          {rows.map((row, i) => <Row key={`${row.slot}${i}`} slot={row.slot} player={row[side]} game={desktop ? gameOf(scores.games, row[side]?.teamId ?? '') : undefined} watch={watch} />)}
        </ol>
      ))}
    </div>
  );
}

const shortName = (p: ScoredPlayer) => (p.pos === 'D/ST' ? p.name : p.name.replace(/^(\S)\S*\s+/, '$1. '));
const isLive = (game: string) => /- (\d|OT)|half|end of/i.test(game) && !/final|\d\/\d/i.test(game);

function Row({ slot, player: p, game, watch }: { slot: string; player: ScoredPlayer | undefined; game: Game | undefined; watch: (g: Game) => void }) {
  return (
    <li className={p && isLive(p.game) ? 'live-now' : ''}>
      <span className="slot-name">{slot}</span>
      <span className="who-plays">
        {p && isOn(game) ? <button type="button" title={`Watch ${p.name}`} onClick={() => watch(game)}>{shortName(p)}</button> : <span>{p ? shortName(p) : 'Empty'}</span>}
        <small>{p && (p.game || 'No game')}</small>
      </span>
      {p && <b key={p.points}>{p.points.toFixed(1)}</b>}
    </li>
  );
}
