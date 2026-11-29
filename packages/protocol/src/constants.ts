/** Protocol major version. Bump on any breaking wire change and update the design doc. */
export const PROTOCOL_VERSION = 1;

export const LIMITS = {
  chunkBytes: 65_536,
  maxFrameBytes: 131_072,
  maxHeaderBytes: 4_096,
  maxTextBytes: 1 << 20,
  maxImageBytes: 20 << 20,
  maxInflightItems: 4,
  pairingTokenTtlMs: 120_000,
  handshakeTimeoutMs: 5_000,
  maxDevices: 9,
  maxDeviceNameLength: 40,
  maxModelLength: 60,
  maxHubNameLength: 64,
  maxErrorMessageLength: 200,
  maxPairingUriLength: 1_024,
} as const;

export const MAX_CHUNKS = Math.ceil(LIMITS.maxImageBytes / LIMITS.chunkBytes);

export const ERROR_CODES = [
  'bad_message',
  'unsupported_version',
  'bad_token',
  'unknown_device',
  'registry_full',
  'too_large',
  'too_many_inflight',
  'integrity',
  'handshake_failed',
  'timeout',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Device colours, indexed by device number - 1. Readable on dark and light UI. */
export const PALETTE = [
  '#FF7A1A', // 1 pumpkin
  '#9B5CFF', // 2 violet
  '#2ECC71', // 3 green
  '#00B8D9', // 4 cyan
  '#FF4D8D', // 5 pink
  '#F5C518', // 6 yellow
  '#7FDBFF', // 7 sky
  '#FF6B6B', // 8 red
  '#B8E986', // 9 lime
] as const;

export const FRAME = {
  HS1: 0x01,
  HS2: 0x02,
  HS3: 0x03,
  TRANSPORT: 0x10,
} as const;

export const ITEM_KINDS = ['text', 'image'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const MIME_TYPES = ['text/plain', 'image/png', 'image/jpeg', 'image/webp'] as const;
export type MimeType = (typeof MIME_TYPES)[number];

export const ITEM_SOURCES = ['share', 'tile', 'app', 'screenshot', 'auto', 'fake'] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];
