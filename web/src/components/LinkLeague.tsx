import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FantasySettings, LeagueInfo } from '../../../shared/fantasy.ts';
import { FANTASY_URL } from '../../../shared/links.ts';
import { api, useSession } from '../api.ts';
import { TV } from '../tv/mode.ts';

type Found = { league: LeagueInfo | null };
const look = (leagueId?: string) => api<Found>('/fantasy/league', { method: 'POST', body: leagueId ? { leagueId } : {} });

/** Links an ESPN league: through ESPN's own sign-in in the desktop app, by address elsewhere. */
export function LinkLeague({ link }: { link: (league: NonNullable<FantasySettings['league']>) => void }) {
  const desktop = useSession().data?.desktop ?? false;
  const [waiting, setWaiting] = useState(false);
  const [address, setAddress] = useState('');
  const search = useMutation({ mutationFn: look });
  const poll = useQuery({
    queryKey: ['league-found'], queryFn: () => look(), enabled: waiting, gcTime: 0, staleTime: 0,
    refetchInterval: 2_000,
  });
  const league = (waiting && poll.data?.league) || search.data?.league || null;
  const choose = (teamId: string) => {
    setWaiting(false);
    link({ leagueId: league!.leagueId, teamId, name: league!.name.slice(0, 100) });
  };
  useEffect(() => {
    if (league?.mine) choose(league.mine);
  }, [league?.leagueId, league?.mine]);

  const submit = () => {
    const id = /leagueId=(\d{1,15})/.exec(address)?.[1] ?? /^\s*(\d{1,15})\s*$/.exec(address)?.[1];
    if (id) search.mutate(id);
  };

  return (
    <section className="link-league">
      <h2>Link your ESPN league</h2>
      <p className="muted">Both lineups and the official scores then come from ESPN, so there is nothing to type in each week.</p>
      {desktop && (
        <>
          <div><button type="button" className="primary" onClick={() => { window.open(FANTASY_URL, '_blank', 'noopener'); setWaiting(true); }}>Link ESPN league</button></div>
          {waiting && !league && (
            <p role="status">In the ESPN window, sign in and open your team’s page. This links by itself once your league is open.{poll.isError && ` ${poll.error.message}`}</p>
          )}
        </>
      )}
      {(!desktop || TV) && (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label>
            {TV ? 'Or, for a public league, its number' : 'Address of your league’s page on ESPN'}
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={TV ? '12345678' : 'https://fantasy.espn.com/football/league?leagueId=…'} inputMode={TV ? 'numeric' : undefined} />
            <small>{TV ? 'It is in the address of the league’s page on ESPN, after “leagueId=”.' : 'Works for public leagues. Private leagues can be linked in the Windows app.'}</small>
          </label>
          <div><button type="submit" className={TV ? undefined : 'primary'} disabled={search.isPending}>Find league</button></div>
          {search.isError && <p className="form-error" role="alert">{search.error.message}</p>}
        </form>
      )}
      {league && !league.mine && (
        <label>
          Which team in {league.name} is yours?
          <select value="" onChange={(e) => choose(e.target.value)}>
            <option value="" disabled>Choose your team</option>
            {league.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
    </section>
  );
}
