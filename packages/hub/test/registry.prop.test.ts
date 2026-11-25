// P10: pinned, unique, lowest-free numbers under random pair/unpair sequences. P11: persistence round-trip.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, PALETTE, publicKeyFromSecret, toB64url } from '@crossboard/protocol';
import {
  deserializeRegistry,
  emptyRegistry,
  findByPublicKey,
  pairDevice,
  serializeRegistry,
  unpairDevice,
  type Registry,
} from '../src/index.js';

/** A pool of 12 phones (more than the 9-slot limit) so registry_full is exercised. */
const POOL = Array.from({ length: 12 }, (_, i) => publicKeyFromSecret(new Uint8Array(32).fill(i + 1)));

type Op = { op: 'pair'; who: number } | { op: 'unpair'; who: number };
const ops = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: fc.record({ op: fc.constant('pair' as const), who: fc.integer({ min: 0, max: POOL.length - 1 }) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('unpair' as const), who: fc.integer({ min: 0, max: POOL.length - 1 }) }) },
  ),
  { maxLength: 60 },
);

function apply(sequence: Op[], check?: (reg: Registry, model: Map<number, number>, op: Op, outcome: string) => void): Registry {
  let reg = emptyRegistry;
  const model = new Map<number, number>(); // who → pinned number
  let t = 0;
  for (const op of sequence) {
    const pk = POOL[op.who]!;
    let outcome = 'ok';
    if (op.op === 'pair') {
      const used = new Set(model.values());
      let lowest = 1;
      while (used.has(lowest)) lowest++;
      const r = pairDevice(reg, pk, `phone-${op.who}`, 'm', t++);
      if (model.has(op.who)) {
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.device.number).toBe(model.get(op.who)); // Req 6.6
      } else if (model.size >= LIMITS.maxDevices) {
        expect(r.ok).toBe(false); // Req 6.4
        if (!r.ok) expect(r.error.code).toBe('registry_full');
        outcome = 'full';
      } else {
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.value.device.number).toBe(lowest); // Req 6.1
          expect(r.value.device.colour).toBe(PALETTE[lowest - 1]);
          model.set(op.who, lowest);
        }
      }
      if (r.ok) reg = r.value.registry;
    } else {
      const d = findByPublicKey(reg, pk);
      if (d) reg = unpairDevice(reg, d.deviceId);
      model.delete(op.who);
    }
    check?.(reg, model, op, outcome);
  }
  return reg;
}

describe('registry', () => {
  it('P10: numbers stay pinned and unique; new phones get the lowest free number (Req 6.1–6.6)', () => {
    fc.assert(
      fc.property(ops, (sequence) => {
        apply(sequence, (reg, model) => {
          const numbers = reg.devices.map((d) => d.number);
          expect(new Set(numbers).size).toBe(numbers.length); // Req 6.3
          expect(reg.devices.length).toBe(model.size);
          for (const [who, n] of model) expect(findByPublicKey(reg, POOL[who]!)?.number).toBe(n); // Req 6.2
        });
      }),
    );
  });

  it('P11: deserialize(serialize(r)) = r for every reachable registry (Req 6.7)', () => {
    fc.assert(
      fc.property(ops, (sequence) => {
        const reg = apply(sequence);
        const r = deserializeRegistry(serializeRegistry(reg));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value).toEqual(reg);
      }),
    );
  });

  it('deserialize rejects tampered registries instead of loading them', () => {
    const r = pairDevice(emptyRegistry, POOL[0]!, 'a', 'm', 0);
    const r2 = r.ok ? pairDevice(r.value.registry, POOL[1]!, 'b', 'm', 0) : r;
    if (!r2.ok) throw new Error('setup');
    const json = JSON.parse(serializeRegistry(r2.value.registry));
    const dupNumber = structuredClone(json);
    dupNumber.devices[1].number = 1;
    const wrongId = structuredClone(json);
    wrongId.devices[0].publicKey = toB64url(POOL[5]!);
    for (const bad of [dupNumber, wrongId, { ...json, extra: 1 }, { version: 2, devices: [] }]) {
      expect(deserializeRegistry(JSON.stringify(bad)).ok).toBe(false);
    }
    fc.assert(fc.property(fc.string({ maxLength: 200 }), (s) => void deserializeRegistry(s)));
  });

  it('serialized registry contains only public keys and metadata', () => {
    const r = pairDevice(emptyRegistry, POOL[0]!, 'a', 'm', 0);
    if (!r.ok) throw new Error('setup');
    expect(Object.keys(JSON.parse(serializeRegistry(r.value.registry)).devices[0]).sort()).toEqual(
      ['colour', 'deviceId', 'model', 'name', 'number', 'pairedAt', 'publicKey'].sort(),
    );
  });
});
