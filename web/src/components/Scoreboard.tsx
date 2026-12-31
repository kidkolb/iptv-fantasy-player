import type { CSSProperties } from 'react';
import { projectedTotal, type FantasySettings, type FantasySide } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { useDesktop } from '../games.ts';
import { Logo } from './Logo.tsx';

/** The matchup score over the video: home on the left, away on the right. */
export function Scoreboard() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  const desktop = useDesktop();
  if (!settings?.board || !scores?.home || !scores.away) return null;
  const team = (s: FantasySide): Team => ({ ...s, projected: projectedTotal(s) });
  return <Bar home={team(scores.home)} away={team(scores.away)} opacity={settings.opacity} size={settings.size} odds={scores.odds} {...(desktop && { place: settings.place })} />;
}

type Team = Pick<FantasySide, 'name' | 'logo' | 'mine' | 'total'> & { projected: number | null };
export const Bar = ({ home, away, opacity, size, odds = null, place = 'middle' }: {
  home: Team; away: Team; opacity: number; size: number; odds?: number | null; place?: FantasySettings['place'];
}) => (
  <div className={`scoreboard ${place} ${home.logo || away.logo ? 'logos' : ''}`} style={{ '--opacity': `${opacity}%`, '--size': size / 100 } as CSSProperties} aria-label="Fantasy score">
    <Side side={home} leads={home.total > away.total} chance={odds === null ? null : Math.round(odds * 100)} />
    <Side side={away} leads={away.total > home.total} chance={odds === null ? null : 100 - Math.round(odds * 100)} />
  </div>
);

const Side = ({ side, leads, chance }: { side: Team; leads: boolean; chance: number | null }) => (
  <span className={`side ${side.mine ? 'mine' : ''} ${leads ? 'leads' : ''}`}>
    {side.logo && <Logo src={side.logo} />}
    <span>{side.name}</span>
    {(chance !== null || side.projected !== null) && (
      <small>
        {chance !== null && <span title="Estimated chance to win">{chance}% win</span>}
        {side.projected !== null && <span title="Projected final score">proj {side.projected.toFixed(1)}</span>}
      </small>
    )}
    <b key={side.total}>{side.total.toFixed(1)}</b>
  </span>
);
