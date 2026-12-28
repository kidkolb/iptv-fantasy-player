import type { FantasySide } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';

/** The matchup score over the video: home on the left, away on the right. */
export function Scoreboard() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  if (!settings?.board || !scores?.home || !scores.away) return null;
  return (
    <div className={`scoreboard ${settings.seeThrough ? 'see-through' : ''}`} aria-label="Fantasy score">
      <Side side={scores.home} leads={scores.home.total > scores.away.total} />
      <Side side={scores.away} leads={scores.away.total > scores.home.total} />
    </div>
  );
}

const Side = ({ side, leads }: { side: FantasySide; leads: boolean }) => (
  <span className={`side ${side.mine ? 'mine' : ''} ${leads ? 'leads' : ''}`}>
    <span>{side.name}</span>
    <b key={side.total}>{side.total.toFixed(1)}</b>
  </span>
);
