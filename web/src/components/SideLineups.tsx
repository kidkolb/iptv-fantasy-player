import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { gameOf, heading, isOn, ordinal, pairUp, type Game, type ScoredPlayer } from '../../../shared/fantasy.ts';
import { useFantasy, useShownScores } from '../fantasy.ts';
import { useDesktop, useWatchGame } from '../games.ts';
import { Logo } from './Logo.tsx';

/** Both lineups down the sides of the video: the viewer's team on the left, quarterback first. */
export function SideLineups() {
  const settings = useFantasy().data;
  const scores = useShownScores();
  const desktop = useDesktop();
  const watch = useWatchGame();
  const box = useRef<HTMLDivElement>(null);
  const rows = settings?.lineups && scores?.home && scores.away ? pairUp(scores.home.players, scores.away.players) : [];
  const size = (settings?.size ?? 100) / 100;
  // As large as asked for, but never taller than the picture, and halfway down it unless the score is in the way.
  useLayoutEffect(() => {
    const room = box.current;
    if (!room) return;
    const lists = [...room.children] as HTMLElement[];
    const fit = () => {
      const tallest = Math.max(...lists.map((l) => l.offsetHeight));
      if (!tallest) return;
      const scale = Math.min(size, Math.max(0.5, room.clientHeight / tallest)), height = tallest * scale;
      const middle = (room.parentElement!.clientHeight - height) / 2 - room.offsetTop;
      room.style.setProperty('--fit', String(scale));
      room.style.setProperty('--top', `${Math.max(0, Math.min(middle, room.clientHeight - height))}px`);
    };
    fit();
    const watch = new ResizeObserver(fit);
    for (const e of [room, ...lists]) watch.observe(e);
    return () => watch.disconnect();
  }, [size, rows.length]);
  if (!settings || !scores?.home || !scores.away || !rows.length) return null;
  return (
    <div ref={box} className="side-lineups" style={{ '--opacity': `${settings.opacity}%`, '--size': size } as CSSProperties}>
      {(['home', 'away'] as const).map((side) => (
        <ol key={side} className={side} aria-label={`${scores[side]!.name} lineup`}>
          {/* Gaps are kept, so the same place is at the same height on both sides. */}
          {rows.map((row, i) => <Row key={`${row.slot}${i}`} slot={row.slot} player={row[side]} when={kickoff(gameOf(scores.games, row[side]?.teamId ?? ''))} game={desktop ? gameOf(scores.games, row[side]?.teamId ?? '') : undefined} watch={watch} />)}
        </ol>
      ))}
    </div>
  );
}

const shortName = (p: ScoredPlayer) => (p.pos === 'D/ST' ? p.name : p.name.replace(/^(\S)\S*\s+/, '$1. '));
const isLive = (game: string) => /- (\d|OT)|half|end of/i.test(game) && !/final|\d\/\d/i.test(game);

/** Before the game: "Mon 8:15 PM", in the viewer's own time. */
const kickoff = (g: Game | undefined) => (g?.state === 'pre' && g.start ? new Date(g.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null);

function Row({ slot, player: p, when, game, watch }: { slot: string; player: ScoredPlayer | undefined; when: string | null; game: Game | undefined; watch: (g: Game) => void }) {
  return (
    <li className={p && isLive(p.game) ? 'live-now' : ''}>
      <span className="slot-name">{slot}</span>
      <Logo src={p?.logo} />
      <span className="who-plays">
        {p && isOn(game) ? <button type="button" title={`Watch ${p.name}`} onClick={() => watch(game)}>{shortName(p)}</button> : <span>{p ? shortName(p) : 'Empty'}</span>}
        <small>{p && <>{p.versus && <><Versus {...p.versus} /> · </>}{when ?? (p.game || 'No game')}</>}</small>
      </span>
      {p && <span className="so-far"><b key={p.points}>{p.points.toFixed(1)}</b>{p.left > 0 && p.projected !== null && <small title="Projected final points">proj {heading(p)!.toFixed(1)}</small>}</span>}
    </li>
  );
}

/** Green where points come easily, red where they do not. */
const Versus = ({ team, rank }: { team: string; rank: number | null }) => (rank === null ? <>vs {team}</>
  : <span className={rank <= 10 ? 'tough' : rank >= 23 ? 'easy' : ''}>vs {team} {ordinal(rank)}</span>);
