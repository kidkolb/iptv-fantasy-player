import type { CSSProperties } from 'react';
import type { FantasySettings, FantasySide } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { useDesktop } from '../games.ts';

/** The matchup score over the video: home on the left, away on the right. */
export function Scoreboard() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  const desktop = useDesktop();
  if (!settings?.board || !scores?.home || !scores.away) return null;
  return <Bar home={scores.home} away={scores.away} opacity={settings.opacity}
    {...(desktop && { odds: scores.odds, place: settings.place })} />;
}

type Team = Pick<FantasySide, 'name' | 'mine' | 'total'>;
export const Bar = ({ home, away, opacity, odds = null, place = 'middle' }: {
  home: Team; away: Team; opacity: number; odds?: number | null; place?: FantasySettings['place'];
}) => (
  <div className={`scoreboard ${place}`} style={{ '--opacity': `${opacity}%` } as CSSProperties} aria-label="Fantasy score">
    <Side side={home} leads={home.total > away.total} chance={odds === null ? null : Math.round(odds * 100)} />
    <Side side={away} leads={away.total > home.total} chance={odds === null ? null : 100 - Math.round(odds * 100)} />
  </div>
);

const Side = ({ side, leads, chance }: { side: Team; leads: boolean; chance: number | null }) => (
  <span className={`side ${side.mine ? 'mine' : ''} ${leads ? 'leads' : ''}`}>
    <span>{side.name}</span>
    {chance !== null && <small title="Estimated chance to win">{chance}% win</small>}
    <b key={side.total}>{side.total.toFixed(1)}</b>
  </span>
);
