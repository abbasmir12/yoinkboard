// A phone that speaks the real protocol over a real WebSocket. Used by network tests, the demo
// replay, the rogue-device agents, and judges who don't have an Android phone.
import { WebSocket } from 'ws';
import {
  PhonePeer,
  type ItemAck,
  type ItemMeta,
  type KeyPair,
  type Message,
  type PhoneEvent,
  type PhoneMode,
  type Welcome,
} from '@crossboard/protocol';

export interface FakePhoneOptions {
  readonly host: string;
  readonly port: number;
  readonly hubPublicKey: Uint8Array;
  readonly staticKey: KeyPair;
  readonly mode: PhoneMode;
  readonly timeoutMs?: number;
}

export type FakePhoneEvent = PhoneEvent | { readonly type: 'socket.closed'; readonly code: number; readonly reason: string };

function toBytes(data: unknown): Uint8Array {
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data as Buffer[]));
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  const b = data as Buffer;
  return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
}

export class FakePhone {
  readonly events: FakePhoneEvent[] = [];
  private readonly listeners = new Set<(e: FakePhoneEvent) => void>();
  private lastSent: Uint8Array | null = null;

  private constructor(
    private readonly ws: WebSocket,
    readonly peer: PhonePeer,
  ) {}

  /**
   * Opens a socket and does NOT run the handshake. Only `sendFrame` is meaningful; replies from
   * the hub are recorded as `socket.closed` / ignored. For attacking pre-handshake parsing.
   */
  static connectRaw(host: string, port: number, hubPublicKey: Uint8Array, timeoutMs = 5000): Promise<FakePhone> {
    const peer = new PhonePeer({ staticKey: { secretKey: new Uint8Array(32), publicKey: new Uint8Array(32) }, hubPublicKey, mode: { mode: 'resume' } });
    const ws = new WebSocket(`ws://${host}:${port}`, { perMessageDeflate: false, handshakeTimeout: timeoutMs });
    const phone = new FakePhone(ws, peer);
    return new Promise((resolve, reject) => {
      ws.on('open', () => resolve(phone));
      ws.on('message', () => phone.emit({ type: 'error', code: 'bad_message', message: 'raw socket received a frame' }));
      ws.on('close', (code, reason) => phone.emit({ type: 'socket.closed', code, reason: reason.toString().slice(0, 64) }));
      ws.on('error', (e) => reject(e));
    });
  }

  /** Opens the socket, runs the handshake, and resolves once `welcome` arrives. */
  static connect(opts: FakePhoneOptions): Promise<FakePhone> {
    const timeoutMs = opts.timeoutMs ?? 5000;
    const peer = new PhonePeer({ staticKey: opts.staticKey, hubPublicKey: opts.hubPublicKey, mode: opts.mode });
    const ws = new WebSocket(`ws://${opts.host}:${opts.port}`, { perMessageDeflate: false, handshakeTimeout: timeoutMs });
    const phone = new FakePhone(ws, peer);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('timed out waiting for welcome'));
      }, timeoutMs);
      const settle = (e: FakePhoneEvent) => {
        if (e.type !== 'welcome' && e.type !== 'error' && e.type !== 'socket.closed') return;
        clearTimeout(timer);
        phone.listeners.delete(settle);
        if (e.type === 'welcome') resolve(phone);
        else reject(new Error(e.type === 'error' ? `${e.code}: ${e.message}` : `socket closed (${e.code} ${e.reason})`));
      };
      phone.listeners.add(settle);
      ws.on('open', () => phone.sendFrame(peer.start()));
      ws.on('message', (data) => phone.onFrame(toBytes(data)));
      ws.on('close', (code, reason) => phone.emit({ type: 'socket.closed', code, reason: reason.toString().slice(0, 64) }));
      ws.on('error', () => {
        /* 'close' follows */
      });
    });
  }

  get welcome(): Welcome {
    return this.peer.welcome!;
  }

  get isOpen(): boolean {
    return this.ws.readyState === WebSocket.OPEN && this.peer.state === 'open';
  }

  /** Sends one item and resolves with the hub's ack. */
  async sendItem(bytes: Uint8Array, meta: ItemMeta, timeoutMs = 5000): Promise<ItemAck> {
    const r = this.peer.sendItem(bytes, meta);
    if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
    const ack = this.waitFor((e) => e.type === 'item.ack' && e.ack.itemId === r.value.itemId, timeoutMs);
    for (const f of r.value.frames) this.sendFrame(f);
    const e = await ack;
    return (e as Extract<FakePhoneEvent, { type: 'item.ack' }>).ack;
  }

  sendText(text: string, source: ItemMeta['source'] = 'fake'): Promise<ItemAck> {
    return this.sendItem(new TextEncoder().encode(text), { kind: 'text', mime: 'text/plain', source, sensitive: false, createdAt: Date.now() });
  }

  // ---- low-level, for attack scenarios ---------------------------------------------------

  /** Seals and sends an arbitrary (possibly invalid) message. */
  sendRaw(msg: Message, body?: Uint8Array): void {
    this.sendFrame(this.peer.sealRaw(msg, body));
  }

  /** Sends bytes exactly as given (no encryption). */
  sendFrame(frame: Uint8Array): void {
    this.lastSent = frame;
    this.ws.send(frame);
  }

  /** Re-sends the previous frame verbatim (replay attack). */
  replayLast(): void {
    if (this.lastSent) this.ws.send(this.lastSent);
  }

  ping(): void {
    this.sendFrame(this.peer.ping(Date.now()));
  }

  unpair(): void {
    this.sendFrame(this.peer.unpair());
  }

  waitFor(pred: (e: FakePhoneEvent) => boolean, timeoutMs = 5000): Promise<FakePhoneEvent> {
    const seen = this.events.find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(l);
        reject(new Error('timed out waiting for event'));
      }, timeoutMs);
      const l = (e: FakePhoneEvent) => {
        if (!pred(e)) return;
        clearTimeout(timer);
        this.listeners.delete(l);
        resolve(e);
      };
      this.listeners.add(l);
    });
  }

  close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve) => {
      this.ws.once('close', () => resolve());
      this.ws.close(1000);
    });
  }

  private onFrame(frame: Uint8Array): void {
    if (this.peer.state === 'closed') return;
    const out = this.peer.receive(frame);
    for (const f of out.send) this.sendFrame(f);
    for (const e of out.events) this.emit(e);
    if (out.close) this.ws.close(1000);
  }

  private emit(e: FakePhoneEvent): void {
    this.events.push(e);
    for (const l of [...this.listeners]) l(e);
  }
}
