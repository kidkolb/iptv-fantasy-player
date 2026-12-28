import { QueryClient, useQuery } from '@tanstack/react-query';
import type { Account, ApiErrorBody, ErrorCode, SessionInfo } from '../../shared/types.ts';

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';
  constructor(code: ErrorCode | 'offline', message: string) {
    super(message);
    this.code = code;
  }
}

/** Turns a failed response into an ApiError carrying the server's user-facing message. */
export async function errorFrom(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => null) as ApiErrorBody | null;
  return body?.error
    ? new ApiError(body.error.code, body.error.message)
    : new ApiError('internal', 'The server could not be reached. Try again in a moment.');
}

type Local = (method: string, path: string, body: unknown) => Promise<unknown>;
let local: Local | null = null;
/** The TV app answers requests on the device; there is no server. */
export const useLocal = (backend: Local) => { local = backend; };

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  if (local) {
    return local(init.method ?? 'GET', path, init.body).catch((err: Partial<ApiError>) => {
      throw err.code ? new ApiError(err.code, err.message!) : new ApiError('internal', 'Something went wrong in the app.');
    }) as Promise<T>;
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      signal: init.signal,
      headers: {
        'x-requested-with': 'iptv-player',
        ...(init.body !== undefined && { 'content-type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError('offline', 'No connection to the server. Check your network and try again.');
  }
  if (!res.ok) {
    const error = await errorFrom(res);
    if (error.code === 'unauthenticated') void queryClient.invalidateQueries({ queryKey: ['session'] });
    throw error;
  }
  return res.json() as Promise<T>;
}

const RETRYABLE = new Set<string>(['offline', 'internal', 'provider_timeout', 'provider_unreachable']);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 15 * 60_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => count < 1 && err instanceof ApiError && RETRYABLE.has(err.code),
    },
  },
});

export const useSession = () =>
  useQuery({ queryKey: ['session'], queryFn: () => api<SessionInfo>('/session'), staleTime: Infinity });

export const useAccounts = () =>
  useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('/accounts') });

/** Signing in or out must not leave another user's data in memory. */
export function setSession(session: SessionInfo) {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
  queryClient.setQueryData(['session'], session);
}
