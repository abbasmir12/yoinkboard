// P13 and pairing/session edge cases: real PhonePeer ↔ real HubPeer, in memory.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, generateKeyPair, planItem, utf8Encode, type ItemMeta } from '@crossboard/protocol';
import { Hub } from '../src/index.js';
import { connect, pairPhone } from './link.js';

function newHub(clock = { t: 1_000_000 }) {
  return { hub: new Hub({ identity: generateKeyPair(), hubName: 'Test Laptop', now: () => clock.t }), clock };
}

const textMeta: ItemMeta = { kind: 'text', mime: 'text/plain', source: 'fake', sensitive: false, createdAt: 1 };
const imageMeta: ItemMeta = { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: 1 };

const item = fc.oneof(
  fc.string({ minLength: 1, maxLength: 500, unit: 'grapheme' }).map((s) => ({ bytes: utf8Encode(s), meta: textMeta })),
  fc.uint8Array({ minLength: 1, maxLength: LIMITS.chunkBytes * 2 + 17 }).map((bytes) => ({ bytes, meta: imageMeta })),
);

describe('end-to-end (in memory)', () => {
  it('P13: pair, reconnect with resume, send random items: every item is stored byte-identical', () => {
    fc.assert(
      fc.property(fc.array(item, { minLength: 1, maxLength: 5 }), (items) => {
        const { hub } = newHub();
        const { key, link: pairing } = pairPhone(hub);
        expect(pairing.phone.state).toBe('open');
        expect(pairing.phone.welcome?.deviceNumber).toBe(1);

        const link = connect(hub, key, { mode: 'resume' });
        expect(link.phone.state).toBe('open');
        const deviceId = link.phone.welcome!.deviceId;

        for (const { bytes, meta } of items) {
          const sent = link.phone.sendItem(bytes, meta);
          expect(sent.ok).toBe(true);
          if (!sent.ok) return;
          link.pump(sent.value.frames);
          const ack = link.phoneEvents.findLast((e) => e.type === 'item.ack');
          expect(ack).toMatchObject({ ack: { itemId: sent.value.itemId, status: 'stored' } });
          const slot = hub.slots.get(deviceId);
          expect(slot?.itemId).toBe(sent.value.itemId);
          expect(slot?.bytes).toEqual(bytes);
        }
        // Hub events never carry content.
        for (const e of link.hubEvents) expect(JSON.stringify(e)).not.toMatch(/"bytes"/);
      }),
      { numRuns: 50 },
    );
  });

  it('a pairing token works once (Req 1.2)', () => {
    const { hub } = newHub();
    const { token } = hub.issuePairingToken();
    const a = connect(hub, generateKeyPair(), { mode: 'pair', token, deviceName: 'A', model: '' });
    const b = connect(hub, generateKeyPair(), { mode: 'pair', token, deviceName: 'B', model: '' });
    expect(a.phone.state).toBe('open');
    expect(b.phone.state).toBe('closed');
    expect(b.phoneEvents).toContainEqual(expect.objectContaining({ type: 'error', code: 'bad_token' }));
    expect(hub.registry.devices).toHaveLength(1);
  });

  it('an expired pairing token is rejected (Req 1.2)', () => {
    const { hub, clock } = newHub();
    const { token } = hub.issuePairingToken();
    clock.t += LIMITS.pairingTokenTtlMs + 1;
    const a = connect(hub, generateKeyPair(), { mode: 'pair', token, deviceName: 'A', model: '' });
    expect(a.phone.state).toBe('closed');
    expect(hub.registry.devices).toHaveLength(0);
  });

  it('issuing a new QR invalidates the previous token', () => {
    const { hub } = newHub();
    const old = hub.issuePairingToken().token;
    hub.issuePairingToken();
    const a = connect(hub, generateKeyPair(), { mode: 'pair', token: old, deviceName: 'A', model: '' });
    expect(a.phone.state).toBe('closed');
  });

  it('an unknown phone cannot resume (Req 2.5)', () => {
    const { hub } = newHub();
    const a = connect(hub, generateKeyPair(), { mode: 'resume' });
    expect(a.phone.state).toBe('closed');
    expect(a.phoneEvents).toContainEqual(expect.objectContaining({ type: 'error', code: 'unknown_device' }));
  });

  it('a phone that scanned a different hub never sends its token (MITM, Req 2.3)', () => {
    const { hub } = newHub();
    const { token } = hub.issuePairingToken();
    const impostorKey = generateKeyPair().publicKey;
    const a = connect(hub, generateKeyPair(), { mode: 'pair', token, deviceName: 'A', model: '' }, impostorKey);
    expect(a.phone.state).toBe('closed');
    expect(a.closedBy).toBe('phone');
    expect(hub.registry.devices).toHaveLength(0);
    // The token was never presented, so it is still valid for the real phone.
    expect(hub.tokens.current).not.toBeNull();
  });

  it('the tenth phone is rejected with registry_full (Req 6.4)', () => {
    const { hub } = newHub();
    for (let i = 0; i < LIMITS.maxDevices; i++) expect(pairPhone(hub, `p${i}`).link.phone.state).toBe('open');
    const tenth = pairPhone(hub, 'p10').link;
    expect(tenth.phone.state).toBe('closed');
    expect(tenth.phoneEvents).toContainEqual(expect.objectContaining({ type: 'error', code: 'registry_full' }));
  });

  it('unpairing from the hub notifies the phone, frees the number and clears its slot (Req 6.5)', () => {
    const { hub } = newHub();
    const { link } = pairPhone(hub, 'A');
    const deviceId = link.phone.welcome!.deviceId;
    const sent = link.phone.sendItem(utf8Encode('hello'), textMeta);
    if (!sent.ok) throw new Error('send');
    link.pump(sent.value.frames);
    const out = hub.unpair(deviceId);
    expect(out).toHaveLength(1);
    const ev = link.phone.receive(out[0]!.frame);
    expect(ev.events).toContainEqual({ type: 'unpaired' });
    expect(hub.slots.get(deviceId)).toBeUndefined();
    expect(pairPhone(hub, 'B').link.phone.welcome?.deviceNumber).toBe(1);
  });

  it('the phone can unpair itself', () => {
    const { hub } = newHub();
    const { link } = pairPhone(hub, 'A');
    link.pump([link.phone.unpair()]);
    expect(hub.registry.devices).toHaveLength(0);
    expect(link.hubEvents).toContainEqual(expect.objectContaining({ type: 'unpaired' }));
  });

  it('limits incomplete items per phone (Req 5.6)', () => {
    const { hub } = newHub();
    const { link } = pairPhone(hub, 'A');
    // Offers only, no chunks: each one stays incomplete.
    for (let i = 0; i <= LIMITS.maxInflightItems; i++) {
      const planned = planItem(new Uint8Array(LIMITS.chunkBytes + 1), imageMeta);
      if (!planned.ok) throw new Error('plan');
      link.pump([link.phone.sealRaw(planned.value.offer)]);
    }
    expect(link.phoneEvents.filter((e) => e.type === 'item.ack')).toEqual([
      expect.objectContaining({ ack: expect.objectContaining({ status: 'rejected', reason: 'too_many_inflight' }) }),
    ]);
  });

  it('a stalled handshake times out (Req 2.6)', () => {
    const { hub, clock } = newHub();
    const peer = hub.createPeer();
    clock.t += LIMITS.handshakeTimeoutMs + 1;
    expect(peer.checkTimeout()?.close?.code).toBe('timeout');
  });

  it('a skipped frame (counter gap) closes the connection instead of desynchronising', () => {
    const { hub } = newHub();
    const { link } = pairPhone(hub, 'A');
    const sent = link.phone.sendItem(new Uint8Array(LIMITS.chunkBytes + 1), imageMeta);
    if (!sent.ok) throw new Error('send');
    link.pump([sent.value.frames[0]!, sent.value.frames[2]!]); // drop the middle frame
    expect(link.hubPeer.state).toBe('closed');
    expect(link.hubEvents).toContainEqual(expect.objectContaining({ type: 'closed', code: 'integrity' }));
  });

  it('garbage from an unauthenticated socket closes the connection without crashing', () => {
    fc.assert(
      fc.property(fc.array(fc.uint8Array({ maxLength: 200 }), { minLength: 1, maxLength: 4 }), (frames) => {
        const { hub } = newHub();
        const peer = hub.createPeer();
        for (const f of frames) expect(() => peer.receive(f)).not.toThrow();
        expect(peer.deviceId).toBeNull();
        expect(hub.registry.devices).toHaveLength(0);
      }),
    );
  });

  it('reconnecting keeps the device number (Req 6.2)', () => {
    const { hub } = newHub();
    const a = pairPhone(hub, 'A');
    const b = pairPhone(hub, 'B');
    expect(b.link.phone.welcome?.deviceNumber).toBe(2);
    hub.unpair(a.link.phone.welcome!.deviceId);
    const again = connect(hub, b.key, { mode: 'resume' });
    expect(again.phone.welcome?.deviceNumber).toBe(2);
  });
});
