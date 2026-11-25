// P1: pairing URI round-trip and strict rejection (Req 1.3, 1.4).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, decodePairingUri, encodePairingUri, type PairingPayload } from '../src/index.js';
import { bytesOf, hubName } from './arbitraries.js';

const payload: fc.Arbitrary<PairingPayload> = fc.record({
  v: fc.constant(PROTOCOL_VERSION),
  host: fc.oneof(fc.ipV4(), fc.domain()),
  port: fc.integer({ min: 1, max: 65_535 }),
  hubPublicKey: bytesOf(32),
  token: bytesOf(16),
  hubName,
  expiresAt: fc.integer({ min: 0, max: 999_999_999_999_999 }),
});

const KEYS = ['v', 'h', 'p', 'k', 't', 'n', 'x'];

function setParam(uri: string, key: string, value: string | null): string {
  const [prefix, query] = uri.split('?') as [string, string];
  const parts = query.split('&').filter((p) => value !== null || !p.startsWith(`${key}=`));
  return `${prefix}?${parts.map((p) => (p.startsWith(`${key}=`) ? `${key}=${value}` : p)).join('&')}`;
}

describe('pairing URI', () => {
  it('P1a: decode(encode(p)) = p', () => {
    fc.assert(
      fc.property(payload, (p) => {
        const r = decodePairingUri(encodePairingUri(p));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value).toEqual(p);
      }),
    );
  });

  it('P1b: removing any parameter is rejected', () => {
    fc.assert(
      fc.property(payload, fc.constantFrom(...KEYS), (p, key) => {
        expect(decodePairingUri(setParam(encodePairingUri(p), key, null)).ok).toBe(false);
      }),
    );
  });

  it('P1c: a key or token of the wrong length is rejected', () => {
    fc.assert(
      fc.property(payload, fc.integer({ min: 0, max: 48 }), fc.constantFrom('k', 't'), (p, len, key) => {
        const want = key === 'k' ? 32 : 16;
        fc.pre(len !== want);
        const bad = encodePairingUri({ ...p, [key === 'k' ? 'hubPublicKey' : 'token']: new Uint8Array(len) });
        expect(decodePairingUri(bad).ok).toBe(false);
      }),
    );
  });

  it('P1d: duplicate or unknown parameters are rejected', () => {
    fc.assert(
      fc.property(payload, fc.constantFrom(...KEYS, 'evil'), (p, key) => {
        expect(decodePairingUri(`${encodePairingUri(p)}&${key}=1`).ok).toBe(false);
      }),
    );
  });

  it('rejects other major versions with unsupported_version', () => {
    const uri = encodePairingUri({ v: PROTOCOL_VERSION + 1, host: '10.0.0.2', port: 4000, hubPublicKey: new Uint8Array(32), token: new Uint8Array(16), hubName: 'x', expiresAt: 1 });
    const r = decodePairingUri(uri);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('unsupported_version');
  });

  it('never throws on arbitrary strings', () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (s) => void decodePairingUri(`crossboard://pair?${s}`)));
  });
});
