import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useContext, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { APP_VERSION } from '../../../shared/edition.ts';
import type { Account, AccountStatus, SessionInfo } from '../../../shared/types.ts';
import { api, setSession, useAccounts, useSession } from '../api.ts';
import { Donate } from '../components/Donate.tsx';
import { WatchSettings } from '../components/WatchSettings.tsx';
import { setBackdrop, useBackdrop, type Backdrop } from '../galaxy.ts';
import { loadSmooth, saveSmooth } from '../player/cushion.ts';
import { feed } from '../sky/hole.ts';
import { Updates } from '../updates.ts';
import { invite, setVisitors, visitorsOn } from '../visitors.ts';
import { TV } from '../tv/mode.ts';
import { ErrorNotice, Loading } from '../components/ui.tsx';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function Settings() {
  const accounts = useAccounts();
  const desktop = useSession().data?.desktop;
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (accounts.isPending) return <main className="page narrow"><Loading label="Loading accounts…" /></main>;
  if (accounts.isError) return <main className="page narrow"><ErrorNotice error={accounts.error} retry={() => void accounts.refetch()} /></main>;
  const demo = accounts.data.some((a) => a.demo);
  const none = accounts.data.length === 0;

  return (
    <main className="page narrow">
      <h1>{none ? 'Add your IPTV account' : 'Settings'}</h1>
      {!none && <Version />}
      {!none && <h2>Accounts</h2>}
      {none && <p>Enter the server address, username and password from your provider. This player does not include any channels of its own.</p>}
      <ul className="accounts">
        {accounts.data.map((a) => (
          <li key={a.id}>
            {editing === a.id
              ? <AccountForm account={a} onDone={() => setEditing(null)} />
              : <AccountRow account={a} onEdit={() => setEditing(a.id)} />}
          </li>
        ))}
      </ul>
      {none || adding
        ? <AccountForm onDone={none ? undefined : () => setAdding(false)} />
        : <button type="button" onClick={() => setAdding(true)}>Add account</button>}
      {desktop && !TV && !demo && <TryDemo />}
      <Playback />
      <Appearance />
      <WatchSettings title="Fantasy on screen" />
      <p><Link to="/fantasy">Link your ESPN league or choose players</Link></p>
      {!desktop && <SignInSettings />}
      {none && <Version />}
      {!none && <Donate />}
      <p className="muted"><Link to="/about">About, privacy and terms</Link></p>
    </main>
  );
}

function Version() {
  return (
    <section className="appearance">
      <h2>App version</h2>
      <p>IPTV Player {APP_VERSION}</p>
      {useContext(Updates).settings}
    </section>
  );
}

function Playback() {
  const [smooth, setSmooth] = useState(loadSmooth);
  return (
    <section className="appearance">
      <h2>Playback</h2>
      <label className="check">
        <input type="checkbox" checked={smooth} onChange={(e) => { saveSmooth(e.target.checked); setSmooth(e.target.checked); }} />
        <span>Smoother playback<br /><small>Waits up to about 15 seconds before starting, so weak streams stop less often.</small></span>
      </label>
    </section>
  );
}

const BACKDROPS: [Backdrop, string, string?][] = [
  ['galaxy', 'Galaxy', 'With a black hole that swallows it all in 15 minutes. Then it starts over.'],
  ['battle', 'WW2 battle', 'Clumsy soldiers on the beach, in tanks, in the air and in the trenches.'],
  ['off', 'None'],
];

function Appearance() {
  const back = useBackdrop();
  const [visitors, setShown] = useState(visitorsOn);
  return (
    <section className="appearance">
      <h2>Appearance</h2>
      <div role="radiogroup" aria-labelledby="backdrop" className="backdrops">
        <strong id="backdrop">Background</strong>
        {BACKDROPS.map(([key, name, about]) => (
          <label key={key} className="check">
            <input type="radio" name="backdrop" checked={back === key} onChange={() => setBackdrop(key)} />
            <span>{name}{about && <><br /><small>{about}</small></>}</span>
          </label>
        ))}
        <small>It holds still while a video plays, so playback stays smooth.</small>
      </div>
          <label className="check">
            <input type="checkbox" checked={visitors} onChange={(e) => { setVisitors(e.target.checked); setShown(e.target.checked); }} />
            <span>Surprise visitors<br /><small>Every three to five minutes, but never over full-screen video. {TV ? 'Press any button' : 'Click or press any key'} to send Bigfoot away.</small></span>
          </label>
          <div className="actions">
            <button type="button" onClick={() => void invite('bigfoot', true)}>Call Bigfoot</button>
            {back === 'battle' && <button type="button" onClick={() => void invite('intruder')}>Summon the intruder</button>}
            {back === 'galaxy' && <button type="button" onClick={() => void invite('duel')}>Start a duel</button>}
            {back === 'galaxy' && <button type="button" onClick={() => feed()}>Feed the black hole</button>}
          </div>
    </section>
  );
}

/** Lets anyone see how the player works before adding a subscription. */
function TryDemo() {
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: () => api('/accounts/demo', { method: 'POST', body: {} }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['accounts'] }),
  });
  return (
    <section className="try-demo">
      <h2>No subscription at hand?</h2>
      <p>Look around with a demo account. It plays test videos that come with the app, and you can remove it at any time.</p>
      <div><button type="button" disabled={add.isPending} onClick={() => add.mutate()}>Add demo account</button></div>
      {add.isError && <p className="form-error" role="alert">{add.error.message}</p>}
    </section>
  );
}

