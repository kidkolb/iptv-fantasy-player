import { useState } from 'react';
import { megabytes, type Download } from '../../../shared/downloads.ts';
import { DownloadButtons, DownloadStatus } from '../components/DownloadStatus.tsx';
import { Art, Empty } from '../components/ui.tsx';
import { DOWNLOAD_NOTE, useDownloads } from '../downloads.ts';
import { resumeAt, useWatching, watch } from '../watching.ts';
import { Player } from '../player/Player.tsx';

export function Downloads() {
  const list = useDownloads() ?? [];
  const [playing, setPlaying] = useState<Download | null>(null);
  const watching = useWatching();
  const watchable = (d: Download) => ({
    startAt: resumeAt(watching.find((w) => w.accountId === d.accountId && w.kind === 'movies' && w.id === d.itemId)),
    onProgress: watch({ accountId: d.accountId, kind: 'movies', id: d.itemId, name: d.name, image: d.image }),
  });
  const used = list.reduce((n, d) => n + d.bytes, 0);
  return (
    <main className="page downloads">
      <h1>Downloads</h1>
      {playing && list.some((d) => d.id === playing.id) && <Player key={playing.id} path={`/downloads/${encodeURIComponent(playing.id)}/play`} title={playing.name} {...watchable(playing)} onClose={() => setPlaying(null)} />}
      {!list.length ? <Empty title="Nothing downloaded"><p>Open a movie and choose Download to keep it here.</p></Empty> : (
        <>
          <p className="muted">{megabytes(used)} in use. {DOWNLOAD_NOTE}</p>
          <ul>
            {list.map((d) => (
              <li key={d.id}>
                <Art src={d.image} name={d.name} className="poster" />
                <div>
                  <h2>{d.name}</h2>
                  <DownloadStatus d={d} />
                  <div className="actions">
                    {d.state === 'done' && <button type="button" className="primary" onClick={() => { setPlaying(d); window.scrollTo({ top: 0 }); }}>Play</button>}
                    <DownloadButtons d={d} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
