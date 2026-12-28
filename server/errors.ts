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
