import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateState } from '../../../shared/update.ts';
import { api, useSession } from '../api.ts';

/** The newest version, as the Windows app knows it. */
function useUpdate() {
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
  const check = useMutation({
    mutationFn: () => api<UpdateState>('/update?now=true'),
    onSuccess: (state) => client.setQueryData(['update'], state),
  });
  return { desktop, u: update.data, start, check };
}

/** In the menu of the Windows app, only while there is a newer version. */
export function Update() {
  const { desktop, u, start } = useUpdate();
  if (!desktop || !u?.version) return null;
  const busy = start.isPending || u.state === 'downloading' || u.state === 'installing';
  return (
    <button type="button" className="update" disabled={busy} onClick={() => start.mutate()}
      title={u.state === 'failed' ? 'The update did not work. Check your internet connection.' : 'The app closes, updates and opens again. Your accounts and settings stay.'}>
      {u.state === 'installing' ? 'Restarting…' : busy ? `Downloading ${u.percent}%` : u.state === 'failed' ? 'Update failed. Try again' : `Update to ${u.version}`}
    </button>
  );
}

/** For the Settings page: looks for a newer version when asked, and says what came of it. */
export function UpdateCheck() {
  const { desktop, u, check } = useUpdate();
  if (!desktop) return null;
  if (u?.version) return <div><Update /></div>;
  return <CheckButton busy={check.isPending} result={check.isError || (check.data && !check.data.checked) ? 'failed' : check.data ? 'none' : null} onCheck={() => check.mutate()} />;
}

export function CheckButton({ busy, result, onCheck }: { busy: boolean; result: 'none' | 'failed' | null; onCheck: () => void }) {
  // Not disabled while busy: on a TV that would lose the remote's place.
  return (
    <>
      <div><button type="button" aria-busy={busy} onClick={() => { if (!busy) onCheck(); }}>{busy ? 'Checking…' : 'Check for updates'}</button></div>
      <p role="status" className="muted">
        {!busy && (result === 'none' ? 'You have the newest version.' : result === 'failed' ? 'Could not check. See if this device is online, then try again.' : '')}
      </p>
    </>
  );
}
