// Noise-XK-style handshake (simplified, NOT audited). See .kiro/specs/protocol-pairing/design.md.
//   HS1  phone → hub : e                      (mixKey DH(e, S_hub))       "es"
//   HS2  hub → phone : e, enc(hubInfo)        (mixKey DH(e_p, e_h))       "ee"
//   HS3  phone → hub : enc(S_phone), enc(auth) (mixKey DH(s_phone, e_h))  "se"
//   split → (phone→hub key, hub→phone key)
import { x25519 } from '@noble/curves/ed25519.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, utf8Decode, utf8Encode, writeU64BE } from './bytes.js';
import { FRAME } from './constants.js';
import {
  AuthPayloadSchema,
  HubInfoSchema,
  type AuthPayload,
  type HubInfo,
} from './messages.js';
import { err, ok, type Result } from './result.js';

export const PROTOCOL_NAME = 'Crossboard_XK_25519_XChaChaPoly_SHA256_v1';
const TAG = 16;
const KEY = 32;

export interface KeyPair {
  readonly secretKey: Uint8Array;
  readonly publicKey: Uint8Array;
}

export interface TransportKeys {
  readonly send: Uint8Array;
  readonly receive: Uint8Array;
}

export function generateKeyPair(): KeyPair {
  const { secretKey, publicKey } = x25519.keygen();
  return { secretKey, publicKey };
}

export function publicKeyFromSecret(secretKey: Uint8Array): Uint8Array {
  return x25519.getPublicKey(secretKey);
}

/** X25519 that refuses low-order / invalid points instead of returning an all-zero secret. */
function dh(secretKey: Uint8Array, publicKey: Uint8Array): Uint8Array | null {
  try {
    const shared = x25519.getSharedSecret(secretKey, publicKey);
    let acc = 0;
    for (const b of shared) acc |= b;
    return acc === 0 ? null : shared;
  } catch {
    return null;
  }
}

function nonceFor(n: number): Uint8Array {
  const nonce = new Uint8Array(24);
  writeU64BE(nonce, 16, n);
  return nonce;
}

/** Noise SymmetricState: chaining key, handshake hash, current cipher key + nonce counter. */
class SymmetricState {
  private ck: Uint8Array;
  private h: Uint8Array;
  private k: Uint8Array | null = null;
  private n = 0;

  constructor() {
    this.h = sha256(utf8Encode(PROTOCOL_NAME));
    this.ck = this.h;
  }

  mixHash(data: Uint8Array): void {
    this.h = sha256(concatBytes(this.h, data));
  }

  mixKey(ikm: Uint8Array): void {
    const out = hkdf(sha256, ikm, this.ck, undefined, 2 * KEY);
    this.ck = out.slice(0, KEY);
    this.k = out.slice(KEY);
    this.n = 0;
  }

  encryptAndHash(plaintext: Uint8Array): Uint8Array {
    if (!this.k) throw new Error('no key');
    const c = xchacha20poly1305(this.k, nonceFor(this.n++), this.h).encrypt(plaintext);
    this.mixHash(c);
    return c;
  }

  decryptAndHash(ciphertext: Uint8Array): Uint8Array | null {
    if (!this.k) return null;
    let p: Uint8Array;
    try {
      p = xchacha20poly1305(this.k, nonceFor(this.n), this.h).decrypt(ciphertext);
    } catch {
      return null;
    }
    this.n++;
    this.mixHash(ciphertext);
    return p;
  }

  split(): [Uint8Array, Uint8Array] {
    const out = hkdf(sha256, new Uint8Array(0), this.ck, undefined, 2 * KEY);
    return [out.slice(0, KEY), out.slice(KEY)];
  }

  /** Handshake hash, exposed for tests/fixed vectors only. */
  get handshakeHash(): Uint8Array {
    return this.h;
  }
}

