// PURE: request checks, item selection and result shape for the agent bridge (spec agent-bridge).
// The IO side (HTTP server, OCR, image resize) lives in ../agent-bridge.ts.
import { z } from 'zod';
import { findByNumber, type Hub, type SlotItem, type SlotMeta } from '@crossboard/hub';
import { privacyGate } from '@crossboard/ai';

export const BRIDGE = {
  maxBodyBytes: 1024,
  maxWaitMs: 60_000,
  /** The secret filter scans the first 200 000 chars; return less than that. */
  maxTextChars: 100_000,
  imageMaxPx: 1568,
  tokenBytes: 32,
} as const;

export const BridgeFileSchema = z.strictObject({
  v: z.literal(1),
  port: z.number().int().min(1).max(65535),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  pid: z.number().int().nonnegative(),
});
export type BridgeFile = z.infer<typeof BridgeFileSchema>;

export const ItemRequestSchema = z.strictObject({
  phone: z.number().int().min(1).max(9).optional(),
  includeImage: z.boolean().default(true),
  waitMs: z.number().int().min(0).max(BRIDGE.maxWaitMs).default(0),
});
export type ItemRequest = z.infer<typeof ItemRequestSchema>;

// ---- request check (Req 2) ------------------------------------------------------------------
export interface RequestHeaders {
  readonly host?: string | undefined;
  readonly origin?: string | undefined;
  readonly authorization?: string | undefined;
}
export type CheckResult = { readonly ok: true } | { readonly ok: false; readonly status: 401 | 403 | 421 };

/** Constant-time string equality (length may leak; tokens have a fixed length). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function checkRequest(h: RequestHeaders, expect: { readonly port: number; readonly token: string }): CheckResult {
  if (h.origin !== undefined) return { ok: false, status: 403 }; // browsers always send Origin on cross-site fetches
  if (h.host !== `127.0.0.1:${expect.port}`) return { ok: false, status: 421 }; // DNS rebinding
  if (typeof h.authorization !== 'string' || !safeEqual(h.authorization, `Bearer ${expect.token}`)) return { ok: false, status: 401 };
  return { ok: true };
}

export function sanitizeClient(name: string | undefined): string {
  const s = (name ?? '').replace(/[^A-Za-z0-9 ._-]/g, '').trim().slice(0, 40);
  return s || 'A coding agent';
}

// ---- selection (Req 3) ----------------------------------------------------------------------
type HubView = Pick<Hub, 'registry' | 'slots' | 'connectedDeviceIds' | 'hubName'>;

/**
 * The slot to return: the phone with that pinned number, or the newest among PAIRED phones
 * (ties: lower number). With `after`, only items received after that time count.
 */
export function selectSlot(hub: HubView, phone?: number, after?: number): SlotItem | undefined {
  const fresh = (s: SlotItem | undefined) => (s && (after === undefined || s.receivedAt > after) ? s : undefined);
  if (phone !== undefined) {
    const d = findByNumber(hub.registry, phone);
    return d ? fresh(hub.slots.get(d.deviceId)) : undefined;
  }
  let best: SlotItem | undefined;
  for (const d of hub.registry.devices) {
    const s = fresh(hub.slots.get(d.deviceId));
    if (s && (!best || s.receivedAt > best.receivedAt)) best = s;
  }
  return best;
}

export interface PhoneMeta {
  readonly number: number;
  readonly name: string;
  readonly colour: string;
  readonly online: boolean;
  readonly latest: { readonly kind: 'text' | 'image'; readonly size: number; readonly source: string; readonly ageSec: number } | null;
}

export function phonesMeta(hub: HubView, now: number): { hubName: string; phones: PhoneMeta[] } {
  const online = new Set(hub.connectedDeviceIds());
  return {
    hubName: hub.hubName,
    phones: hub.registry.devices.map((d) => {
      const s = hub.slots.get(d.deviceId);
      return {
        number: d.number,
        name: d.name,
        colour: d.colour,
        online: online.has(d.deviceId),
        latest: s ? { kind: s.kind, size: s.size, source: s.source, ageSec: ageSec(s, now) } : null,
      };
    }),
  };
}

