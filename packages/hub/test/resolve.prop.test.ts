// P12: paste-target resolution follows Req 7 for random registries, slots and requests.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, publicKeyFromSecret } from '@crossboard/protocol';
import { emptyRegistry, pairDevice, resolvePasteTarget, type Registry, type SlotRef } from '../src/index.js';

const scenario = fc
  .record({
    paired: fc.uniqueArray(fc.integer({ min: 1, max: 30 }), { maxLength: LIMITS.maxDevices }),
    slotOwners: fc.uniqueArray(fc.integer({ min: 1, max: 30 }), { maxLength: 12 }),
    times: fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 12, maxLength: 12 }), // ties are likely
    request: fc.oneof(fc.constant({ kind: 'any' as const }), fc.integer({ min: 0, max: 10 }).map((number) => ({ kind: 'number' as const, number }))),
  })
  .map(({ paired, slotOwners, times, request }) => {
    let reg: Registry = emptyRegistry;
    const idOf = new Map<number, string>();
    for (const who of paired) {
      const r = pairDevice(reg, publicKeyFromSecret(new Uint8Array(32).fill(who)), `p${who}`, 'm', 0);
      if (!r.ok) throw new Error('setup');
      reg = r.value.registry;
      idOf.set(who, r.value.device.deviceId);
    }
    // Slots may belong to unpaired devices (stale): those must be ignored.
    const slots: SlotRef[] = slotOwners.map((who, i) => ({
      deviceId: idOf.get(who) ?? `${who.toString(16).padStart(16, '0')}`,
      receivedAt: times[i]!,
    }));
    return { reg, slots, request };
  });

describe('resolvePasteTarget', () => {
  it('P12: matches the specification on random states (Req 7.1–7.4)', () => {
    fc.assert(
      fc.property(scenario, ({ reg, slots, request }) => {
        const result = resolvePasteTarget(reg, slots, request);
        const pairedIds = new Set(reg.devices.map((d) => d.deviceId));
        const live = slots.filter((s) => pairedIds.has(s.deviceId));

        if (request.kind === 'number') {
          const dev = reg.devices.find((d) => d.number === request.number);
          const has = dev && live.some((s) => s.deviceId === dev.deviceId);
          expect(result).toEqual(has ? { kind: 'item', deviceId: dev!.deviceId } : { kind: 'nothing' }); // Req 7.3
          return;
        }
        if (live.length === 0) expect(result).toEqual({ kind: 'nothing' });
        else if (live.length === 1) expect(result).toEqual({ kind: 'item', deviceId: live[0]!.deviceId }); // Req 7.1
        else {
          expect(result.kind).toBe('picker'); // Req 7.2
          if (result.kind !== 'picker') return;
          expect(new Set(result.deviceIds)).toEqual(new Set(live.map((s) => s.deviceId)));
          const at = new Map(live.map((s) => [s.deviceId, s.receivedAt]));
          for (let i = 1; i < result.deviceIds.length; i++) {
            expect(at.get(result.deviceIds[i - 1]!)!).toBeGreaterThanOrEqual(at.get(result.deviceIds[i]!)!); // newest first
          }
        }
      }),
    );
  });

  it('is deterministic: same input, same output (Req 7.4)', () => {
    fc.assert(
      fc.property(scenario, ({ reg, slots, request }) => {
        expect(resolvePasteTarget(reg, [...slots].reverse(), request)).toEqual(resolvePasteTarget(reg, slots, request));
      }),
    );
  });
});
