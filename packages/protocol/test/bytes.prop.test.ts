import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ctEqual, fromB64url, readU64BE, toB64url, utf8Decode, writeU64BE } from '../src/index.js';

describe('bytes', () => {
  it('base64url round-trips and is canonical', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), (b) => {
        const s = toB64url(b);
        expect(s).toMatch(/^[A-Za-z0-9_-]*$/);
        expect(fromB64url(s)).toEqual(b);
      }),
    );
  });

  it('fromB64url rejects non-canonical and invalid strings instead of guessing', () => {
    expect(fromB64url('AQ')).toEqual(Uint8Array.of(1)); // canonical encoding of 0x01
    expect(fromB64url('AB')).toBeNull(); // non-zero trailing bits: would also "decode" to 0x00
    expect(fromB64url('AF')).toBeNull();
    expect(fromB64url('A')).toBeNull();
    expect(fromB64url('AA==')).toBeNull();
    expect(fromB64url('A+B/')).toBeNull();
  });

  it('decoded strings re-encode to themselves', () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'), maxLength: 40 }), (s) => {
        const b = fromB64url(s);
        if (b) expect(toB64url(b)).toBe(s);
      }),
    );
  });

  it('pure-JS utf8Decode agrees with a fatal TextDecoder on arbitrary bytes (Hermes portability)', () => {
    const reference = (b: Uint8Array) => {
      try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b);
      } catch {
        return null;
      }
    };
    const nearUtf8 = fc.oneof(
      fc.uint8Array({ maxLength: 64 }),
      fc.string({ unit: 'binary', maxLength: 40 }).map((s) => new TextEncoder().encode(s)),
      fc.tuple(fc.string({ unit: 'binary', maxLength: 20 }), fc.nat(), fc.integer({ min: 0, max: 255 })).map(([s, p, v]) => {
        const b = new TextEncoder().encode(s);
        if (b.length) b[p % b.length] = v;
        return b;
      }),
    );
    fc.assert(
      fc.property(nearUtf8, (b) => {
        expect(utf8Decode(b)).toBe(reference(b));
      }),
      { numRuns: 2000 },
    );
    for (const bad of [[0xc0, 0x80], [0xe0, 0x80, 0x80], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x82]]) {
      expect(utf8Decode(Uint8Array.from(bad))).toBeNull();
    }
  });

  it('u64 round-trips for safe integers', () => {
    fc.assert(
      fc.property(fc.maxSafeNat(), (n) => {
        const buf = new Uint8Array(8);
        writeU64BE(buf, 0, n);
        expect(readU64BE(buf, 0)).toBe(n);
      }),
    );
  });

  it('ctEqual agrees with element-wise equality', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 20 }), fc.uint8Array({ maxLength: 20 }), (a, b) => {
        const same = a.length === b.length && a.every((x, i) => x === b[i]);
        expect(ctEqual(a, b)).toBe(same);
        expect(ctEqual(a, a.slice())).toBe(true);
      }),
    );
  });
});
