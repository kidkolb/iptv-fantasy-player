import { useEffect, useState } from 'react';
import { describe, type Download } from '../../../shared/downloads.ts';
import { removeDownload, retryDownload, showFile } from '../downloads.ts';

/** How far a download is, how long it took and how long it still needs. */
export function DownloadStatus({ d }: { d: Download }) {
  const [main, ...more] = describe(d), part = d.state === 'done' ? 1 : d.size ? d.bytes / d.size : 0;
  return (
    <div className={`download-status ${d.state}`}>
      {d.state !== 'done' && (
        <div className="bar" role="progressbar" aria-label={`Download of ${d.name}`} aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${part})` }} /></div>
      )}
      <p><strong>{main}</strong>{d.size && d.state === 'downloading' ? ` (${Math.floor(part * 100)}%)` : ''}{more.map((m) => ` · ${m}`)}</p>
    </div>
  );
}

/** Asks once more, because fetching it again takes long. */
function Remove({ d }: { d: Download }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 5_000); return () => clearTimeout(t); }, [sure]);
  const what = d.state === 'done' ? 'Delete download' : 'Cancel download';
  return <button type="button" onClick={() => (sure ? void removeDownload(d.id) : setSure(true))}>{sure ? 'Press again to delete' : what}</button>;
}

export function DownloadButtons({ d }: { d: Download }) {
  return (
    <>
      {d.state === 'failed' && <button type="button" onClick={() => void retryDownload(d.id)}>Try again</button>}
      {d.state === 'done' && showFile && <button type="button" onClick={() => showFile!(d.id)}>Show in folder</button>}
      <Remove d={d} />
    </>
  );
}