function parseJson<T>(bytes: Uint8Array, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }): T | null {
  const text = utf8Decode(bytes);
  if (text === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Phone side. Knows the hub's static public key up front (QR code or stored pairing). */
export class InitiatorHandshake {
  private readonly sym = new SymmetricState();
  private ephemeral: KeyPair | null = null;
  private hubEphemeral: Uint8Array | null = null;
  private step: 'start' | 'sentHs1' | 'readHs2' | 'sentHs3' | 'failed' = 'start';

  constructor(
    private readonly staticKey: KeyPair,
    private readonly hubStaticPublicKey: Uint8Array,
    ephemeral?: KeyPair, // injectable for fixed test vectors
  ) {
    this.sym.mixHash(hubStaticPublicKey);
    this.ephemeral = ephemeral ?? null;
  }

  writeHs1(): Uint8Array {
    if (this.step !== 'start') throw new Error('writeHs1 out of order');
    const e = (this.ephemeral ??= generateKeyPair());
    this.sym.mixHash(e.publicKey);
    const es = dh(e.secretKey, this.hubStaticPublicKey);
    if (!es) throw new Error('invalid hub public key');
    this.sym.mixKey(es);
    this.step = 'sentHs1';
    return concatBytes(Uint8Array.of(FRAME.HS1), e.publicKey);
  }

  readHs2(frame: Uint8Array): Result<HubInfo> {
    if (this.step !== 'sentHs1') return this.fail('HS2 out of order');
    if (frame.length < 1 + KEY + TAG || frame[0] !== FRAME.HS2) return this.fail('malformed HS2');
    const re = frame.slice(1, 1 + KEY);
    this.sym.mixHash(re);
    const ee = dh(this.ephemeral!.secretKey, re);
    if (!ee) return this.fail('invalid hub ephemeral key');
    this.sym.mixKey(ee);
    const plain = this.sym.decryptAndHash(frame.subarray(1 + KEY));
    // Decryption fails when the hub does not hold the expected static key (k depends on "es").
    if (!plain) return this.fail('hub authentication failed');
    const info = parseJson(plain, HubInfoSchema);
    if (!info) return this.fail('bad hub info');
    this.hubEphemeral = re;
    this.step = 'readHs2';
    return ok(info);
  }

  writeHs3(auth: AuthPayload): Uint8Array {
    if (this.step !== 'readHs2') throw new Error('writeHs3 out of order');
    const c1 = this.sym.encryptAndHash(this.staticKey.publicKey);
    const se = dh(this.staticKey.secretKey, this.hubEphemeral!);
    if (!se) throw new Error('invalid hub ephemeral key');
    this.sym.mixKey(se);
    const c2 = this.sym.encryptAndHash(utf8Encode(JSON.stringify(auth)));
    this.step = 'sentHs3';
    return concatBytes(Uint8Array.of(FRAME.HS3), c1, c2);
  }

  split(): TransportKeys {
    if (this.step !== 'sentHs3') throw new Error('split before handshake complete');
    const [phoneToHub, hubToPhone] = this.sym.split();
    return { send: phoneToHub, receive: hubToPhone };
  }

  get handshakeHash(): Uint8Array {
    return this.sym.handshakeHash;
  }

  private fail(message: string): Result<never> {
    this.step = 'failed';
    return err('handshake_failed', message);
  }
}

/** Hub side. */
export class ResponderHandshake {
  private readonly sym = new SymmetricState();
  private ephemeral: KeyPair | null;
  private phoneEphemeral: Uint8Array | null = null;
  private step: 'start' | 'readHs1' | 'sentHs2' | 'readHs3' | 'failed' = 'start';

  constructor(
    private readonly staticKey: KeyPair,
    ephemeral?: KeyPair,
  ) {
    this.sym.mixHash(staticKey.publicKey);
    this.ephemeral = ephemeral ?? null;
  }

  readHs1(frame: Uint8Array): Result<void> {
    if (this.step !== 'start') return this.fail('HS1 out of order');
    if (frame.length !== 1 + KEY || frame[0] !== FRAME.HS1) return this.fail('malformed HS1');
    const re = frame.slice(1);
    this.sym.mixHash(re);
    const es = dh(this.staticKey.secretKey, re);
    if (!es) return this.fail('invalid phone ephemeral key');
    this.sym.mixKey(es);
    this.phoneEphemeral = re;
    this.step = 'readHs1';
    return ok(undefined);
  }

  writeHs2(info: HubInfo): Uint8Array {
    if (this.step !== 'readHs1') throw new Error('writeHs2 out of order');
    const e = (this.ephemeral ??= generateKeyPair());
    this.sym.mixHash(e.publicKey);
    const ee = dh(e.secretKey, this.phoneEphemeral!);
    if (!ee) throw new Error('invalid phone ephemeral key');
    this.sym.mixKey(ee);
    const c = this.sym.encryptAndHash(utf8Encode(JSON.stringify(info)));
    this.step = 'sentHs2';
    return concatBytes(Uint8Array.of(FRAME.HS2), e.publicKey, c);
  }

  readHs3(frame: Uint8Array): Result<{ phonePublicKey: Uint8Array; auth: AuthPayload }> {
    if (this.step !== 'sentHs2') return this.fail('HS3 out of order');
    if (frame.length < 1 + KEY + TAG + TAG || frame[0] !== FRAME.HS3) return this.fail('malformed HS3');
    const phonePublicKey = this.sym.decryptAndHash(frame.subarray(1, 1 + KEY + TAG));
    if (!phonePublicKey || phonePublicKey.length !== KEY) return this.fail('bad phone static key');
    const se = dh(this.ephemeral!.secretKey, phonePublicKey);
    if (!se) return this.fail('invalid phone static key');
    this.sym.mixKey(se);
    // Fails unless the phone holds the secret key for phonePublicKey.
    const plain = this.sym.decryptAndHash(frame.subarray(1 + KEY + TAG));
    if (!plain) return this.fail('phone authentication failed');
    const auth = parseJson(plain, AuthPayloadSchema);
    if (!auth) return this.fail('bad auth payload');
    this.step = 'readHs3';
    return ok({ phonePublicKey, auth });
  }

  split(): TransportKeys {
    if (this.step !== 'readHs3') throw new Error('split before handshake complete');
    const [phoneToHub, hubToPhone] = this.sym.split();
    return { send: hubToPhone, receive: phoneToHub };
  }

  get handshakeHash(): Uint8Array {
    return this.sym.handshakeHash;
  }

  private fail(message: string): Result<never> {
    this.step = 'failed';
    return err('handshake_failed', message);
  }
}
