// M1–M3 from .kiro/specs/agent-bridge/design.md
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generateKeyPair, publicKeyFromSecret, LIMITS } from '@crossboard/protocol';
import { Hub, pairDevice, emptyRegistry, type Registry, type SlotMeta } from '@crossboard/hub';
import { buildItemResult, checkRequest, selectSlot, type ItemContent } from '../src/core/agent-bridge.js';

// Synthetic secrets only (privacy steering). Joined with newlines so neighbouring text can't merge into them.
const SECRETS = [
  '4111 1111 1111 1111',
  'sk-or-v1-0123456789abcdefABCDEF0123456789',
  'ghp_0123456789abcdefghijABCDEFGHIJ0123456789',
  'AKIAABCDEFGHIJKLMNOP',
  '-----BEGIN PRIVATE KEY-----',
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36P',
  'password: hunter2hunter2',
  'Your verification code is 482913',
];

const slot = (over: Partial<SlotMeta> = {}): SlotMeta => ({
  deviceId: '0123456789abcdef',
  itemId: '0'.repeat(32),
  kind: 'text',
  mime: 'text/plain',
  size: 10,
  source: 'fake',
  sensitive: false,
  createdAt: 0,
  receivedAt: 1000,
  ...over,
});
const phone = { number: 1, name: 'Test phone' };
const IMAGE = { mime: 'image/jpeg' as const, base64: 'SU1BR0UtQllURVMtU0VOVElORUw=' };

describe('agent bridge core', () => {
  it('M1: planted secrets or the phone sensitive flag never leave in the result', () => {
    fc.assert(
      fc.property(fc.string(), fc.constantFrom(...SECRETS), fc.string(), fc.boolean(), (pre, secret, post, asImage) => {
        const text = `${pre}\n${secret}\n${post}`;
        const content: ItemContent = asImage ? { kind: 'image', ocrText: text, image: IMAGE } : { kind: 'text', text };
        const r = buildItemResult({ slot: slot({ kind: asImage ? 'image' : 'text' }), phone, now: 2000, content });
        expect(r.ok).toBe(false);
        const json = JSON.stringify(r);
        expect(json).not.toContain(JSON.stringify(secret).slice(1, -1));
        expect(json).not.toContain(IMAGE.base64);
        expect(r).not.toHaveProperty('text');
        expect(r).not.toHaveProperty('ocrText');
      }),
    );
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (text, asImage) => {
        const content: ItemContent = asImage ? { kind: 'image', ocrText: text, image: IMAGE } : { kind: 'text', text };
        const r = buildItemResult({ slot: slot({ sensitive: true, kind: asImage ? 'image' : 'text' }), phone, now: 2000, content });
        expect(r).toMatchObject({ ok: false, reason: 'blocked' });
        expect(JSON.stringify(r)).not.toContain(IMAGE.base64);
      }),
    );
    // An image whose OCR failed is never returned (Req 4.2).
    const r = buildItemResult({ slot: slot({ kind: 'image' }), phone, now: 2000, content: { kind: 'image', ocrText: null, image: IMAGE } });
    expect(r).toMatchObject({ ok: false, reason: 'unchecked' });
    expect(JSON.stringify(r)).not.toContain(IMAGE.base64);
  });

  it('M1a: refusal names the category with the right article', () => {
    const r = buildItemResult({ slot: slot(), phone, now: 2000, content: { kind: 'text', text: SECRETS[1]! } });
    expect(r).toMatchObject({ ok: false, message: 'The text from phone 1 looks like it contains an API key, so Yoinkboard kept it on the laptop.' });
  });

  it('M1b: clean items pass through unchanged', () => {
    const r = buildItemResult({ slot: slot(), phone, now: 4000, content: { kind: 'text', text: 'TypeError: x is undefined' } });
    expect(r).toMatchObject({ ok: true, text: 'TypeError: x is undefined', phone, item: { kind: 'text', ageSec: 3 } });
  });

  it('M2: selection returns only paired phones; by number exactly that slot; otherwise the newest', () => {
    const scenario = fc.record({
      paired: fc.uniqueArray(fc.integer({ min: 1, max: 30 }), { maxLength: LIMITS.maxDevices }),
      owners: fc.uniqueArray(fc.integer({ min: 1, max: 30 }), { maxLength: 12 }),
      times: fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 12, maxLength: 12 }),
      phone: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
      after: fc.option(fc.integer({ min: 0, max: 9 }), { nil: undefined }),
    });
    fc.assert(
      fc.property(scenario, (s) => {
        let reg: Registry = emptyRegistry;
        const ids = new Map<number, string>();
        for (const who of s.paired) {
          const r = pairDevice(reg, publicKeyFromSecret(new Uint8Array(32).fill(who)), `p${who}`, 'm', 0);
          if (!r.ok) throw new Error('setup');
          reg = r.value.registry;
          ids.set(who, r.value.device.deviceId);
        }
        const hub = new Hub({ identity: generateKeyPair(), hubName: 'T', registry: reg });
        s.owners.forEach((who, i) => {
          const deviceId = ids.get(who) ?? who.toString(16).padStart(16, '0'); // unknown owner = stale slot of an unpaired phone
          hub.slots.set({ ...slot({ deviceId, itemId: i.toString(16).padStart(32, '0'), receivedAt: s.times[i]! }), bytes: new Uint8Array(1) });
        });
        const got = selectSlot(hub, s.phone, s.after);
        const fresh = (t: number) => s.after === undefined || t > s.after;
        const candidates = reg.devices.map((d) => hub.slots.get(d.deviceId)).filter((x) => x && fresh(x.receivedAt));
        if (got) expect(reg.devices.some((d) => d.deviceId === got.deviceId)).toBe(true);
        if (s.phone !== undefined) {
          const d = reg.devices.find((x) => x.number === s.phone);
          const want = d ? hub.slots.get(d.deviceId) : undefined;
          expect(got).toBe(want && fresh(want.receivedAt) ? want : undefined);
        } else {
          const newest = Math.max(-1, ...candidates.map((c) => c!.receivedAt));
          if (!candidates.length) expect(got).toBeUndefined();
          else {
            expect(got!.receivedAt).toBe(newest);
            // ties go to the lower pinned number
            const lowest = reg.devices.find((d) => hub.slots.get(d.deviceId)?.receivedAt === newest && fresh(newest))!;
            expect(got!.deviceId).toBe(lowest.deviceId);
          }
        }
      }),
    );
  });

  it('M3: only the exact host, the exact token and no Origin are accepted', () => {
    const port = 51234;
    const token = 'A'.repeat(43);
    const HOST = `127.0.0.1:${port}`;
    const AUTH = `Bearer ${token}`;
    const opt = (good: string, near: string[]) => fc.oneof(fc.constant(good), fc.constantFrom(...near), fc.string(), fc.constant(undefined));
    fc.assert(
      fc.property(
        opt(HOST, ['localhost:51234', '127.0.0.1', '127.0.0.1:51235', 'evil.com:51234', '127.0.0.1:51234.evil.com']),
        opt('', ['http://localhost', 'null', 'https://evil.com']),
        opt(AUTH, [`Bearer ${token}x`, `bearer ${token}`, token, `Bearer ${'B'.repeat(43)}`, 'Bearer ']),
        (host, origin, authorization) => {
          const want = host === HOST && origin === undefined && authorization === AUTH;
          expect(checkRequest({ host, origin, authorization }, { port, token }).ok).toBe(want);
        },
      ),
    );
  });
});
