import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateState } from '../../../shared/update.ts';
import { api, useSession } from '../api.ts';

/** In the menu of the Windows app, only while there is a newer version. */
export function Update() {
  const desktop = useSession().data?.desktop ?? false;
  const client = useQueryClient();
  const update = useQuery({
    queryKey: ['update'],
    enabled: desktop,
    staleTime: 0,
    queryFn: () => api<UpdateState>('/update'),
    refetchInterval: (q) => (q.state.data?.state === 'downloading' || q.state.data?.state === 'installing' ? 500 : 10 * 60_000),
  });
  const start = useMutation({
    mutationFn: () => api('/update', { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['update'] }),
  });
  const u = update.data;
  if (!desktop || !u?.version) return null;
  const busy = start.isPending || u.state === 'downloading' || u.state === 'installing';
  return (
    <button type="button" className="update" disabled={busy} onClick={() => start.mutate()}
      title={u.state === 'failed' ? 'The update did not work. Check your internet connection.' : 'The app closes, updates and opens again. Your accounts and settings stay.'}>
      {u.state === 'installing' ? 'Restarting…' : busy ? `Downloading ${u.percent}%` : u.state === 'failed' ? 'Update failed. Try again' : `Update to ${u.version}`}
    </button>
  );
}
