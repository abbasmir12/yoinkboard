// Paired-device registry. Immutable values + pure functions so property tests can drive it.
// Stores public keys and metadata only, never item content (Req 6.7).
import {
  LIMITS,
  PALETTE,
  deviceIdFromPublicKey,
  err,
  fromB64url,
  ok,
  toB64url,
  type Result,
} from '@crossboard/protocol';
import { z } from 'zod';

export interface PairedDevice {
  readonly deviceId: string;
  /** base64url X25519 static public key. */
  readonly publicKey: string;
  readonly name: string;
  readonly model: string;
  /** 1..9, pinned from pairing until unpairing. */
  readonly number: number;
  readonly colour: string;
  readonly pairedAt: number;
}

export interface Registry {
  readonly version: 1;
  /** Sorted by number. */
  readonly devices: readonly PairedDevice[];
}

export const emptyRegistry: Registry = Object.freeze({ version: 1, devices: Object.freeze([]) });

export const colourForNumber = (n: number): string => PALETTE[n - 1]!;

export function findById(reg: Registry, deviceId: string): PairedDevice | undefined {
  return reg.devices.find((d) => d.deviceId === deviceId);
}

export function findByNumber(reg: Registry, n: number): PairedDevice | undefined {
  return reg.devices.find((d) => d.number === n);
}

export function findByPublicKey(reg: Registry, publicKey: Uint8Array): PairedDevice | undefined {
  const encoded = toB64url(publicKey);
  return reg.devices.find((d) => d.publicKey === encoded);
}

function lowestFreeNumber(reg: Registry): number | null {
  const used = new Set(reg.devices.map((d) => d.number));
  for (let n = 1; n <= LIMITS.maxDevices; n++) if (!used.has(n)) return n;
  return null;
}

export interface PairOutcome {
  readonly registry: Registry;
  readonly device: PairedDevice;
  readonly isNew: boolean;
}

/** Pairs a phone. Re-pairing the same key keeps its number (Req 6.6) and refreshes name/model. */
export function pairDevice(reg: Registry, publicKey: Uint8Array, name: string, model: string, now: number): Result<PairOutcome> {
  const existing = findByPublicKey(reg, publicKey);
  if (existing) {
    const device: PairedDevice = { ...existing, name, model };
    return ok({ registry: withDevices(reg.devices.map((d) => (d.deviceId === device.deviceId ? device : d))), device, isNew: false });
  }
  const number = lowestFreeNumber(reg);
  if (number === null) return err('registry_full', `already ${LIMITS.maxDevices} paired phones`);
  const device: PairedDevice = {
    deviceId: deviceIdFromPublicKey(publicKey),
    publicKey: toB64url(publicKey),
    name,
    model,
    number,
    colour: colourForNumber(number),
    pairedAt: now,
  };
  return ok({ registry: withDevices([...reg.devices, device]), device, isNew: true });
}

export function unpairDevice(reg: Registry, deviceId: string): Registry {
  return withDevices(reg.devices.filter((d) => d.deviceId !== deviceId));
}

function withDevices(devices: readonly PairedDevice[]): Registry {
  return { version: 1, devices: [...devices].sort((a, b) => a.number - b.number) };
}

// ---- persistence ------------------------------------------------------------------------------

const DeviceSchema = z.strictObject({
  deviceId: z.string().regex(/^[0-9a-f]{16}$/),
  publicKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  name: z.string().min(1).max(LIMITS.maxDeviceNameLength),
  model: z.string().max(LIMITS.maxModelLength),
  number: z.number().int().min(1).max(LIMITS.maxDevices),
  colour: z.string().regex(/^#[0-9A-F]{6}$/),
  pairedAt: z.number().int().nonnegative(),
});

const RegistrySchema = z.strictObject({
  version: z.literal(1),
  devices: z.array(DeviceSchema).max(LIMITS.maxDevices),
});

export function serializeRegistry(reg: Registry): string {
  return JSON.stringify(reg, null, 2);
}

/** Validates schema and invariants (unique ids, keys and numbers; id matches key). */
export function deserializeRegistry(text: string): Result<Registry> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err('bad_message', 'registry is not valid JSON');
  }
  const parsed = RegistrySchema.safeParse(json);
  if (!parsed.success) return err('bad_message', 'registry schema violation');
  const devices = parsed.data.devices;
  const unique = (xs: unknown[]) => new Set(xs).size === xs.length;
  if (!unique(devices.map((d) => d.number)) || !unique(devices.map((d) => d.publicKey)) || !unique(devices.map((d) => d.deviceId))) {
    return err('bad_message', 'registry has duplicates');
  }
  for (const d of devices) {
    const pk = fromB64url(d.publicKey);
    if (!pk || pk.length !== 32 || deviceIdFromPublicKey(pk) !== d.deviceId) return err('bad_message', 'registry device id mismatch');
  }
  return ok(withDevices(devices));
}
