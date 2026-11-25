// P9: reassembly is order- and duplicate-independent; malformed chunks are rejected (Req 5).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, Reassembler, planItem, type ItemMeta } from '../src/index.js';

const imageMeta: ItemMeta = { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: 1 };

/** Up to ~4 chunks so each run stays fast while still covering multi-chunk items. */
const itemBytes = fc.uint8Array({ minLength: 1, maxLength: LIMITS.chunkBytes * 3 + 1000 });

const deliveryPlan = itemBytes.chain((bytes) => {
  const n = Math.ceil(bytes.length / LIMITS.chunkBytes);
  const indices = [...Array(n).keys()];
  return fc.tuple(
    fc.constant(bytes),
    fc.shuffledSubarray(indices, { minLength: n, maxLength: n }),
    fc.array(fc.integer({ min: 0, max: n - 1 }), { maxLength: 4 }),
  );
});

function plan(bytes: Uint8Array) {
  const p = planItem(bytes, imageMeta);
  if (!p.ok) throw new Error(p.error.message);
  return p.value;
}

function assembler(offer: Parameters<typeof Reassembler.create>[0]) {
  const r = Reassembler.create(offer);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe('chunking', () => {
  it('P9a: any arrival order with duplicates reassembles the original bytes (Req 5.3)', () => {
    fc.assert(
      fc.property(deliveryPlan, ([bytes, order, dups]) => {
        const { offer, chunks } = plan(bytes);
        const r = assembler(offer);
        const sequence = [...order];
        dups.forEach((d, i) => sequence.splice(Math.min(i * 2, sequence.length), 0, d));
        for (const idx of sequence) expect(r.accept(idx, chunks[idx]!).ok).toBe(true);
        const out = r.finish();
        expect(out.ok).toBe(true);
        if (out.ok) expect(out.value).toEqual(bytes);
      }),
    );
  });

  it('P9b: a chunk with a wrong length or out-of-range index is rejected (Req 5.4)', () => {
    fc.assert(
      fc.property(itemBytes, fc.integer({ min: -3, max: 3 }).filter((d) => d !== 0), fc.nat(), (bytes, delta, pick) => {
        const { offer, chunks } = plan(bytes);
        const r = assembler(offer);
        const idx = pick % chunks.length;
        const len = Math.max(0, chunks[idx]!.length + delta);
        fc.pre(len !== chunks[idx]!.length);
        expect(r.accept(idx, new Uint8Array(len)).ok).toBe(false);
        expect(r.accept(offer.chunkCount, chunks[0]!).ok).toBe(false);
        expect(r.accept(-1, chunks[0]!).ok).toBe(false);
      }),
    );
  });

  it('P9c: a tampered byte is caught by the SHA-256 check at finish (Req 5.4)', () => {
    fc.assert(
      fc.property(itemBytes, fc.nat(), fc.integer({ min: 1, max: 255 }), (bytes, pos, xor) => {
        const { offer, chunks } = plan(bytes);
        const r = assembler(offer);
        const flat = pos % bytes.length;
        const ci = Math.floor(flat / LIMITS.chunkBytes);
        chunks.forEach((c, i) => {
          const body = i === ci ? c.slice() : c;
          if (i === ci) body[flat % LIMITS.chunkBytes]! ^= xor;
          expect(r.accept(i, body).ok).toBe(true);
        });
        const out = r.finish();
        expect(out.ok).toBe(false);
        if (!out.ok) expect(out.error.code).toBe('integrity');
      }),
    );
  });

  it('a conflicting duplicate chunk is an integrity error', () => {
    const { offer, chunks } = plan(new Uint8Array(LIMITS.chunkBytes + 5).fill(9));
    const r = assembler(offer);
    expect(r.accept(0, chunks[0]!).ok).toBe(true);
    const other = chunks[0]!.slice();
    other[0] = 0;
    expect(r.accept(0, other).ok).toBe(false);
  });

  it('offers are validated: size limits per kind, kind/mime agreement, chunk count (Req 5.2)', () => {
    const base = plan(new Uint8Array(10)).offer;
    expect(Reassembler.create({ ...base, chunkCount: 2 }).ok).toBe(false);
    expect(Reassembler.create({ ...base, kind: 'text' }).ok).toBe(false);
    const tooBigText = { ...base, kind: 'text' as const, mime: 'text/plain' as const, size: LIMITS.maxTextBytes + 1 };
    expect(Reassembler.create({ ...tooBigText, chunkCount: Math.ceil(tooBigText.size / LIMITS.chunkBytes) }).ok).toBe(false);
    expect(planItem(new Uint8Array(0), imageMeta).ok).toBe(false);
  });
});
