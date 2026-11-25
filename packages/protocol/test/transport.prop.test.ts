// P4 round-trip, P5 tamper detection, P6 replay/drop/reorder detection (Req 3).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, MAX_TRANSPORT_PLAINTEXT, TransportReceiver, TransportSender } from '../src/index.js';
import { bytesOf } from './arbitraries.js';

const plaintexts = fc.array(fc.uint8Array({ maxLength: 2048 }), { minLength: 1, maxLength: 12 });

describe('transport', () => {
  it('P4: every frame in a sequence decrypts to its plaintext (Req 3.4)', () => {
    fc.assert(
      fc.property(bytesOf(32), plaintexts, (key, pts) => {
        const tx = new TransportSender(key);
        const rx = new TransportReceiver(key);
        for (const pt of pts) {
          const r = rx.open(tx.seal(pt));
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.value).toEqual(pt);
        }
      }),
    );
  });

  it('P4b: maximum-size plaintext round-trips', () => {
    const key = new Uint8Array(32).fill(7);
    const pt = new Uint8Array(MAX_TRANSPORT_PLAINTEXT).map((_, i) => i & 0xff);
    const frame = new TransportSender(key).seal(pt);
    expect(frame.length).toBeLessThanOrEqual(LIMITS.maxFrameBytes);
    const r = new TransportReceiver(key).open(frame);
    expect(r.ok && r.value).toEqual(pt);
  });

  it('P5: flipping any single bit of any frame is detected (Req 3.3)', () => {
    fc.assert(
      fc.property(bytesOf(32), plaintexts, fc.nat(), fc.nat(), fc.integer({ min: 0, max: 7 }), (key, pts, which, pos, bit) => {
        const tx = new TransportSender(key);
        const rx = new TransportReceiver(key);
        const frames = pts.map((p) => tx.seal(p));
        const target = which % frames.length;
        for (let f = 0; f < target; f++) expect(rx.open(frames[f]!).ok).toBe(true);
        const bad = frames[target]!.slice();
        bad[pos % bad.length]! ^= 1 << bit;
        expect(rx.open(bad).ok).toBe(false);
      }),
    );
  });

  it('P6: replayed, dropped or swapped frames are rejected, and the receiver stays failed (Req 3.2)', () => {
    fc.assert(
      fc.property(
        bytesOf(32),
        fc.array(fc.uint8Array({ maxLength: 64 }), { minLength: 3, maxLength: 10 }),
        fc.constantFrom('replay', 'drop', 'swap'),
        fc.nat(),
        (key, pts, attack, at) => {
          const tx = new TransportSender(key);
          const rx = new TransportReceiver(key);
          const frames = pts.map((p) => tx.seal(p));
          const k = 1 + (at % (frames.length - 2)); // 1..len-2
          for (let f = 0; f < k; f++) expect(rx.open(frames[f]!).ok).toBe(true);
          const next = attack === 'replay' ? frames[k - 1]! : attack === 'drop' ? frames[k + 1]! : frames[k + 1]!;
          expect(rx.open(next).ok).toBe(false);
          // Even the genuinely expected frame is refused afterwards: caller must reconnect.
          expect(rx.open(frames[k]!).ok).toBe(false);
        },
      ),
    );
  });

  it('a different key cannot open frames', () => {
    fc.assert(
      fc.property(bytesOf(32), bytesOf(32), fc.uint8Array({ maxLength: 256 }), (k1, k2, pt) => {
        fc.pre(k1.some((b, i) => b !== k2[i]));
        expect(new TransportReceiver(k2).open(new TransportSender(k1).seal(pt)).ok).toBe(false);
      }),
    );
  });

  it('oversized frames are rejected before decryption (Req 3.5)', () => {
    const r = new TransportReceiver(new Uint8Array(32)).open(new Uint8Array(LIMITS.maxFrameBytes + 1));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('too_large');
  });
});
