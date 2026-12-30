import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { assignSlots, gameOf, isOn, pairUp, type FantasyPlayer, type FantasySettings, type FantasySide, type Game, type ScoredPlayer, type Stats } from '../../../shared/fantasy.ts';
import { FANTASY_URL } from '../../../shared/links.ts';
import { api } from '../api.ts';
import { LinkLeague } from '../components/LinkLeague.tsx';
import { sidesOf, WatchSettings } from '../components/WatchSettings.tsx';
import { useDesktop, useWatchGame } from '../games.ts';
import { ErrorNotice, Loading, SearchBox } from '../components/ui.tsx';
import { useFantasy, useSaveFantasy, useScores } from '../fantasy.ts';

const MAX = 20;
const LIVE_REFRESH = 5; // What the server asks for while a game is on.

export function Fantasy() {
  const query = useFantasy();
  const scores = useScores(query.data);
  const save = useSaveFantasy();
  const desktop = useDesktop();
  if (query.isPending) return <Loading label="Loading your lineup…" />;
  if (query.isError) return <ErrorNotice error={query.error} retry={() => void query.refetch()} />;

  const s = query.data;
  const set = (part: Partial<FantasySettings>) => save.mutate(part);
  const { home = null, away = null } = scores.data ?? {};
  const sides = sidesOf(s, home, away);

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
        <Matchup sides={sides} home={home} away={away} settings={s} set={set} games={desktop ? scores.data?.games : undefined} updatedAt={scores.dataUpdatedAt} live={scores.data?.refresh === LIVE_REFRESH} />
      )}
      {!s.league && (
        <div className="lineups">
          {sides.map((side) => <AddPlayer key={side.mine ? 'mine' : 'theirs'} mine={side.mine} settings={s} set={set} />)}
        </div>
      )}
      {!s.league && (
        <p className="muted">
          Not linking? Add only the players who are starting. Points then use ESPN’s standard full-PPR rules.{' '}
          <button type="button" className="link" onClick={() => set({ away: !s.away })}>Swap home and away</button>
        </p>
      )}

      <WatchSettings />
    </main>
  );
}

type Change = (c: Partial<FantasySettings>) => void;
type Row = FantasyPlayer & { slot: string; score?: ScoredPlayer };

/** Both teams side by side, place by place from quarterback to kicker, as in ESPN's app. */
function Matchup({ sides, home, away, settings, set, games, updatedAt, live }: {
  sides: Pick<FantasySide, 'name' | 'mine'>[]; home: FantasySide | null; away: FantasySide | null;
  settings: FantasySettings; set: Change; games: Game[] | undefined; updatedAt: number; live: boolean;
}) {
  const manual = !settings.league;
  const rows = (side: FantasySide | null, mine: boolean): Row[] => (manual
    ? assignSlots(settings[mine ? 'mine' : 'theirs']).map((p) => ({ ...p, score: side?.players.find((x) => x.id === p.id) }))
    : (side?.players ?? []).map((p) => ({ ...p, score: p })));
  const remove = (mine: boolean) => (id: string) => {
    const list = mine ? 'mine' : 'theirs';
    set({ [list]: settings[list].filter((x) => x.id !== id) });
  };
  const [h, a] = [sides[0]!, sides[1]!];
  return (
    <section className="matchup-table" aria-label="Lineups">
      <div className="matchup-head">
        <div><h2>{h.name}</h2><p className="muted">Home{!manual && h.mine && ', you'}</p></div>
        <b>{(home?.total ?? 0).toFixed(1)}</b>
        <b>{(away?.total ?? 0).toFixed(1)}</b>
        <div><h2>{a.name}</h2><p className="muted">Away{!manual && a.mine && ', you'}</p></div>
      </div>
      <ol>
        {pairUp(rows(home, h.mine), rows(away, a.mine)).map((row, i) => (
          <li key={`${row.slot}${i}`}>
            <PlayerCell player={row.home} games={games} remove={manual ? remove(h.mine) : undefined} />
            <b>{row.home && (row.home.score?.points ?? 0).toFixed(1)}</b>
            <span className="slot">{row.slot}</span>
            <b>{row.away && (row.away.score?.points ?? 0).toFixed(1)}</b>
            <PlayerCell player={row.away} games={games} remove={manual ? remove(a.mine) : undefined} />
          </li>
        ))}
      </ol>
      {updatedAt > 0 && (
        <p className="muted">Updated {new Date(updatedAt).toLocaleTimeString()}. {live ? 'Updates every 5 seconds.' : 'No game is on for these players; updates every 5 seconds once one is.'}</p>
      )}
    </section>
  );
}

function PlayerCell({ player: p, games, remove }: { player: Row | undefined; games: Game[] | undefined; remove?: (id: string) => void }) {
  const watch = useWatchGame();
  if (!p) return <div className="muted">Empty</div>;
  const game = gameOf(games, p.teamId);
  return (
    <div>
      <p>{isOn(game) ? <button type="button" className="link" title={`Watch ${p.name}’s game`} onClick={() => void watch(game)}>{p.name}</button> : p.name} <span className="muted">{[p.score?.team || p.team, p.slot !== p.pos && p.pos].filter(Boolean).join(' ')}</span></p>
      <p className="muted">{p.score ? p.score.game || 'No game this week' : 'Loading…'}</p>
      {p.score && <p className="muted">{describe(p.score.stats)}</p>}
      {remove && <button type="button" className="link" aria-label={`Remove ${p.name}`} onClick={() => remove(p.id)}>Remove</button>}
    </div>
  );
}

function AddPlayer({ mine, settings, set }: { mine: boolean; settings: FantasySettings; set: Change }) {
  const [q, setQ] = useState('');
  const list = mine ? 'mine' : 'theirs';
  const taken = new Set([...settings.mine, ...settings.theirs].map((p) => p.id));
  const found = useQuery({
    queryKey: ['fantasy-search', q],
    queryFn: ({ signal }) => api<FantasyPlayer[]>(`/fantasy/players?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
  });
  const add = (p: FantasyPlayer) => {
    set({ [list]: [...settings[list], p] });
    setQ('');
  };
  if (settings[list].length >= MAX) return <div />;
  return (
    <section aria-label={mine ? 'Add to your lineup' : 'Add to their lineup'}>
      <SearchBox value={q} onChange={setQ} label={`Add a player to ${mine ? 'your' : 'their'} lineup`} />
      {q.length >= 2 && (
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
