// D1–D4 from .kiro/specs/desktop-hub/design.md
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generateKeyPair, publicKeyFromSecret, LIMITS } from '@crossboard/protocol';
import { Hub, pairDevice, type Registry, emptyRegistry } from '@crossboard/hub';
import { decidePaste } from '../src/core/paste-action.js';
import { buildViewState } from '../src/core/view-state.js';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings } from '../src/core/settings.js';

const SENTINEL = [0xde, 0xad, 0xbe, 0xef, 0x13, 0x37, 0xc0, 0xde];
const SENTINEL_TEXT = 'SECRET-SENTINEL-4111111111111111';

const scenario = fc.record({
  paired: fc.uniqueArray(fc.integer({ min: 1, max: 40 }), { maxLength: LIMITS.maxDevices }),
  slotOwners: fc.uniqueArray(fc.integer({ min: 1, max: 40 }), { maxLength: 12 }),
  times: fc.array(fc.integer({ min: 0, max: 15 }), { minLength: 12, maxLength: 12 }),
  kinds: fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
  request: fc.oneof(fc.constant({ kind: 'any' as const }), fc.integer({ min: 0, max: 10 }).map((number) => ({ kind: 'number' as const, number }))),
});

function build(s: fc.RecordValue<typeof scenario> extends never ? never : any) {
  let reg: Registry = emptyRegistry;
  const ids = new Map<number, string>();
  for (const who of s.paired as number[]) {
    const r = pairDevice(reg, publicKeyFromSecret(new Uint8Array(32).fill(who)), `phone-${who}`, 'm', 0);
    if (!r.ok) throw new Error('setup');
    reg = r.value.registry;
    ids.set(who, r.value.device.deviceId);
  }
  const hub = new Hub({ identity: generateKeyPair(), hubName: 'Test', registry: reg });
  (s.slotOwners as number[]).forEach((who, i) => {
    const deviceId = ids.get(who) ?? who.toString(16).padStart(16, '0');
    const isText = s.kinds[i];
    hub.slots.set({
      deviceId,
      itemId: i.toString(16).padStart(32, '0'),
      kind: isText ? 'text' : 'image',
      mime: isText ? 'text/plain' : 'image/png',
      size: 100,
      source: 'fake',
      sensitive: false,
      createdAt: 0,
      receivedAt: s.times[i],
      bytes: isText ? new TextEncoder().encode(SENTINEL_TEXT) : Uint8Array.from(SENTINEL),
    });
  });
  return hub;
}

describe('desktop core', () => {
  it('D1/D2: decidePaste agrees with resolvePaste; picker candidates match order, number and colour', () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const hub = build(s);
        const target = hub.resolvePaste(s.request);
        const action = decidePaste(hub, s.request);
        if (target.kind === 'item') {
          expect(action).toMatchObject({ kind: 'paste', deviceId: target.deviceId, itemId: hub.slots.get(target.deviceId)!.itemId });
        } else if (target.kind === 'picker') {
          expect(action.kind).toBe('picker');
          if (action.kind !== 'picker') return;
          expect(action.candidates.map((c) => c.deviceId)).toEqual(target.deviceIds);
          for (const c of action.candidates) {
            const d = hub.device(c.deviceId)!;
            expect([c.number, c.colour]).toEqual([d.number, d.colour]);
          }
        } else expect(action.kind).toBe('notice');
      }),
    );
  });

  it('D3: paste actions and renderer state never contain item content', () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const hub = build(s);
        const payloads = [
          decidePaste(hub, s.request),
          buildViewState(hub, { address: '10.0.0.2', port: 47800, pushMode: false, voice: true, assistant: true, agents: false, aiReady: true, hotkeyFailures: [], pasteHelper: 'ready' }),
        ];
        for (const p of payloads) {
          const json = JSON.stringify(p);
          expect(json).not.toContain(SENTINEL_TEXT);
          expect(json).not.toContain('"bytes"');
          expect(json).not.toMatch(/222,173,190,239/); // sentinel bytes as a JSON array
        }
      }),
    );
  });

  it('D4: settings round-trip; corrupt input falls back to defaults', () => {
    fc.assert(
      fc.property(fc.boolean(), (pushMode) => {
        const s = { v: 1 as const, pushMode, voice: !pushMode, assistant: true, agents: pushMode };
        expect(parseSettings(serializeSettings(s))).toEqual(s);
      }),
    );
    fc.assert(fc.property(fc.string(), (t) => void parseSettings(t)));
    expect(parseSettings('{"v":1,"pushMode":false}').agents).toBe(false); // old settings files: agent bridge stays off
    for (const bad of [null, '', '{', '{"v":2,"pushMode":true}', '{"v":1,"pushMode":"yes"}', '{"v":1,"pushMode":true,"x":1}']) {
      expect(parseSettings(bad)).toEqual(DEFAULT_SETTINGS);
    }
  });
});
