// Pure paste-target resolution for Ctrl+Alt+V (any) and Ctrl+Alt+N (pinned number). Req 7.
import { findByNumber, type Registry } from './registry.js';

export type PasteRequest = { readonly kind: 'any' } | { readonly kind: 'number'; readonly number: number };

export type PasteTarget =
  | { readonly kind: 'item'; readonly deviceId: string }
  | { readonly kind: 'picker'; readonly deviceIds: readonly string[] }
  | { readonly kind: 'nothing' };

export interface SlotRef {
  readonly deviceId: string;
  readonly receivedAt: number;
}

export function resolvePasteTarget(registry: Registry, slots: readonly SlotRef[], request: PasteRequest): PasteTarget {
  const numberOf = new Map(registry.devices.map((d) => [d.deviceId, d.number]));

  if (request.kind === 'number') {
    const device = findByNumber(registry, request.number);
    if (!device) return { kind: 'nothing' };
    return slots.some((s) => s.deviceId === device.deviceId) ? { kind: 'item', deviceId: device.deviceId } : { kind: 'nothing' };
  }

  // Only paired devices count; stale slots of unpaired devices are ignored.
  const candidates = slots
    .filter((s) => numberOf.has(s.deviceId))
    .sort((a, b) => b.receivedAt - a.receivedAt || numberOf.get(a.deviceId)! - numberOf.get(b.deviceId)!);

  if (candidates.length === 0) return { kind: 'nothing' };
  if (candidates.length === 1) return { kind: 'item', deviceId: candidates[0]!.deviceId };
  return { kind: 'picker', deviceIds: candidates.map((c) => c.deviceId) };
}
