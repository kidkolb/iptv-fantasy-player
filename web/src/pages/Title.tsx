import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { Details, Episode, Item, MovieDetail, SeriesDetail } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Art, Empty, ErrorNotice, Loading } from '../components/ui.tsx';
import { FavoriteButton } from '../components/FavoriteButton.tsx';
import { Player } from '../player/Player.tsx';

function useTitle<T>(kind: 'movies' | 'series') {
  const { accountId = '', itemId = '' } = useParams();
  const query = useQuery({
    queryKey: ['item', accountId, kind, itemId],
    queryFn: ({ signal }) => api<T>(`/accounts/${accountId}/items/${kind}/${itemId}`, { signal }),
  });
  return { accountId, query };
}

export function Movie() {
  const { accountId, query } = useTitle<MovieDetail>('movies');
  const [playing, setPlaying] = useState(false);
  if (query.isPending) return <main className="page"><Loading label="Loading details…" /></main>;
  if (query.isError) return <main className="page"><ErrorNotice error={query.error} retry={() => void query.refetch()} /></main>;
  const m = query.data;
  return (
    <main className="page title">
      <Back label="Movies" />
      {playing && <Player path={`/accounts/${accountId}/play/movie/${m.id}?ext=${m.ext}`} title={m.name} onClose={() => setPlaying(false)} />}
      <Summary item={m}>
        <div className="actions">
          {!playing && <button type="button" className="primary" onClick={() => setPlaying(true)}>Play</button>}
          <FavoriteButton accountId={accountId} kind="movies" item={m} text />
        </div>
      </Summary>
    </main>
  );
}

export function Series() {
  const { accountId, query } = useTitle<SeriesDetail>('series');
  const [seasonNo, setSeason] = useState<number | null>(null);
  const [playing, setPlaying] = useState<Episode | null>(null);
  if (query.isPending) return <main className="page"><Loading label="Loading episodes…" /></main>;
  if (query.isError) return <main className="page"><ErrorNotice error={query.error} retry={() => void query.refetch()} /></main>;
  const s = query.data;
  const season = s.seasons.find((x) => x.number === seasonNo) ?? s.seasons[0];

  const play = (e: Episode) => {
    setPlaying(e);
    window.scrollTo({ top: 0 });
  };

  return (
    <main className="page title">
      <Back label="Series" />
      {playing && (
        <>
          <Player path={`/accounts/${accountId}/play/episode/${playing.id}?ext=${playing.ext}`} title={playing.title} onClose={() => setPlaying(null)} />
          <h2>{playing.title}</h2>
        </>
      )}
      <Summary item={s}><FavoriteButton accountId={accountId} kind="series" item={s} text /></Summary>
      {!season ? <Empty title="No episodes yet"><p>Your provider lists this series without any episodes.</p></Empty> : (
        <section aria-label="Episodes">
          <label className="season">Season
            <select value={season.number} onChange={(e) => setSeason(Number(e.target.value))}>
              {s.seasons.map((x) => <option key={x.number} value={x.number}>{x.name}</option>)}
            </select>
          </label>
          <ol className="episodes">
            {season.episodes.map((e) => (
              <li key={e.id}>
                <button type="button" aria-current={playing?.id === e.id ? 'true' : undefined} onClick={() => play(e)}>
                  <span className="number">{e.number}</span>
                  <span>
                    <span className="name">{e.title}</span>
                    {e.plot && <span className="muted">{e.plot}</span>}
                  </span>
                  <span className="muted">{e.duration}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}

/** Returns to the list as it was, search and scroll included, when that is where the visitor came from. */
function Back({ label }: { label: string }) {
  const navigate = useNavigate();
  const { key } = useLocation();
  return (
    <button type="button" className="link back" onClick={() => (key === 'default' ? navigate('..', { relative: 'path' }) : navigate(-1))}>
      Back to {label.toLowerCase()}
    </button>
  );
}

function Summary({ item, children }: { item: Item & Details; children?: ReactNode }) {
  const facts = [item.year, item.genre, item.duration, item.rating && `${item.rating}/10`].filter(Boolean).join(', ');
  return (
    <section className="summary">
      <Art src={item.image} name={item.name} className="poster" />
      <div>
        <h1>{item.name}</h1>
        {facts && <p className="muted">{facts}</p>}
        {children}
        <p>{item.plot ?? 'Your provider has no description for this title.'}</p>
        {(item.director || item.cast) && (
          <dl>
            {item.director && <><dt>Director</dt><dd>{item.director}</dd></>}
            {item.cast && <><dt>Cast</dt><dd>{item.cast}</dd></>}
          </dl>
        )}
      </div>
    </section>
  );
}
