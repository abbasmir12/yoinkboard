// Item offers, chunking and verified reassembly.
import { sha256 } from '@noble/hashes/sha2.js';
import { ctEqual, fromHex, randomBytes, toHex } from './bytes.js';
import { LIMITS, type ItemKind, type ItemSource, type MimeType } from './constants.js';
import type { ItemOffer } from './messages.js';
import { err, ok, type Result } from './result.js';

export interface ItemMeta {
  readonly kind: ItemKind;
  readonly mime: MimeType;
  readonly source: ItemSource;
  readonly sensitive: boolean;
  readonly createdAt: number;
}

export interface PlannedItem {
  readonly offer: ItemOffer;
  readonly chunks: readonly Uint8Array[];
}

export const newItemId = (): string => toHex(randomBytes(16));

export function chunkCountFor(size: number): number {
  return Math.ceil(size / LIMITS.chunkBytes);
}

function maxSizeFor(kind: ItemKind): number {
  return kind === 'text' ? LIMITS.maxTextBytes : LIMITS.maxImageBytes;
}

/** Semantic checks on top of the schema: limits per kind, kind/mime agreement, chunk count. */
export function validateOffer(offer: ItemOffer): Result<void> {
  if ((offer.kind === 'text') !== (offer.mime === 'text/plain')) return err('bad_message', 'kind and mime disagree');
  if (offer.size > maxSizeFor(offer.kind)) return err('too_large', 'item too large');
  if (offer.chunkCount !== chunkCountFor(offer.size)) return err('bad_message', 'chunk count does not match size');
  return ok(undefined);
}

export function planItem(bytes: Uint8Array, meta: ItemMeta, itemId: string = newItemId()): Result<PlannedItem> {
  if (bytes.length === 0) return err('bad_message', 'empty item');
  const offer: ItemOffer = {
    type: 'item.offer',
    itemId,
    kind: meta.kind,
    mime: meta.mime,
    size: bytes.length,
    sha256: toHex(sha256(bytes)),
    chunkCount: chunkCountFor(bytes.length),
    source: meta.source,
    sensitive: meta.sensitive,
    createdAt: meta.createdAt,
  };
  const valid = validateOffer(offer);
  if (!valid.ok) return valid;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += LIMITS.chunkBytes) chunks.push(bytes.subarray(i, i + LIMITS.chunkBytes));
  return ok({ offer, chunks });
}

export class Reassembler {
  private readonly parts: (Uint8Array | undefined)[];
  private received = 0;

  private constructor(readonly offer: ItemOffer) {
    this.parts = new Array<Uint8Array | undefined>(offer.chunkCount);
  }

  static create(offer: ItemOffer): Result<Reassembler> {
    const valid = validateOffer(offer);
    return valid.ok ? ok(new Reassembler(offer)) : valid;
  }

  expectedLength(index: number): number {
    const last = this.offer.chunkCount - 1;
    return index < last ? LIMITS.chunkBytes : this.offer.size - LIMITS.chunkBytes * last;
  }

  get isComplete(): boolean {
    return this.received === this.offer.chunkCount;
  }

  /** Accepts one chunk. Exact duplicates are ignored; conflicting duplicates are an integrity error. */
  accept(index: number, body: Uint8Array): Result<'partial' | 'complete'> {
    if (!Number.isInteger(index) || index < 0 || index >= this.offer.chunkCount) return err('bad_message', 'chunk index out of range');
    if (body.length !== this.expectedLength(index)) return err('integrity', 'chunk has wrong length');
    const existing = this.parts[index];
    if (existing) {
      if (!ctEqual(existing, body)) return err('integrity', 'conflicting duplicate chunk');
    } else {
      this.parts[index] = body.slice();
      this.received++;
    }
    return ok(this.isComplete ? 'complete' : 'partial');
  }

  /** Concatenates and verifies size and SHA-256. */
  finish(): Result<Uint8Array> {
    if (!this.isComplete) return err('bad_message', 'item incomplete');
    const out = new Uint8Array(this.offer.size);
    let o = 0;
    for (const p of this.parts) {
      out.set(p!, o);
      o += p!.length;
    }
    if (o !== this.offer.size) return err('integrity', 'size mismatch');
    if (!ctEqual(sha256(out), fromHex(this.offer.sha256))) return err('integrity', 'sha256 mismatch');
    return ok(out);
  }
}
