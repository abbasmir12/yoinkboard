// Spec vs vibe: the same product properties run against the spec-built registry (packages/hub)
// and a vibe-coded one (vibe-registry.ts, one-line prompt, no spec). Each property is a separate
// test, so the report shows exactly which promises each version keeps.
//   npx vitest run --config evals/spec-vs-vibe/vitest.config.ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { publicKeyFromSecret } from '../../packages/protocol/src/index.js';
import * as spec from '../../packages/hub/src/registry.js';
import * as vibe from './vibe-registry.js';
import type { Registry, RegistryImpl } from './contract.js';

const POOL = Array.from({ length: 12 }, (_, i) => publicKeyFromSecret(new Uint8Array(32).fill(i + 1)));
type Op = { op: 'pair' | 'unpair'; who: number };
const ops = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: fc.record({ op: fc.constant('pair' as const), who: fc.integer({ min: 0, max: 11 }) }) },
    { weight: 1, arbitrary: fc.record({ op: fc.constant('unpair' as const), who: fc.integer({ min: 0, max: 11 }) }) },
  ),
  { maxLength: 60 },
);

/** Runs ops; `model` is the reference: who → number they were given. */
function run(impl: RegistryImpl, seq: Op[], each: (reg: Registry, model: Map<number, number>, lowest: number | null, got: number | null, full: boolean) => void) {
  let reg = impl.emptyRegistry;
  const model = new Map<number, number>();
  seq.forEach((o, t) => {
    const pk = POOL[o.who]!;
    if (o.op === 'unpair') {
      const d = impl.findByPublicKey(reg, pk);
      if (d) reg = impl.unpairDevice(reg, d.deviceId);
      model.delete(o.who);
      return each(reg, model, null, null, false);
    }
    const used = new Set(model.values());
    let lowest = 1;
    while (used.has(lowest)) lowest++;
    const known = model.has(o.who);
    const r = impl.pairDevice(reg, pk, `phone-${o.who}`, 'm', t);
    if (r.ok) {
      reg = r.value.registry;
      if (!known) model.set(o.who, r.value.device.number);
    }
    each(reg, model, known ? null : lowest, r.ok ? r.value.device.number : null, !r.ok);
  });
  return reg;
}

const IMPLS: [string, RegistryImpl][] = [
  ['spec', spec as unknown as RegistryImpl],
  ['vibe', vibe as unknown as RegistryImpl],
];

for (const [name, impl] of IMPLS) {
  describe(`${name} registry`, () => {
    it('V-A: numbers are unique and within 1..9', () => {
      fc.assert(fc.property(ops, (seq) => void run(impl, seq, (reg) => {
        const n = reg.devices.map((d) => d.number);
        expect(new Set(n).size).toBe(n.length);
        for (const x of n) expect(x >= 1 && x <= 9).toBe(true);
      })));
    });

    it('V-B: a reconnecting phone keeps its number', () => {
      fc.assert(fc.property(ops, (seq) => void run(impl, seq, (reg, model) => {
        for (const [who, n] of model) expect(impl.findByPublicKey(reg, POOL[who]!)?.number).toBe(n);
      })));
    });

    it('V-C: a new phone gets the lowest free number', () => {
      fc.assert(fc.property(ops, (seq) => void run(impl, seq, (_r, _m, lowest, got, full) => {
        if (lowest !== null && !full && lowest <= 9) expect(got).toBe(lowest);
      })));
    });

    it('V-D: a tenth phone is refused, never given a number', () => {
      fc.assert(fc.property(ops, (seq) => void run(impl, seq, (reg, _m, lowest, _g, full) => {
        if (lowest !== null && lowest > 9) expect(full).toBe(true);
        expect(reg.devices.length).toBeLessThanOrEqual(9);
      })));
    });

    it('V-E: save and load gives back the same registry', () => {
      fc.assert(fc.property(ops, (seq) => {
        const reg = run(impl, seq, () => {});
        const back = impl.deserializeRegistry(impl.serializeRegistry(reg));
        expect(back.ok).toBe(true);
        if (back.ok) expect(back.value).toEqual(reg);
      }));
    });

    it('V-F: a tampered save file (duplicate number) is refused', () => {
      const a = impl.pairDevice(impl.emptyRegistry, POOL[0]!, 'a', 'm', 0);
      const b = a.ok ? impl.pairDevice(a.value.registry, POOL[1]!, 'b', 'm', 0) : a;
      if (!b.ok) throw new Error('setup');
      const j = JSON.parse(impl.serializeRegistry(b.value.registry));
      j.devices[1].number = j.devices[0].number;
      expect(impl.deserializeRegistry(JSON.stringify(j)).ok).toBe(false);
    });
  });
}
