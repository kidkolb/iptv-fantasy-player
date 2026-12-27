import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { total, type FantasyPlayer, type FantasyScores, type FantasySettings, type Stats } from '../../../shared/fantasy.ts';
import { FANTASY_URL } from '../../../shared/links.ts';
import { api } from '../api.ts';
import { ErrorNotice, Loading, SearchBox } from '../components/ui.tsx';
import { showPopup, useFantasy, useScores } from '../fantasy.ts';

type Side = 'mine' | 'theirs';
const MAX = 20;

export function Fantasy() {
  const client = useQueryClient();
  const query = useFantasy();
  const scores = useScores(query.data);
  const save = useMutation({
    scope: { id: 'fantasy' }, // In order, so quick changes cannot overwrite each other.
    mutationFn: (s: FantasySettings) => api('/fantasy', { method: 'PUT', body: s }),
    onMutate: (s) => client.setQueryData(['fantasy'], s),
    onSuccess: () => client.invalidateQueries({ queryKey: ['fantasy-scores'] }),
    onError: () => client.invalidateQueries({ queryKey: ['fantasy'] }),
  });
  if (query.isPending) return <Loading label="Loading your lineup…" />;
  if (query.isError) return <ErrorNotice error={query.error} retry={() => void query.refetch()} />;

  const s = query.data;
  const set = (change: Partial<FantasySettings>) => {
    // Read the latest saved copy, not the one from this render.
    save.mutate({ ...(client.getQueryData<FantasySettings>(['fantasy']) ?? s), ...change });
  };
  const preview = () => {
    const mine = scores.data ? total(s.mine, scores.data) : 0;
    const theirs = scores.data ? total(s.theirs, scores.data) : 0;
    showPopup({
      items: [{ id: 'example', name: s.mine[0]?.name ?? 'Your player', side: 'mine', text: 'Example: Touchdown catch, 24 receiving yards', points: 9.4 }],
      before: { mine, theirs }, after: { mine: mine + 9.4, theirs },
    });
  };

  return (
    <main className="page">
      <div className="stage-title">
        <h1>Fantasy matchup</h1>
        <a href={FANTASY_URL} target="_blank" rel="noopener noreferrer">Open ESPN Fantasy</a>
      </div>
      <p className="muted">Add only the players who are starting. Points use ESPN’s standard full-PPR rules, so a league with custom scoring will differ a little.</p>
      {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
      {scores.isError && <p className="form-error" role="alert">{scores.error.message}</p>}

      <div className="lineups">
        <Lineup title="You" side="mine" settings={s} scores={scores.data} set={set} />
        <Lineup title="Opponent" side="theirs" settings={s} scores={scores.data} set={set} />
      </div>

      <section className="popup-settings">
        <h2>Pop-ups while you watch</h2>
        <label className="check">
          <input type="checkbox" checked={s.popups} onChange={(e) => set({ popups: e.target.checked })} />
          Show scores and big plays over the video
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
            <small>Streams run behind live. If pop-ups appear before the play does, raise this.</small>
          </label>
        </div>
        <div><button type="button" onClick={preview}>Show an example</button></div>
      </section>
    </main>
  );
}

function Lineup({ title, side, settings, scores, set }: {
  title: string; side: Side; settings: FantasySettings; scores: FantasyScores | undefined; set: (c: Partial<FantasySettings>) => void;
}) {
  const [q, setQ] = useState('');
  const players = settings[side];
  const taken = new Set([...settings.mine, ...settings.theirs].map((p) => p.id));
  const found = useQuery({
    queryKey: ['fantasy-search', q],
    queryFn: ({ signal }) => api<FantasyPlayer[]>(`/fantasy/players?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
  });
  const add = (p: FantasyPlayer) => {
    set({ [side]: [...players, p] });
    setQ('');
  };
  return (
    <section aria-label={title}>
      <div className="lineup-head">
        <h2>{title}</h2>
        <b>{(scores ? total(players, scores) : 0).toFixed(1)}</b>
      </div>
      <ul className="lineup">
        {players.map((p) => {
          const score = scores?.players[p.id];
          return (
            <li key={p.id}>
              <span className="muted">{p.pos}</span>
              <div>
                <p>{p.name} <span className="muted">{p.team}</span></p>
                <p className="muted">{score ? [score.game || 'No game this week', describe(score.stats)].filter(Boolean).join(' · ') : 'Loading…'}</p>
              </div>
              <b>{(score?.points ?? 0).toFixed(1)}</b>
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => set({ [side]: players.filter((x) => x.id !== p.id) })}>×</button>
            </li>
          );
        })}
      </ul>
      {players.length < MAX && <SearchBox value={q} onChange={setQ} label={`Add a player to ${side === 'mine' ? 'your' : 'their'} lineup`} />}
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
