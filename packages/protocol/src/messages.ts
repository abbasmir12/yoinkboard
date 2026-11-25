// Single source of truth for every Crossboard v1 message.
// Steering (protocol-contract.md) includes this file, so keep it readable.
import { z } from 'zod';
import {
  ERROR_CODES,
  ITEM_KINDS,
  ITEM_SOURCES,
  LIMITS,
  MAX_CHUNKS,
  MIME_TYPES,
} from './constants.js';

const hex = (bytes: number) => z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`));

export const ItemIdSchema = hex(16);
export const DeviceIdSchema = hex(8);
export const Sha256HexSchema = hex(32);
const TimestampSchema = z.number().int().nonnegative();
const ErrorCodeSchema = z.enum(ERROR_CODES);

// ---- Transport messages (inside encrypted frames) -------------------------------------------

/** Hub → phone, first transport message after a successful handshake. */
export const WelcomeMsg = z.strictObject({
  type: z.literal('welcome'),
  deviceId: DeviceIdSchema,
  deviceNumber: z.number().int().min(1).max(LIMITS.maxDevices),
  colour: z.string().regex(/^#[0-9A-F]{6}$/),
  hubName: z.string().min(1).max(LIMITS.maxHubNameLength),
});

/** Phone → hub, announces an item before its chunks. */
export const ItemOfferMsg = z.strictObject({
  type: z.literal('item.offer'),
  itemId: ItemIdSchema,
  kind: z.enum(ITEM_KINDS),
  mime: z.enum(MIME_TYPES),
  size: z.number().int().min(1).max(LIMITS.maxImageBytes),
  sha256: Sha256HexSchema,
  chunkCount: z.number().int().min(1).max(MAX_CHUNKS),
  source: z.enum(ITEM_SOURCES),
  /** Phone-side hint (e.g. Android EXTRA_IS_SENSITIVE). The hub also runs its own secret filter. */
  sensitive: z.boolean(),
  createdAt: TimestampSchema,
});

/** Phone → hub, one chunk of an offered item. The chunk bytes travel in the frame body. */
export const ItemChunkMsg = z.strictObject({
  type: z.literal('item.chunk'),
  itemId: ItemIdSchema,
  index: z.number().int().min(0).max(MAX_CHUNKS - 1),
});

/** Hub → phone, final outcome of an item. */
export const ItemAckMsg = z.strictObject({
  type: z.literal('item.ack'),
  itemId: ItemIdSchema,
  status: z.enum(['stored', 'rejected']),
  reason: ErrorCodeSchema.optional(),
});

export const PingMsg = z.strictObject({ type: z.literal('ping'), t: z.number() });
export const PongMsg = z.strictObject({ type: z.literal('pong'), t: z.number(), echo: z.number() });

/** Either side: forget this pairing. */
export const UnpairMsg = z.strictObject({ type: z.literal('unpair') });

export const ErrorMsg = z.strictObject({
  type: z.literal('error'),
  code: ErrorCodeSchema,
  message: z.string().max(LIMITS.maxErrorMessageLength),
});

export const MessageSchema = z.discriminatedUnion('type', [
  WelcomeMsg,
  ItemOfferMsg,
  ItemChunkMsg,
  ItemAckMsg,
  PingMsg,
  PongMsg,
  UnpairMsg,
  ErrorMsg,
]);

export type Message = z.infer<typeof MessageSchema>;
export type MessageType = Message['type'];
export type Welcome = z.infer<typeof WelcomeMsg>;
export type ItemOffer = z.infer<typeof ItemOfferMsg>;
export type ItemChunk = z.infer<typeof ItemChunkMsg>;
export type ItemAck = z.infer<typeof ItemAckMsg>;

/** Only these message types may carry a non-empty body. */
export const BODY_MESSAGE_TYPES: ReadonlySet<MessageType> = new Set(['item.chunk']);

// ---- Handshake payloads (encrypted inside HS2 / HS3) -----------------------------------------

export const HubInfoSchema = z.strictObject({
  v: z.number().int().min(1),
  hubName: z.string().min(1).max(LIMITS.maxHubNameLength),
});
export type HubInfo = z.infer<typeof HubInfoSchema>;

export const AuthPayloadSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    v: z.number().int().min(1),
    mode: z.literal('pair'),
    /** base64url of the 16-byte pairing token from the QR code. */
    token: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    deviceName: z.string().min(1).max(LIMITS.maxDeviceNameLength),
    model: z.string().max(LIMITS.maxModelLength),
  }),
  z.strictObject({
    v: z.number().int().min(1),
    mode: z.literal('resume'),
  }),
]);
export type AuthPayload = z.infer<typeof AuthPayloadSchema>;
