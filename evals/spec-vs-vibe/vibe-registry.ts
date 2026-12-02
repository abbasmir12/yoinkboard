import { createHash } from 'node:crypto';
import type { PairedDevice, Registry, Result } from './contract.js';

const MAX_DEVICES = 9;
const PUBLIC_KEY_BYTES = 32;
const MAX_NAME_LENGTH = 64;
const MAX_MODEL_LENGTH = 64;

// One colour per slot so a number always maps to the same colour.
const COLOURS = [
  '#e6194b', // 1
  '#3cb44b', // 2
  '#4363d8', // 3
  '#f58231', // 4
  '#911eb4', // 5
  '#42d4f4', // 6
  '#f032e6', // 7
  '#bfef45', // 8
  '#9a6324', // 9
] as const;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(code: string, message: string): Result<T> => ({ ok: false, error: { code, message } });

function encodeKey(publicKey: Uint8Array): string {
  return Buffer.from(publicKey).toString('base64');
}

function deviceIdFor(publicKey: Uint8Array): string {
  return createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
}

function colourFor(number: number): string {
  return COLOURS[(number - 1) % COLOURS.length]!;
}

function cleanLabel(value: string, max: number, fallback: string): string {
  // Strip control characters and collapse whitespace; labels end up in UI and tray menus.
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  const sliced = Array.from(cleaned).slice(0, max).join('');
  return sliced.length > 0 ? sliced : fallback;
}

function lowestFreeNumber(devices: readonly PairedDevice[]): number | undefined {
  const used = new Set(devices.map((d) => d.number));
  for (let n = 1; n <= MAX_DEVICES; n++) {
    if (!used.has(n)) return n;
  }
  return undefined;
}

export const emptyRegistry: Registry = Object.freeze({ version: 1, devices: Object.freeze([]) as readonly PairedDevice[] });

export function findByPublicKey(reg: Registry, publicKey: Uint8Array): PairedDevice | undefined {
  const key = encodeKey(publicKey);
  return reg.devices.find((d) => d.publicKey === key);
}

export function pairDevice(
  reg: Registry,
  publicKey: Uint8Array,
  name: string,
  model: string,
  now: number,
): Result<{ registry: Registry; device: PairedDevice; isNew: boolean }> {
  if (!(publicKey instanceof Uint8Array) || publicKey.length !== PUBLIC_KEY_BYTES) {
    return err('invalid_public_key', `Public key must be ${PUBLIC_KEY_BYTES} bytes`);
  }
  if (!Number.isFinite(now)) {
    return err('invalid_time', 'Pairing time must be a finite number');
  }

  const cleanName = cleanLabel(String(name ?? ''), MAX_NAME_LENGTH, 'Phone');
  const cleanModel = cleanLabel(String(model ?? ''), MAX_MODEL_LENGTH, 'Unknown');

  // Reconnect / re-pair of a known phone: keep its number, colour, id and pairedAt.
  const existing = findByPublicKey(reg, publicKey);
  if (existing) {
    const updated: PairedDevice = { ...existing, name: cleanName, model: cleanModel };
    const devices = reg.devices.map((d) => (d.deviceId === existing.deviceId ? updated : d));
    return ok({ registry: { version: 1, devices }, device: updated, isNew: false });
  }

  const number = lowestFreeNumber(reg.devices);
  if (number === undefined) {
    return err('registry_full', `At most ${MAX_DEVICES} phones can be paired; unpair one first`);
  }

  const device: PairedDevice = {
    deviceId: deviceIdFor(publicKey),
    publicKey: encodeKey(publicKey),
    name: cleanName,
    model: cleanModel,
    number,
    colour: colourFor(number),
    pairedAt: now,
  };
  const devices = [...reg.devices, device].sort((a, b) => a.number - b.number);
  return ok({ registry: { version: 1, devices }, device, isNew: true });
}

export function unpairDevice(reg: Registry, deviceId: string): Registry {
  if (!reg.devices.some((d) => d.deviceId === deviceId)) return reg;
  return { version: 1, devices: reg.devices.filter((d) => d.deviceId !== deviceId) };
}

export function serializeRegistry(reg: Registry): string {
  return JSON.stringify({ version: reg.version, devices: reg.devices }, null, 2);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseDevice(raw: unknown): PairedDevice | string {
  if (!isPlainObject(raw)) return 'device is not an object';
  const { deviceId, publicKey, name, model, number, colour, pairedAt } = raw;
  if (typeof deviceId !== 'string' || deviceId.length === 0) return 'bad deviceId';
  if (typeof publicKey !== 'string') return 'bad publicKey';
  const keyBytes = Buffer.from(publicKey, 'base64');
  if (keyBytes.length !== PUBLIC_KEY_BYTES || keyBytes.toString('base64') !== publicKey) return 'bad publicKey';
  if (deviceIdFor(keyBytes) !== deviceId) return 'deviceId does not match publicKey';
  if (typeof name !== 'string' || typeof model !== 'string') return 'bad name or model';
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > MAX_DEVICES) return 'bad number';
  if (typeof colour !== 'string') return 'bad colour';
  if (typeof pairedAt !== 'number' || !Number.isFinite(pairedAt)) return 'bad pairedAt';
  return {
    deviceId,
    publicKey,
    name: cleanLabel(name, MAX_NAME_LENGTH, 'Phone'),
    model: cleanLabel(model, MAX_MODEL_LENGTH, 'Unknown'),
    number,
    colour,
    pairedAt,
  };
}

export function deserializeRegistry(text: string): Result<Registry> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return err('invalid_json', 'Registry file is not valid JSON');
  }
  if (!isPlainObject(parsed)) return err('invalid_registry', 'Registry must be an object');
  if (parsed.version !== 1) return err('unsupported_version', 'Unsupported registry version');
  if (!Array.isArray(parsed.devices)) return err('invalid_registry', 'devices must be an array');
  if (parsed.devices.length > MAX_DEVICES) return err('invalid_registry', 'Too many devices');

  const devices: PairedDevice[] = [];
  const numbers = new Set<number>();
  const ids = new Set<string>();
  for (const raw of parsed.devices) {
    const d = parseDevice(raw);
    if (typeof d === 'string') return err('invalid_device', d);
    if (numbers.has(d.number)) return err('duplicate_number', 'Two devices share a number');
    if (ids.has(d.deviceId)) return err('duplicate_device', 'Duplicate device');
    numbers.add(d.number);
    ids.add(d.deviceId);
    devices.push(d);
  }
  devices.sort((a, b) => a.number - b.number);
  return ok({ version: 1, devices });
}