// ---- result (Req 4) -------------------------------------------------------------------------
export type AgentItemResult =
  | {
      readonly ok: true;
      readonly phone: { readonly number: number; readonly name: string };
      readonly item: { readonly kind: 'text' | 'image'; readonly source: string; readonly size: number; readonly ageSec: number };
      readonly text?: string;
      readonly truncated?: boolean;
      readonly ocrText?: string;
      readonly image?: { readonly mime: 'image/jpeg'; readonly base64: string };
    }
  | {
      readonly ok: false;
      readonly reason: 'no_item' | 'no_phone' | 'blocked' | 'unchecked' | 'timeout';
      readonly message: string;
      readonly categories?: readonly string[];
    };

export type ItemContent =
  | { readonly kind: 'text'; readonly text: string | null }
  | { readonly kind: 'image'; readonly ocrText: string | null; readonly image: { readonly mime: 'image/jpeg'; readonly base64: string } | null };

const ageSec = (s: SlotMeta, now: number) => Math.max(0, Math.round((now - s.receivedAt) / 1000));

/** Gate, then shape. Content appears in the result only if the gate passed. */
export function buildItemResult(a: { slot: SlotMeta; phone: { number: number; name: string }; now: number; content: ItemContent }): AgentItemResult {
  const what = a.slot.kind === 'image' ? 'screenshot' : 'text';
  const checked = a.content.kind === 'text' ? a.content.text : a.content.ocrText;
  if (checked === null) {
    return { ok: false, reason: 'unchecked', message: `The ${what} from phone ${a.phone.number} could not be checked for secrets, so Yoinkboard kept it on the laptop.` };
  }
  const g = privacyGate({ sensitive: a.slot.sensitive, text: checked });
  if (!g.ok) {
    const why = g.categories.length ? `looks like it contains a ${g.what}` : 'was marked private on the phone';
    return { ok: false, reason: 'blocked', message: `The ${what} from phone ${a.phone.number} ${why}, so Yoinkboard kept it on the laptop.`, categories: [...g.categories] };
  }
  const base = { ok: true as const, phone: a.phone, item: { kind: a.slot.kind, source: a.slot.source, size: a.slot.size, ageSec: ageSec(a.slot, a.now) } };
  if (a.content.kind === 'text') {
    const text = a.content.text!;
    return text.length > BRIDGE.maxTextChars ? { ...base, text: text.slice(0, BRIDGE.maxTextChars), truncated: true } : { ...base, text };
  }
  return a.content.image ? { ...base, ocrText: checked, image: a.content.image } : { ...base, ocrText: checked };
}

export function noticeText(client: string, r: AgentItemResult, phone: number | undefined, kind: 'text' | 'image' | undefined): string {
  const what = kind === 'image' ? 'a screenshot' : 'text';
  if (r.ok) return `${client} read ${what} from phone ${r.phone.number}`;
  if (r.reason === 'blocked' || r.reason === 'unchecked') return `${client} asked for ${what} from phone ${phone ?? '?'}. Kept private.`;
  return `${client} asked for an item. Nothing to send.`;
}

export function emptyResult(phone: number | undefined, hasPhone: boolean, waited: boolean): AgentItemResult {
  if (phone !== undefined && !hasPhone) return { ok: false, reason: 'no_phone', message: `No phone is paired as number ${phone}.` };
  if (waited) return { ok: false, reason: 'timeout', message: 'No new item arrived in time. Ask the user to copy or screenshot it on the phone, then try again.' };
  return { ok: false, reason: 'no_item', message: 'There is no item yet. Ask the user to copy or screenshot it on the phone.' };
}
