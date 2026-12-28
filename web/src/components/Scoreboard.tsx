import type { CSSProperties } from 'react';
import type { FantasySide } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';

/** The matchup score over the video: home on the left, away on the right. */
export function Scoreboard() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  if (!settings?.board || !scores?.home || !scores.away) return null;
  return <Bar home={scores.home} away={scores.away} opacity={settings.opacity} />;
}

type Team = Pick<FantasySide, 'name' | 'mine' | 'total'>;
export const Bar = ({ home, away, opacity }: { home: Team; away: Team; opacity: number }) => (
  <div className="scoreboard" style={{ '--opacity': `${opacity}%` } as CSSProperties} aria-label="Fantasy score">
    <Side side={home} leads={home.total > away.total} />
    <Side side={away} leads={away.total > home.total} />
  </div>
);

const Side = ({ side, leads }: { side: Team; leads: boolean }) => (
  <span className={`side ${side.mine ? 'mine' : ''} ${leads ? 'leads' : ''}`}>
    <span>{side.name}</span>
    <b key={side.total}>{side.total.toFixed(1)}</b>
  </span>
);
