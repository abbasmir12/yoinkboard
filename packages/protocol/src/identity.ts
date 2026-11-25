import { sha256 } from '@noble/hashes/sha2.js';
import { toHex } from './bytes.js';

/** Stable device id: first 8 bytes of SHA-256(static public key), hex. */
export function deviceIdFromPublicKey(publicKey: Uint8Array): string {
  return toHex(sha256(publicKey).subarray(0, 8));
}
