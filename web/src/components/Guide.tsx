import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Programme } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Empty, ErrorNotice, Loading } from './ui.tsx';

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function Guide({ accountId, channelId }: { accountId: string; channelId: string }) {
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const epg = useQuery({
    queryKey: ['epg', accountId, channelId, full],
    queryFn: ({ signal }) => api<Programme[]>(`/accounts/${accountId}/items/live/${channelId}/epg?full=${full}`, { signal }),
    refetchInterval: 10 * 60_000,
  });

  if (epg.isPending) return <Loading label="Loading guide…" />;
  if (epg.isError) return <ErrorNotice error={epg.error} retry={() => void epg.refetch()} />;

  const upcoming = epg.data.filter((p) => p.end > now);
  if (upcoming.length === 0) {
    return (
      <Empty title="No guide for this channel">
        <p>Your provider has no schedule for it right now. The channel can still play.</p>
      </Empty>
    );
  }
  const current = upcoming[0]!.start <= now ? upcoming[0]! : null;
  const later = current ? upcoming.slice(1) : upcoming;
  const days = Map.groupBy(later, (p) => day.format(p.start));

  return (
    <section className="guide" aria-label="Programme guide">
      {current && (
        <article className="now">
          <h3>{current.title}</h3>
          <p className="times">On now, {time.format(current.start)} to {time.format(current.end)}</p>
          <progress aria-label="Programme progress" max={current.end - current.start} value={now - current.start} />
          {current.description && <p>{current.description}</p>}
        </article>
      )}
      {[...days].map(([label, programmes]) => (
        <div key={label}>
          <h4>{label}</h4>
          <ul className="programmes">
            {programmes.map((p) => (
              <li key={p.id}>
                {p.description ? (
                  <details>
                    <summary><time dateTime={new Date(p.start).toISOString()}>{time.format(p.start)}</time><span>{p.title}</span></summary>
                    <p>Ends {time.format(p.end)}. {p.description}</p>
                  </details>
                ) : (
                  <div className="row"><time dateTime={new Date(p.start).toISOString()}>{time.format(p.start)}</time><span>{p.title}</span></div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!full && <button type="button" onClick={() => setFull(true)}>Show full schedule</button>}
    </section>
  );
}
