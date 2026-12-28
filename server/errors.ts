import type { ErrorCode } from '../shared/types.ts';

/** An error whose message is written for the user and is safe to send to the browser. */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what: string) => new AppError(404, 'not_found', `${what} was not found.`);
export const badRequest = (message: string) => new AppError(400, 'bad_request', message);

/** Maps a non-success provider status to a user-facing error. */
export function statusError(status: number): AppError {
  if (status === 401) return new AppError(502, 'provider_auth', 'The provider rejected this login.');
  if (status === 404) return new AppError(404, 'provider_not_found', 'The provider does not have this item right now.');
  if (status >= 500 && status < 600) {
    return new AppError(502, 'provider_unreachable', `The provider had a server error (${status}).`);
  }
  return new AppError(502, 'provider_refused',
    `The provider refused the request (${status}). The subscription may have expired, or its connection limit may be in use.`);
}
