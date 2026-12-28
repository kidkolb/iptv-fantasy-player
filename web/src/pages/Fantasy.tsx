import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { FantasyPlayer, FantasySettings, FantasySide, Stats } from '../../../shared/fantasy.ts';
import { FANTASY_URL } from '../../../shared/links.ts';
import { api } from '../api.ts';
import { LinkLeague } from '../components/LinkLeague.tsx';
import { ErrorNotice, Loading, SearchBox } from '../components/ui.tsx';
import { showPopup, useFantasy, useSaveFantasy, useScores } from '../fantasy.ts';

const MAX = 20;

export function Fantasy() {
  const query = useFantasy();
  const scores = useScores(query.data);
  const save = useSaveFantasy();
  if (query.isPending) return <Loading label="Loading your lineup…" />;
  if (query.isError) return <ErrorNotice error={query.error} retry={() => void query.refetch()} />;

  const s = query.data;
  const set = (part: Partial<FantasySettings>) => save.mutate(part);
  const { home = null, away = null } = scores.data ?? {};
  const sides: [Pick<FantasySide, 'name' | 'mine'>, Pick<FantasySide, 'name' | 'mine'>] = home && away ? [home, away]
    : s.away ? [{ name: 'Opponent', mine: false }, { name: 'You', mine: true }] : [{ name: 'You', mine: true }, { name: 'Opponent', mine: false }];

  const preview = (points: number, text: string) => {
    const side = sides[0].mine ? 0 : 1;
    const before: [number, number] = [home?.total ?? 0, away?.total ?? 0];
    const after: [number, number] = [...before];
    after[side] += points;
    const player = (side === 0 ? home : away)?.players[0];
    showPopup({ items: [{ id: 'example', name: player?.name ?? 'Your player', side, mine: true, text: `Example: ${text}`, points }], names: [sides[0].name, sides[1].name], before, after });
  };

  return (
    <main className="page">
      <div className="stage-title">
        <h1>Fantasy matchup</h1>
        <a href={FANTASY_URL} target="_blank" rel="noopener noreferrer">Open ESPN Fantasy</a>
      </div>
      {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
      {scores.isError && <p className="form-error" role="alert">{scores.error.message}</p>}
      {scores.data?.note && <p role="status">{scores.data.note}</p>}

      {s.league ? (
        <div className="linked">
          <p>Linked to <strong>{s.league.name}</strong></p>
          <button type="button" onClick={() => set({ league: null })}>Unlink</button>
        </div>
      ) : <LinkLeague link={(league) => set({ league })} />}

      {(!s.league || (home && away)) && (
        <div className="lineups">
          {sides.map((side, n) => (
            <Lineup key={side.mine ? 'mine' : 'theirs'} place={n === 0 ? 'Home' : 'Away'} name={side.name} mine={side.mine}
              side={n === 0 ? home : away} settings={s} set={set} />
          ))}
        </div>
      )}
      {!s.league && (
        <p className="muted">
          Not linking? Add only the players who are starting. Points then use ESPN’s standard full-PPR rules.{' '}
          <button type="button" className="link" onClick={() => set({ away: !s.away })}>Swap home and away</button>
        </p>
      )}

      <section className="popup-settings">
        <h2>While you watch</h2>
        <label className="check">
          <input type="checkbox" checked={s.board} onChange={(e) => set({ board: e.target.checked })} />
          Show the scoreboard over the video
        </label>
        <label className="check">
          <input type="checkbox" checked={s.seeThrough} onChange={(e) => set({ seeThrough: e.target.checked })} />
          Make the scoreboard see-through
        </label>
        <label className="check">
          <input type="checkbox" checked={s.popups} onChange={(e) => set({ popups: e.target.checked })} />
          Show scores and big plays, with the football animation for plays worth 5 points or more
        </label>
        <div className="pair">
          <label>
            Show gains of at least
            <select value={s.minYards} onChange={(e) => set({ minYards: Number(e.target.value) })}>
              {[1, 5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'yard' : 'yards'}</option>)}
            </select>
          </label>
          <label>
            Delay, to avoid spoilers
            <select value={s.delay} onChange={(e) => set({ delay: Number(e.target.value) })}>
              {[0, 10, 20, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n === 0 ? 'None' : `${n} seconds`}</option>)}
            </select>
            <small>Streams run behind live. If scores appear before the play does, raise this.</small>
          </label>
        </div>
        <div className="actions">
          <button type="button" onClick={() => preview(9.4, 'Touchdown catch, 24 receiving yards')}>Show a touchdown</button>
          <button type="button" onClick={() => preview(1.2, '12 rushing yards')}>Show a smaller play</button>
        </div>
      </section>
    </main>
  );
}

