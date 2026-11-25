// Encrypted transport frames: 0x10 || counter u64be || XChaCha20-Poly1305(plaintext), AAD = first 9 bytes.
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { readU64BE, writeU64BE } from './bytes.js';
import { FRAME, LIMITS } from './constants.js';
import { err, ok, type Result } from './result.js';

const HEADER = 9;
const TAG = 16;
export const TRANSPORT_OVERHEAD = HEADER + TAG;
export const MAX_TRANSPORT_PLAINTEXT = LIMITS.maxFrameBytes - TRANSPORT_OVERHEAD;

function nonceFor(counter: number): Uint8Array {
  const nonce = new Uint8Array(24);
  writeU64BE(nonce, 16, counter);
  return nonce;
}

export class TransportSender {
  private counter = 0;
  constructor(private readonly key: Uint8Array) {}

  seal(plaintext: Uint8Array): Uint8Array {
    if (plaintext.length > MAX_TRANSPORT_PLAINTEXT) throw new RangeError('plaintext too large for one frame');
    if (this.counter >= Number.MAX_SAFE_INTEGER) throw new RangeError('counter exhausted; reconnect');
    const frame = new Uint8Array(HEADER + plaintext.length + TAG);
    frame[0] = FRAME.TRANSPORT;
    writeU64BE(frame, 1, this.counter);
    const header = frame.subarray(0, HEADER);
    const ct = xchacha20poly1305(this.key, nonceFor(this.counter), header).encrypt(plaintext);
    frame.set(ct, HEADER);
    this.counter++;
    return frame;
  }
}

/**
 * Strict receiver: the counter must be exactly the next expected value. Replayed, reordered or
 * dropped frames fail. After any failure the receiver stays failed (the caller must close).
 */
export class TransportReceiver {
  private expected = 0;
  private failed = false;
  constructor(private readonly key: Uint8Array) {}

  open(frame: Uint8Array): Result<Uint8Array> {
    if (this.failed) return err('integrity', 'receiver already failed');
    if (frame.length > LIMITS.maxFrameBytes) return this.fail('too_large', 'frame too large');
    if (frame.length < TRANSPORT_OVERHEAD || frame[0] !== FRAME.TRANSPORT) return this.fail('bad_message', 'malformed frame');
    const counter = readU64BE(frame, 1);
    if (counter !== this.expected) return this.fail('integrity', 'unexpected frame counter');
    let plaintext: Uint8Array;
    try {
      plaintext = xchacha20poly1305(this.key, nonceFor(counter), frame.subarray(0, HEADER)).decrypt(frame.subarray(HEADER));
    } catch {
      return this.fail('integrity', 'authentication failed');
    }
    this.expected++;
    return ok(plaintext);
  }

  private fail(code: 'integrity' | 'too_large' | 'bad_message', message: string): Result<never> {
    this.failed = true;
    return err(code, message);
  }
}
