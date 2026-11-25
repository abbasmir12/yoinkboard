// P2: both sides derive matching, distinct direction keys. P3: a wrong hub key fails before HS3.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  InitiatorHandshake,
  PROTOCOL_VERSION,
  ResponderHandshake,
  publicKeyFromSecret,
  toHex,
  type AuthPayload,
  type KeyPair,
} from '../src/index.js';
import { distinctKeyPairs } from './arbitraries.js';

const auth: AuthPayload = { v: PROTOCOL_VERSION, mode: 'resume' };
const info = { v: PROTOCOL_VERSION, hubName: 'Laptop' };

function run(phone: KeyPair, hub: KeyPair, hubKeySeenByPhone: Uint8Array, eph?: [KeyPair, KeyPair]) {
  const i = new InitiatorHandshake(phone, hubKeySeenByPhone, eph?.[0]);
  const r = new ResponderHandshake(hub, eph?.[1]);
  const hs1 = i.writeHs1();
  expect(r.readHs1(hs1).ok).toBe(true);
  const hs2 = r.writeHs2(info);
  const read2 = i.readHs2(hs2);
  if (!read2.ok) return { ok: false as const, hs1, hs2 };
  const hs3 = i.writeHs3(auth);
  const read3 = r.readHs3(hs3);
  return { ok: true as const, i, r, read2, read3, hs1, hs2, hs3 };
}

describe('handshake', () => {
  it('P2: equal keys on both sides, send != receive, phone identity and auth delivered (Req 2.1, 2.7)', () => {
    fc.assert(
      fc.property(distinctKeyPairs(2), ([phone, hub]) => {
        const out = run(phone!, hub!, hub!.publicKey);
        expect(out.ok).toBe(true);
        if (!out.ok) return;
        expect(out.read3.ok).toBe(true);
        if (!out.read3.ok) return;
        expect(toHex(out.read3.value.phonePublicKey)).toBe(toHex(phone!.publicKey));
        expect(out.read3.value.auth).toEqual(auth);
        const pk = out.i.split();
        const hk = out.r.split();
        expect(toHex(pk.send)).toBe(toHex(hk.receive));
        expect(toHex(pk.receive)).toBe(toHex(hk.send));
        expect(toHex(pk.send)).not.toBe(toHex(pk.receive));
        expect(toHex(out.i.handshakeHash)).toBe(toHex(out.r.handshakeHash));
      }),
    );
  });

  it('P3: when the phone expects a different hub key (MITM), HS2 fails and no HS3 is produced (Req 2.3)', () => {
    fc.assert(
      fc.property(distinctKeyPairs(3), ([phone, realHub, attacker]) => {
        // The phone scanned realHub's QR, but the attacker answers the connection.
        const out = run(phone!, attacker!, realHub!.publicKey);
        expect(out.ok).toBe(false);
      }),
    );
  });

  it('a phone that does not hold the secret for its claimed key fails at HS3 (Req 2.4/2.5)', () => {
    fc.assert(
      fc.property(distinctKeyPairs(3), ([phone, hub, victim]) => {
        // Attacker claims victim's public key but only has its own secret.
        const forged: KeyPair = { secretKey: phone!.secretKey, publicKey: victim!.publicKey };
        const out = run(forged, hub!, hub!.publicKey);
        expect(out.ok).toBe(true);
        if (out.ok) expect(out.read3.ok).toBe(false);
      }),
    );
  });

  it('any single-bit flip in HS2 or HS3 breaks the handshake', () => {
    fc.assert(
      fc.property(distinctKeyPairs(4), fc.nat(), fc.integer({ min: 0, max: 7 }), fc.boolean(), ([phone, hub, e1, e2], pos, bit, flipHs2) => {
        const i = new InitiatorHandshake(phone!, hub!.publicKey, e1!);
        const r = new ResponderHandshake(hub!, e2!);
        r.readHs1(i.writeHs1());
        const hs2 = r.writeHs2(info);
        if (flipHs2) {
          const bad = hs2.slice();
          const p = 1 + (pos % (bad.length - 1));
          bad[p]! ^= 1 << bit;
          expect(i.readHs2(bad).ok).toBe(false);
        } else {
          expect(i.readHs2(hs2).ok).toBe(true);
          const bad = i.writeHs3(auth).slice();
          const p = 1 + (pos % (bad.length - 1));
          bad[p]! ^= 1 << bit;
          expect(r.readHs3(bad).ok).toBe(false);
        }
      }),
    );
  });

  it('fixed vector: deterministic keys give a stable transcript (guards accidental wire changes)', () => {
    const kp = (b: number): KeyPair => {
      const secretKey = new Uint8Array(32).fill(b);
      return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
    };
    const out = run(kp(1), kp(2), kp(2).publicKey, [kp(3), kp(4)]);
    if (!out.ok) throw new Error('fixed handshake failed');
    expect({
      hs1: toHex(out.hs1),
      hs2: toHex(out.hs2),
      hs3: toHex(out.hs3),
      h: toHex(out.i.handshakeHash),
    }).toMatchSnapshot();
  });

  it('rejects out-of-order and malformed frames without throwing', () => {
    const [phone, hub] = [1, 2].map((b) => {
      const secretKey = new Uint8Array(32).fill(b);
      return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
    });
    const r = new ResponderHandshake(hub!);
    expect(r.readHs3(new Uint8Array(100)).ok).toBe(false);
    const r2 = new ResponderHandshake(hub!);
    expect(r2.readHs1(new Uint8Array(10)).ok).toBe(false);
    const i = new InitiatorHandshake(phone!, hub!.publicKey);
    expect(i.readHs2(new Uint8Array(80)).ok).toBe(false);
  });
});
