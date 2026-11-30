// App-wide state: identity, paired hub, live link, recent sends (metadata only).
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { decodePairingUri, utf8Encode, type ItemMeta, type MimeType, type Welcome } from '@crossboard/protocol';
import { CrossboardNative, type NativeItem } from '../../modules/crossboard-native';
import { hubFromPayload, loadHub, loadOrCreateKey, saveHub, type PairedHub } from './identity';
import { HubLink, type LinkStatus } from './link';

export interface SendLog {
  readonly id: number;
  readonly kind: 'text' | 'image';
  readonly source: string;
  readonly bytes: number;
  readonly ok: boolean;
  readonly ms: number;
  readonly reason?: string;
  readonly at: number;
}

interface State {
  ready: boolean;
  hub: PairedHub | null;
  status: LinkStatus;
  welcome: Welcome | null;
  error: string | null;
  sends: SendLog[];
}

let state: State = { ready: false, hub: null, status: 'idle', welcome: null, error: null, sends: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};

let link: HubLink | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

function attach(l: HubLink) {
  link?.close();
  link = l;
  l.onChange = () => set({ status: l.status, welcome: l.welcome, error: l.lastError });
  l.onUnpaired = () => void forget();
}

export async function init(): Promise<void> {
  const hub = await loadHub();
  set({ ready: true, hub });
  attachNative();
  if (hub) {
    void reconnect();
    void startBackgroundSync();
  }
}

export async function pairFromUri(uri: string): Promise<void> {
  const p = decodePairingUri(uri.trim());
  if (!p.ok) throw new Error(p.error.code === 'unsupported_version' ? 'This laptop runs a different Yoinkboard version.' : 'That is not a Yoinkboard pairing QR.');
  if (Date.now() > p.value.expiresAt + 5000) throw new Error('This QR has expired. Show a new one on the laptop.');
  const key = await loadOrCreateKey();
  const hub = hubFromPayload(p.value);
  const l = new HubLink(key, hub);
  attach(l);
  const w = await l.connect({ mode: 'pair', token: p.value.token, deviceName: deviceName(), model: deviceModel() });
  const saved = { ...hub, deviceNumber: w.deviceNumber, colour: w.colour };
  await saveHub(saved);
  set({ hub: saved });
  void startBackgroundSync();
}

export async function reconnect(): Promise<void> {
  if (retry) clearTimeout(retry);
  const hub = state.hub;
  if (!hub) return;
  const l = new HubLink(await loadOrCreateKey(), hub);
  attach(l);
  try {
    await l.connect({ mode: 'resume' });
  } catch {
    // Laptop asleep or off-network: retry quietly unless the hub said we're unknown.
    if (state.hub && !/no longer knows/.test(state.error ?? '')) retry = setTimeout(() => void reconnect(), 5000);
  }
}

export async function send(bytes: Uint8Array, meta: Omit<ItemMeta, 'createdAt'>): Promise<SendLog> {
  if (!link || state.status !== 'open') await reconnect();
  const r = link && state.status === 'open' ? await link.send(bytes, { ...meta, createdAt: Date.now() }) : { ok: false, ms: 0, reason: 'not connected' };
  const entry: SendLog = { id: ++seq, kind: meta.kind, source: meta.source, bytes: bytes.length, ok: r.ok, ms: r.ms, at: Date.now(), ...(r.reason ? { reason: r.reason } : {}) };
  set({ sends: [entry, ...state.sends].slice(0, 20) });
  return entry;
}

// ---- native capture (tile, share sheet, screenshots, power mode) ----------------------------
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
let chain: Promise<unknown> = Promise.resolve();

/** Items are sent one at a time, in capture order. Content is never logged. */
function enqueue(item: NativeItem): void {
  chain = chain.then(() => sendNative(item)).catch((e) => logFailure(item.kind, String((e as Error)?.message ?? e).slice(0, 60)));
}

async function sendNative(item: NativeItem): Promise<void> {
  if (!state.hub) return;
  if (item.kind === 'text') {
    await send(utf8Encode(item.text), { kind: 'text', mime: 'text/plain', source: item.source, sensitive: item.sensitive });
    return;
  }
  try {
    // Native hands over an absolute path; expo-file-system wants a file:// URI.
    const uri = item.path.startsWith('file://') ? item.path : `file://${item.path}`;
    const bytes = await new File(uri).bytes();
    const mime = (IMAGE_MIMES.has(item.mime) ? item.mime : 'image/jpeg') as MimeType;
    await send(bytes, { kind: 'image', mime, source: item.source, sensitive: false });
  } catch (e) {
    // Surface the failure (metadata only) instead of dropping the item silently.
    logFailure('image', `read failed: ${String((e as Error)?.message ?? e).slice(0, 60)}`);
  } finally {
    CrossboardNative?.discard(item.path);
  }
}

function logFailure(kind: 'text' | 'image', reason: string): void {
  const entry: SendLog = { id: ++seq, kind, source: 'app', bytes: 0, ok: false, ms: 0, at: Date.now(), reason };
  set({ sends: [entry, ...state.sends].slice(0, 20) });
}

let nativeAttached = false;
export function attachNative(): void {
  if (!CrossboardNative || nativeAttached) return;
  nativeAttached = true;
  CrossboardNative.addListener('onItem', enqueue);
  for (const item of CrossboardNative.drain()) enqueue(item);
}

/** Starts the foreground service once paired, after asking for the permissions it needs. */
export async function startBackgroundSync(): Promise<void> {
  if (!CrossboardNative || Platform.OS !== 'android' || !state.hub) return;
  const wanted = [PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS, PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES].filter(Boolean);
  await PermissionsAndroid.requestMultiple(wanted);
  await CrossboardNative.startService();
  CrossboardNative.setOption('autoScreenshots', CrossboardNative.status().autoScreenshots); // re-apply after grants
}

export async function forget(): Promise<void> {
  await CrossboardNative?.stopService();
  link?.unpair();
  link = null;
  await saveHub(null);
  set({ hub: null, status: 'idle', welcome: null });
}

export function useCrossboard(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// Lazy to avoid importing expo-device before polyfills.
function deviceName(): string {
  try {
    const Device = require('expo-device');
    return String(Device.deviceName ?? Device.modelName ?? 'Android phone').slice(0, 40);
  } catch {
    return 'Android phone';
  }
}
function deviceModel(): string {
  try {
    const Device = require('expo-device');
    return `${Device.manufacturer ?? ''} ${Device.modelName ?? ''}`.trim().slice(0, 60);
  } catch {
    return '';
  }
}
