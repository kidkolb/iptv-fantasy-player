import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Details, Episode, Item, MovieDetail, SeriesDetail } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Art, Empty, ErrorNotice, Loading } from '../components/ui.tsx';
import { DownloadButtons, DownloadStatus } from '../components/DownloadStatus.tsx';
import { FavoriteButton } from '../components/FavoriteButton.tsx';
import { download, useDownloads } from '../downloads.ts';
import { Player } from '../player/Player.tsx';
import { clock, resumeAt, useWatching, watch } from '../watching.ts';

/** Opened from "Continue watching": goes on right away, once. */
function useResume(ready: boolean, go: () => void) {
  const [params, setParams] = useSearchParams();
  const asked = params.has('resume');
  useEffect(() => { if (ready && asked) { go(); setParams({}, { replace: true }); } }, [ready, asked]);
}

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
  const [playing, setPlaying] = useState<{ path: string; startAt: number } | null>(null); // The path stays the same when a download finishes meanwhile.
  const [problem, setProblem] = useState<Error | null>(null);
  const downloads = useDownloads();
  const itemId = query.data?.id;
  const kept = downloads?.find((d) => d.accountId === accountId && d.itemId === itemId);
  const stopped = useWatching().find((w) => w.accountId === accountId && w.kind === 'movies' && w.id === itemId);
  const play = (startAt: number) => setPlaying({ path: kept?.state === 'done' ? `/downloads/${encodeURIComponent(kept.id)}/play` : `/accounts/${accountId}/play/movie/${itemId}?ext=${query.data!.ext}`, startAt });
  useResume(query.isSuccess, () => play(resumeAt(stopped)));
  if (query.isPending) return <main className="page"><Loading label="Loading details…" /></main>;
  if (query.isError) return <main className="page"><ErrorNotice error={query.error} retry={() => void query.refetch()} /></main>;
  const m = query.data;
  return (
    <main className="page title">
      <Back label="Movies" />
      {playing && <Player {...playing} title={m.name} onProgress={watch({ accountId, kind: 'movies', id: m.id, name: m.name, image: m.image })} onClose={() => setPlaying(null)} />}
      <Summary item={m}>
        <div className="actions">
          {!playing && <button type="button" className="primary" onClick={() => play(resumeAt(stopped))}>{stopped ? `Resume from ${clock(stopped.position)}` : 'Play'}</button>}
          {!playing && stopped && <button type="button" onClick={() => play(0)}>Start over</button>}
          <FavoriteButton accountId={accountId} kind="movies" item={m} text />
          {kept ? <DownloadButtons d={kept} /> : downloads && m.ext !== 'm3u8' && (
            <button type="button" onClick={() => { setProblem(null); download(accountId, m).catch(setProblem); }}>Download</button>
          )}
        </div>
        {kept && <DownloadStatus d={kept} />}
        {problem && <p role="alert">{problem.message}</p>}
      </Summary>
    </main>
  );
}

export function Series() {
  const { accountId, query } = useTitle<SeriesDetail>('series');
  const [seasonNo, setSeason] = useState<number | null>(null);
  const [playing, setPlaying] = useState<Episode | null>(null);
  const stopped = useWatching().find((w) => w.accountId === accountId && w.kind === 'series' && w.id === query.data?.id);
  useResume(query.isSuccess, () => {
    for (const x of query.data!.seasons) {
      const e = x.episodes.find((y) => y.id === stopped?.episode?.id);
      if (e) { setSeason(x.number); setPlaying(e); }
    }
  });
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
          <Player key={playing.id} path={`/accounts/${accountId}/play/episode/${playing.id}?ext=${playing.ext}`} title={playing.title} onClose={() => setPlaying(null)}
            startAt={stopped?.episode?.id === playing.id ? resumeAt(stopped) : 0} onProgress={watch({ accountId, kind: 'series', id: s.id, name: s.name, image: s.image, episode: { id: playing.id, title: playing.title } })} />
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
                  <span className="muted">{stopped?.episode?.id === e.id ? `Resume from ${clock(stopped.position)}` : e.duration}</span>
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
