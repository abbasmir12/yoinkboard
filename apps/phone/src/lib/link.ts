// One connection to the hub: PhonePeer (pure protocol) over React Native's WebSocket.
// Logs only metadata. Never logs item content.
import { fromB64url, PhonePeer, type ItemMeta, type KeyPair, type PhoneMode, type Welcome } from '@crossboard/protocol';
import type { PairedHub } from './identity';

export type LinkStatus = 'idle' | 'connecting' | 'open' | 'closed';

export interface SendResult {
  readonly ok: boolean;
  readonly ms: number;
  readonly reason?: string;
}

type Waiter = { itemId: string; t0: number; resolve: (r: SendResult) => void; timer: ReturnType<typeof setTimeout> };

export class HubLink {
  private ws: WebSocket | null = null;
  private peer: PhonePeer | null = null;
  private waiters = new Map<string, Waiter>();
  status: LinkStatus = 'idle';
  welcome: Welcome | null = null;
  lastError: string | null = null;
  onChange: () => void = () => {};
  onUnpaired: () => void = () => {};

  constructor(
    private readonly key: KeyPair,
    private readonly hub: PairedHub,
  ) {}

  /** Resolves on welcome, rejects on handshake/auth failure. */
  connect(mode: PhoneMode, timeoutMs = 6000): Promise<Welcome> {
    this.close();
    const peer = new PhonePeer({ staticKey: this.key, hubPublicKey: fromB64url(this.hub.publicKey)!, mode });
    this.peer = peer;
    const ws = new WebSocket(`ws://${this.hub.host}:${this.hub.port}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.set('connecting', null);

    return new Promise<Welcome>((resolve, reject) => {
      let settled = false;
      const settle = (err: string | null, w?: Welcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          this.set('closed', err);
          reject(new Error(err));
        } else resolve(w!);
      };
      const timer = setTimeout(() => {
        ws.close();
        settle('Timed out. Is the laptop on the same Wi-Fi?');
      }, timeoutMs);

      ws.onopen = () => this.sendFrame(peer.start());
      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer) || this.peer !== peer) return;
        const out = peer.receive(new Uint8Array(ev.data));
        for (const f of out.send) this.sendFrame(f);
        for (const e of out.events) {
          if (e.type === 'welcome') {
            this.welcome = e.welcome;
            this.set('open', null);
            settle(null, e.welcome);
          } else if (e.type === 'item.ack') {
            const w = this.waiters.get(e.ack.itemId);
            if (w) {
              clearTimeout(w.timer);
              this.waiters.delete(e.ack.itemId);
              w.resolve({ ok: e.ack.status === 'stored', ms: Date.now() - w.t0, ...(e.ack.reason ? { reason: e.ack.reason } : {}) });
            }
          } else if (e.type === 'error') {
            settle(friendlyError(e.code));
            this.lastError = friendlyError(e.code);
          } else if (e.type === 'unpaired') {
            this.onUnpaired();
          }
        }
        if (out.close) ws.close();
      };
      ws.onerror = () => settle(`Can't reach ${this.hub.host}:${this.hub.port}`);
      ws.onclose = () => {
        for (const w of this.waiters.values()) w.resolve({ ok: false, ms: Date.now() - w.t0, reason: 'disconnected' });
        this.waiters.clear();
        if (this.ws === ws) this.set('closed', this.lastError);
        settle(this.lastError ?? 'Connection closed');
      };
    });
  }

  send(bytes: Uint8Array, meta: ItemMeta, timeoutMs = 15000): Promise<SendResult> {
    const t0 = Date.now();
    if (!this.peer || this.status !== 'open') return Promise.resolve({ ok: false, ms: 0, reason: 'not connected' });
    const planned = this.peer.sendItem(bytes, meta);
    if (!planned.ok) return Promise.resolve({ ok: false, ms: 0, reason: planned.error.code });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(planned.value.itemId);
        resolve({ ok: false, ms: Date.now() - t0, reason: 'timeout' });
      }, timeoutMs);
      this.waiters.set(planned.value.itemId, { itemId: planned.value.itemId, t0, resolve, timer });
      for (const f of planned.value.frames) this.sendFrame(f);
    });
  }

  unpair(): void {
    if (this.peer && this.status === 'open') this.sendFrame(this.peer.unpair());
    setTimeout(() => this.close(), 200);
  }

  close(): void {
    const ws = this.ws;
    this.ws = null;
    this.peer = null;
    ws?.close();
    if (this.status !== 'idle') this.set('closed', this.lastError);
  }

  private sendFrame(frame: Uint8Array): void {
    // Send an exact-length ArrayBuffer (subarray views would otherwise send the whole backing buffer).
    const exact = frame.byteOffset === 0 && frame.byteLength === frame.buffer.byteLength ? frame : frame.slice();
    this.ws?.send(exact.buffer as ArrayBuffer);
  }

  private set(status: LinkStatus, error: string | null): void {
    this.status = status;
    this.lastError = error;
    this.onChange();
  }
}

function friendlyError(code: string): string {
  switch (code) {
    case 'bad_token':
      return 'That pairing code expired or was already used. Show a new QR on the laptop.';
    case 'unknown_device':
      return 'The laptop no longer knows this phone. Pair again.';
    case 'registry_full':
      return 'The laptop already has 9 phones paired.';
    case 'handshake_failed':
      return 'This is not the laptop you paired with.';
    default:
      return `Hub error: ${code}`;
  }
}
