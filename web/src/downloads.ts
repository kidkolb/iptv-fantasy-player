// Movies kept on this PC. The Windows app's server does the work; the Fire TV app has web/src/tv/downloads.ts instead.
import { useQuery } from '@tanstack/react-query';
import type { Download } from '../../shared/downloads.ts';
import type { MovieDetail } from '../../shared/types.ts';
import { api, queryClient } from './api.ts';
import { useDesktop } from './games.ts';

const KEY = ['downloads'];
const change = async (path: string, method: string, body?: unknown) => {
  try { await api(`/downloads${path}`, { method, body }); } finally { await queryClient.invalidateQueries({ queryKey: KEY }); }
};

/** Null where movies cannot be kept: in a browser. */
export function useDownloads(): Download[] | null {
  const desktop = useDesktop();
  const { data } = useQuery({
    queryKey: KEY, enabled: desktop, staleTime: 0, queryFn: () => api<Download[]>('/downloads'),
    refetchInterval: (q) => (q.state.data?.some((d) => d.state === 'downloading' || d.state === 'waiting') ? 1_000 : false),
  });
  return desktop ? data ?? [] : null;
}
export const download = (accountId: string, m: MovieDetail) => change('', 'POST', { accountId, itemId: m.id });
export const retryDownload = (id: string) => change(`/${id}/retry`, 'POST');
export const removeDownload = (id: string) => change(`/${id}`, 'DELETE');
export const showFile: ((id: string) => void) | null = (id) => void change(`/${id}/show`, 'POST').catch(() => {});
export const DOWNLOAD_NOTE = 'It goes on while the app is open, also on other pages. Closed halfway, it continues next time.';
