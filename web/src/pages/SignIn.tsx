import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { SessionInfo } from '../../../shared/types.ts';
import { api, setSession } from '../api.ts';

export function SignIn({ registrationOpen }: { registrationOpen: boolean }) {
  const [registering, setRegistering] = useState(registrationOpen);
  const submit = useMutation({
    mutationFn: (body: object) => api<SessionInfo>(registering ? '/register' : '/login', { method: 'POST', body }),
    onSuccess: setSession,
  });
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit.mutate(Object.fromEntries(new FormData(e.currentTarget)));
  };

  return (
    <main className="sign-in">
      <h1>{registering ? 'Create your sign-in' : 'Sign in'}</h1>
      <p>{registering
        ? 'This protects your player on this server. It is separate from the login your TV provider gave you.'
        : 'Use the sign-in you created for this player, not your TV provider login.'}</p>
      <form onSubmit={onSubmit}>
        <label>Username
          <input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} />
        </label>
        <label>Password
          <input name="password" type="password" required minLength={registering ? 10 : undefined} maxLength={200}
            autoComplete={registering ? 'new-password' : 'current-password'} aria-describedby={registering ? 'pw-hint' : undefined} />
          {registering && <small id="pw-hint">At least 10 characters.</small>}
        </label>
        {submit.isError && <p className="form-error" role="alert">{submit.error.message}</p>}
        <button className="primary" disabled={submit.isPending}>
          {submit.isPending ? 'Please wait…' : registering ? 'Create sign-in' : 'Sign in'}
        </button>
      </form>
      {registrationOpen && (
        <button type="button" className="link" onClick={() => { submit.reset(); setRegistering(!registering); }}>
          {registering ? 'I already have a sign-in' : 'Create a sign-in'}
        </button>
      )}
    </main>
  );
}
