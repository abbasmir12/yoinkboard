// One active pairing token at a time: issuing a new QR invalidates the previous one.
import { LIMITS, ctEqual, fromB64url, randomBytes } from '@crossboard/protocol';

export interface IssuedToken {
  readonly token: Uint8Array;
  readonly expiresAt: number;
}

export class PairingTokens {
  private active: IssuedToken | null = null;

  issue(now: number, token: Uint8Array = randomBytes(16)): IssuedToken {
    if (token.length !== 16) throw new RangeError('token must be 16 bytes');
    this.active = { token: token.slice(), expiresAt: now + LIMITS.pairingTokenTtlMs };
    return this.active;
  }

  /** Single use: a successful consume clears the token (Req 1.2). Constant-time compare (Req 2.4). */
  consume(tokenB64url: string, now: number): boolean {
    const presented = fromB64url(tokenB64url);
    const active = this.active;
    if (!active || !presented) return false;
    if (now >= active.expiresAt) {
      this.active = null;
      return false;
    }
    if (!ctEqual(active.token, presented)) return false;
    this.active = null;
    return true;
  }

  get current(): IssuedToken | null {
    return this.active;
  }

  revoke(): void {
    this.active = null;
  }
}
