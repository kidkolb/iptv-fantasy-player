import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { gameName } from '../../../shared/fantasy.ts';
import type { Item, Page } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { channelsQuery, choose, setPick, usePick, type PickRequest } from '../games.ts';
import { SearchBox } from './ui.tsx';

/** Asks which channel has a game, when the names and the guide do not settle it. */
export function GamePicker() {
  const pick = usePick();
  return pick && <Dialog key={`${pick.accountId} ${pick.game.id}`} pick={pick} />;
}

function Dialog({ pick }: { pick: PickRequest }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []); // Also shows above a full-screen video.
  const { accountId, game } = pick;
  const guesses = useQuery(channelsQuery(accountId, game.id));
  const found = useQuery({
    queryKey: ['item', accountId, 'pick', q],
    queryFn: ({ signal }) => api<Page<Item>>(`/accounts/${accountId}/live?limit=30&q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
  });
  const searching = q.length >= 2;
  const list = searching ? found.data?.items : guesses.data?.map((g) => g.channel);
  const query = searching ? found : guesses;
  const take = (id: string) => {
    choose(accountId, game.id, id);
    setPick(null);
    pick.done(id);
  };
  const [away, home] = game.teams;
  return (
    <dialog ref={dialog} className="game-picker" aria-label={`Channel for ${gameName(game)}`} onClose={() => setPick(null)}
      onClick={(e) => { if (e.target === e.currentTarget) setPick(null); }}>
      <div>
        <h2>{away.name} at {home.name}</h2>
        <p className="muted">Which channel is it on? {game.networks.length > 0 && `The game is on ${game.networks.join(' and ')}. `}Your choice is remembered for this game.</p>
        <SearchBox label="Search channels" value={q} onChange={setQ} />
        {query.isPending && <p role="status">Looking for the channel…</p>}
        {query.isError && <p className="form-error" role="alert">{query.error.message}</p>}
        {list?.length === 0 && <p>{searching ? 'No channel matches.' : 'No channel looks like this game. Search for it above.'}</p>}
        <ul className="found">
          {list?.map((c) => <li key={c.id}><button type="button" onClick={() => take(c.id)}><span>{c.name}</span></button></li>)}
        </ul>
        <button type="button" onClick={() => setPick(null)}>Cancel</button>
      </div>
    </dialog>
  );
}
