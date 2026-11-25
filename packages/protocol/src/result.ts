import type { ErrorCode } from './constants.js';

/** Error from decoding or validating untrusted input. `message` never contains content bytes. */
export interface ProtocolError {
  readonly code: ErrorCode;
  readonly message: string;
}

export type Result<T, E = ProtocolError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = (code: ErrorCode, message: string): Result<never> => ({
  ok: false,
  error: { code, message },
});