function AccountRow({ account: a, onEdit }: { account: Account; onEdit: () => void }) {
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const status = useQuery({
    queryKey: ['status', a.id],
    queryFn: ({ signal }) => api<AccountStatus>(`/accounts/${a.id}/status`, { signal }),
    staleTime: 60_000,
  });
  const remove = useMutation({
    mutationFn: () => api(`/accounts/${a.id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['accounts'] }),
  });
  const s = status.data;
  const active = s && /^active$/i.test(s.status);

  return (
    <article className="account">
      <div>
        <h2><Link to={`/a/${a.id}/live`}>{a.name}</Link></h2>
        <p className="muted">{a.demo ? 'Test videos that come with the app' : `${a.serverUrl.replace(/^https?:\/\//, '')}, user ${a.usernameHint}`}</p>
        {status.isPending && <p className="muted">Checking subscription…</p>}
        {status.isError && <p className="form-error">{status.error.message}</p>}
        {s && (
          <p className={active ? 'muted' : 'form-error'}>
            {s.status}{s.trial && ' (trial)'}
            {s.expiresAt && `, ${s.expiresAt > Date.now() ? 'expires' : 'expired'} ${date.format(s.expiresAt)}`}
            {s.maxConnections ? `, ${s.activeConnections ?? 0} of ${s.maxConnections} connections in use` : ''}
          </p>
        )}
      </div>
      <div className="actions">
        {confirming ? (
          <>
            <button type="button" className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove account</button>
            <button type="button" autoFocus onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <>
            {!a.demo && <button type="button" onClick={onEdit} aria-label={`Edit ${a.name}`}>Edit</button>}
            <button type="button" onClick={() => setConfirming(true)} aria-label={`Remove ${a.name}`}>Remove</button>
          </>
        )}
      </div>
      {remove.isError && <p className="form-error" role="alert">{remove.error.message}</p>}
    </article>
  );
}

function AccountForm({ account, onDone }: { account?: Account; onDone?: () => void }) {
  const client = useQueryClient();
  const desktop = useSession().data?.desktop;
  const [server, setServer] = useState(account?.serverUrl ?? '');
  const save = useMutation({
    mutationFn: (body: object) => api<{ id: string }>(account ? `/accounts/${account.id}` : '/accounts', { method: account ? 'PUT' : 'POST', body }),
    onSuccess: async ({ id }) => {
      for (const key of ['catalog', 'epg', 'item', 'status']) client.removeQueries({ queryKey: [key, id] });
      await client.invalidateQueries({ queryKey: ['accounts'] });
      onDone?.();
    },
  });
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { authorised, ...rest } = Object.fromEntries(new FormData(e.currentTarget));
    save.mutate(account ? rest : { ...rest, authorised: authorised === 'on' });
  };
  const moved = !!account && server.trim() !== account.serverUrl;
  const needLogin = !account || moved;
  const plain = server.trim() !== '' && !/^https:/i.test(server.trim());

  return (
    <form onSubmit={onSubmit} aria-label={account ? `Edit ${account.name}` : 'Add account'}>
      <label>Name
        <input name="name" required maxLength={60} defaultValue={account?.name} placeholder="Living room" />
      </label>
      <label>Server address
        <input name="serverUrl" required maxLength={500} inputMode="url" autoCapitalize="none" spellCheck={false}
          placeholder="https://example.com:8080" value={server} onChange={(e) => setServer(e.target.value)} aria-describedby="server-hint" />
        <small id="server-hint">
          {plain ? 'Without https, your provider login travels unencrypted between this server and the provider. Use https if your provider offers it.' : 'From your provider.'}
        </small>
      </label>
      <div className="pair">
        <label>Provider username
          <input name="username" required={needLogin} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false}
            placeholder={needLogin ? '' : 'Unchanged'} />
        </label>
        <label>Provider password
          <input name="password" type="password" required={needLogin} maxLength={200} autoComplete="off" placeholder={needLogin ? '' : 'Unchanged'} />
        </label>
      </div>
      {!account && (
        <label className="check">
          <input type="checkbox" name="authorised" required />
          I am authorised to use this subscription and its content.
        </label>
      )}
      <small>
        Your login is encrypted on this {TV ? 'TV' : desktop ? 'PC' : 'server'} and sent only to the address above. <Link to="/about">Privacy policy</Link>
      </small>
      {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
      <div className="actions">
        <button className="primary" disabled={save.isPending}>{save.isPending ? 'Checking with provider…' : account ? 'Save changes' : 'Add account'}</button>
        {onDone && <button type="button" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  );
}

function SignInSettings() {
  const change = useMutation({
    mutationFn: (body: object) => api<SessionInfo>('/password', { method: 'POST', body }),
  });
  const signOut = useMutation({
    mutationFn: () => api<SessionInfo>('/logout', { method: 'POST' }),
    onSuccess: setSession,
  });
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    change.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() });
  };
  return (
    <section className="security">
      <h2>Your sign-in</h2>
      <details>
        <summary>Change password</summary>
        <form onSubmit={onSubmit}>
          <label>Current password<input name="current" type="password" required autoComplete="current-password" /></label>
          <label>New password<input name="next" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
            <small>At least 10 characters. Changing it signs out your other devices.</small>
          </label>
          {change.isError && <p className="form-error" role="alert">{change.error.message}</p>}
          {change.isSuccess && <p role="status">Password changed.</p>}
          <button disabled={change.isPending}>Change password</button>
        </form>
      </details>
      <button type="button" disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</button>
      {signOut.isError && <p className="form-error" role="alert">{signOut.error.message}</p>}
    </section>
  );
}
