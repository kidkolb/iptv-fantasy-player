// Movies kept on the TV. The queue is here; the Android side fetches and keeps the files.
import { useSyncExternalStore } from 'react';
import { Downloads, megabytes, type Download } from '../../../shared/downloads.ts';
import type { AccountStatus, MovieDetail, Playback } from '../../../shared/types.ts';
import { AppError, statusError } from '../../../server/errors.ts';
import { api } from '../api.ts';
import { onTv, type DownloadEvent } from './native.ts';
import { onPlaying, playingOf } from './playing.ts';

const KEY = 'downloads'; // No addresses or logins in it.
const listeners = new Set<() => void>();
const limits = new Map<string, number>();
let job = 0, finish: ((e: DownloadEvent) => void) | null = null;

// A TV's browser can be too old for signal.throwIfAborted().
const stopped = (signal: AbortSignal) => { if (signal.aborted) throw new Error('stopped'); };

const queue = new Downloads({
  load() { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Download[]; } catch { return []; } },
  save(list) { localStorage.setItem(KEY, JSON.stringify(list)); },
  changed() { listeners.forEach((l) => l()); },
  remove(d) { window.Tv.dropFile(fileOf(d)); },
  hold(d) {
    const most = limits.get(d.accountId) ?? 0;
    return !most || playingOf(d.accountId) < most ? null : `Waiting while you watch, because your provider allows ${most === 1 ? 'one stream' : `${most} streams`} at once.`;
  },
  async get(d, on, signal) {
    limits.set(d.accountId, await api<AccountStatus>(`/accounts/${d.accountId}/status`).then((s) => s.maxConnections ?? 0, () => 0));
    queue.check();
    stopped(signal);
    const { sources } = await api<Playback>(`/accounts/${d.accountId}/play/movie/${d.itemId}?ext=${d.ext}`);
    stopped(signal);
    if (sources[0]!.type !== 'file') throw new AppError(400, 'not_a_file', 'Your provider only streams this movie, so it cannot be downloaded.');
    const id = ++job;
    await new Promise<void>((done, bad) => {
      signal.addEventListener('abort', () => { if (job === id) window.Tv.stopFile(); bad(new Error('stopped')); });
      finish = (e) => {
        if (e.id !== id) return;
        if (e.state === 'going') return on(e.bytes, e.size || null);
        if (e.state === 'done') { on(e.bytes, e.bytes); return done(); }
        bad(e.code === 'http' ? statusError(e.status ?? 0)
          : e.code === 'space' ? new AppError(507, 'no_space', `There is not enough space on the TV: this needs ${megabytes(e.size)} and ${megabytes(e.free ?? 0)} can be used.`)
          : e.code === 'page' ? new AppError(502, 'not_a_file', 'Your provider did not send this movie as a file, so it cannot be downloaded.')
          : new AppError(502, 'provider_unreachable', 'The connection was lost.'));
      };
      window.Tv.getFile(JSON.stringify({ id, file: fileOf(d), url: sources[0]!.url, size: d.size ?? 0 }));
    });
  },
});
onTv((e) => { if (e.type === 'download') finish?.(e); });
onPlaying(() => queue.check()); // What is watched goes first.

const fileOf = (d: Download) => `${d.id}.${d.ext}`;
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useDownloads = (): Download[] | null => useSyncExternalStore(subscribe, () => queue.list());
export const download = async (accountId: string, m: MovieDetail) => { queue.add({ accountId, itemId: m.id, name: m.name, image: m.image, ext: m.ext }); };
export const retryDownload = async (id: string) => queue.retry(id);
export const removeDownload = async (id: string) => queue.remove(id);
export const showFile: ((id: string) => void) | null = null;
export const DOWNLOAD_NOTE = 'It goes on while the app is open, also on other pages. Closed halfway, it continues next time.';

/** What to play for /downloads/<id>/play. */
export function local(path: string): Playback | null {
  const d = queue.find(decodeURIComponent(/^\/downloads\/([^/]+)\/play$/.exec(path)?.[1] ?? ''));
  return d ? { live: false, sources: [{ type: 'file', url: `download:${fileOf(d)}` }] } : null;
}