function Lineup({ place, name, mine, side, settings, set }: {
  place: string; name: string; mine: boolean; side: FantasySide | null; settings: FantasySettings; set: (c: Partial<FantasySettings>) => void;
}) {
  const [q, setQ] = useState('');
  const list = mine ? 'mine' : 'theirs';
  const manual = !settings.league;
  const players: FantasyPlayer[] = manual ? settings[list] : side?.players ?? [];
  const taken = new Set([...settings.mine, ...settings.theirs].map((p) => p.id));
  const found = useQuery({
    queryKey: ['fantasy-search', q],
    queryFn: ({ signal }) => api<FantasyPlayer[]>(`/fantasy/players?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
  });
  const add = (p: FantasyPlayer) => {
    set({ [list]: [...players, p] });
    setQ('');
  };
  return (
    <section aria-label={name}>
      <div className="lineup-head">
        <h2>{name} <span className="muted">{place}{!manual && mine && ', you'}</span></h2>
        <b>{(side?.total ?? 0).toFixed(1)}</b>
      </div>
      <ul className="lineup">
        {players.map((p) => {
          const score = side?.players.find((x) => x.id === p.id);
          return (
            <li key={p.id}>
              <span className="muted">{p.pos}</span>
              <div>
                <p>{p.name} <span className="muted">{score?.team || p.team}</span></p>
                <p className="muted">{score ? [score.game || 'No game this week', describe(score.stats)].filter(Boolean).join(' · ') : 'Loading…'}</p>
              </div>
              <b>{(score?.points ?? 0).toFixed(1)}</b>
              {manual && <button type="button" aria-label={`Remove ${p.name}`} onClick={() => set({ [list]: players.filter((x) => x.id !== p.id) })}>×</button>}
            </li>
          );
        })}
      </ul>
      {manual && players.length < MAX && <SearchBox value={q} onChange={setQ} label={`Add a player to ${mine ? 'your' : 'their'} lineup`} />}
      {manual && q.length >= 2 && (
        <ul className="found">
          {found.isPending && <li className="muted">Searching…</li>}
          {found.isError && <li className="form-error">{found.error.message}</li>}
          {found.data?.length === 0 && <li className="muted">No quarterback, running back, receiver, tight end, kicker or D/ST matches.</li>}
          {found.data?.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={taken.has(p.id)} onClick={() => add(p)}>
                <span>{p.name}</span><span className="muted">{p.pos}, {p.team}{taken.has(p.id) && ', added'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function describe(s: Stats): string {
  const n = (v: number | undefined, label: string) => (v ? `${v} ${label}` : '');
  const fg = (s.fg3 ?? 0) + (s.fg4 ?? 0) + (s.fg5 ?? 0) + (s.fg6 ?? 0);
  const td = (s.rushTd ?? 0) + (s.recTd ?? 0) + (s.returnTd ?? 0) + (s.defTd ?? 0);
  return [
    n(s.passYds, 'pass yds'), n(s.passTd, 'pass TD'), n(s.passInt, 'INT thrown'), n(s.rushYds, 'rush yds'),
    n(s.rec, 'rec'), n(s.recYds, 'rec yds'), n(td, 'TD'), n(s.twoPt, '2-pt'), n(s.fumLost, 'fumble lost'),
    n(fg, 'FG'), n(s.xp, 'XP'), n(s.fgMiss, 'missed FG'), n(s.sack, 'sacks'), n(s.int, 'INT'), n(s.fumRec, 'fumbles recovered'),
    n(s.safety, 'safety'), n(s.block, 'blocked kick'),
  ].filter(Boolean).join(', ');
}
