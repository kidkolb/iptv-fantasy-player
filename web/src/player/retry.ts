import type { Failure } from './attach.ts';

export const MAX_ATTEMPTS = 3;

/** Asking again cannot fix these, though another source may. */
const PERMANENT = new Set(['unsupported', 'provider_not_found', 'provider_auth', 'provider_blocked_address', 'credentials_unreadable', 'not_found', 'unauthenticated']);

export type Decision =
  | { action: 'give-up' }
  | { action: 'retry'; source: number; delayMs: number; newLinks: boolean };

/**
 * Chooses what to do after a failure. `attempt` counts tries since the stream last played steadily
 * (`wasStable`): a source that worked is tried again first, one that never did makes way for the next.
 */
export function decide(f: Failure, s: { attempt: number; source: number; sourceCount: number; wasStable: boolean }): Decision {
  if (s.attempt >= MAX_ATTEMPTS) return { action: 'give-up' };
  if (PERMANENT.has(f.code)) {
    return s.source + 1 < s.sourceCount
      ? { action: 'retry', source: s.source + 1, delayMs: 0, newLinks: false }
      : { action: 'give-up' };
  }
  const source = s.wasStable ? s.source : (s.source + 1) % Math.max(1, s.sourceCount);
  // The pause also lets the provider release the connection of the previous attempt.
  return { action: 'retry', source, delayMs: 1000 * 2 ** (s.attempt - 1), newLinks: f.code === 'link_expired' };
}
