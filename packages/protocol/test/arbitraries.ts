import fc from 'fast-check';
import {
  ERROR_CODES,
  ITEM_SOURCES,
  LIMITS,
  MAX_CHUNKS,
  MIME_TYPES,
  PALETTE,
  isValidHubName,
  publicKeyFromSecret,
  toHex,
  type KeyPair,
  type Message,
} from '../src/index.js';

export const bytesOf = (n: number) => fc.uint8Array({ minLength: n, maxLength: n });
export const hexOf = (n: number) => bytesOf(n).map(toHex);

/** Deterministic key pairs from fast-check seeds, so counterexamples reproduce. */
export const keyPair: fc.Arbitrary<KeyPair> = bytesOf(32).map((secretKey) => ({
  secretKey,
  publicKey: publicKeyFromSecret(secretKey),
}));

export const distinctKeyPairs = (n: number) =>
  fc.uniqueArray(keyPair, { minLength: n, maxLength: n, selector: (k) => toHex(k.publicKey) });

/** JSON drops the sign of -0; real senders never send -0 timestamps. */
const jsonNumber = fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => (x === 0 ? 0 : x));

export const hubName = fc.string({ minLength: 1, maxLength: LIMITS.maxHubNameLength, unit: 'grapheme' }).filter(isValidHubName);

export const message: fc.Arbitrary<{ msg: Message; body: Uint8Array }> = fc.oneof(
  fc
    .record({
      deviceId: hexOf(8),
      deviceNumber: fc.integer({ min: 1, max: LIMITS.maxDevices }),
      colour: fc.constantFrom(...PALETTE),
      hubName,
    })
    .map((r) => ({ msg: { type: 'welcome' as const, ...r }, body: new Uint8Array(0) })),
  fc
    .record({
      itemId: hexOf(16),
      kind: fc.constantFrom('text' as const, 'image' as const),
      mime: fc.constantFrom(...MIME_TYPES),
      size: fc.integer({ min: 1, max: LIMITS.maxImageBytes }),
      sha256: hexOf(32),
      chunkCount: fc.integer({ min: 1, max: MAX_CHUNKS }),
      source: fc.constantFrom(...ITEM_SOURCES),
      sensitive: fc.boolean(),
      createdAt: fc.nat(),
    })
    .map((r) => ({ msg: { type: 'item.offer' as const, ...r }, body: new Uint8Array(0) })),
  fc
    .record({ itemId: hexOf(16), index: fc.integer({ min: 0, max: MAX_CHUNKS - 1 }), body: fc.uint8Array({ minLength: 1, maxLength: 2048 }) })
    .map(({ body, ...r }) => ({ msg: { type: 'item.chunk' as const, ...r }, body })),
  fc
    .record({
      itemId: hexOf(16),
      status: fc.constantFrom('stored' as const, 'rejected' as const),
      reason: fc.option(fc.constantFrom(...ERROR_CODES), { nil: undefined }),
    })
    .map(({ reason, ...r }) => ({
      msg: { type: 'item.ack' as const, ...r, ...(reason === undefined ? {} : { reason }) },
      body: new Uint8Array(0),
    })),
  jsonNumber.map((t) => ({ msg: { type: 'ping' as const, t }, body: new Uint8Array(0) })),
  fc.tuple(jsonNumber, jsonNumber).map(([t, echo]) => ({ msg: { type: 'pong' as const, t, echo }, body: new Uint8Array(0) })),
  fc.constant({ msg: { type: 'unpair' as const }, body: new Uint8Array(0) }),
  fc
    .record({ code: fc.constantFrom(...ERROR_CODES), message: fc.string({ maxLength: LIMITS.maxErrorMessageLength }) })
    .map((r) => ({ msg: { type: 'error' as const, ...r }, body: new Uint8Array(0) })),
);
