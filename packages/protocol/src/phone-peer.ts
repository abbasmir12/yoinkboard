// Phone side of a connection, IO-free. Used by the Android app and by tools/fake-phone.
import { toB64url } from './bytes.js';
import { planItem, type ItemMeta } from './chunking.js';
import { PROTOCOL_VERSION, type ErrorCode } from './constants.js';
import { InitiatorHandshake, type KeyPair } from './handshake.js';
import type { ItemAck, Message, Welcome } from './messages.js';
import { decodeMessage, encodeMessage } from './plaintext.js';
import { err, ok, type Result } from './result.js';
import { TransportReceiver, TransportSender } from './transport.js';

export type PhoneMode =
  | { readonly mode: 'pair'; readonly token: Uint8Array; readonly deviceName: string; readonly model: string }
  | { readonly mode: 'resume' };

export type PhoneEvent =
  | { readonly type: 'handshake.ok'; readonly hubName: string }
  | { readonly type: 'welcome'; readonly welcome: Welcome }
  | { readonly type: 'item.ack'; readonly ack: ItemAck }
  | { readonly type: 'pong'; readonly t: number; readonly echo: number }
  | { readonly type: 'unpaired' }
  | { readonly type: 'error'; readonly code: ErrorCode; readonly message: string };

export interface PeerOutput<E> {
  readonly send: Uint8Array[];
  readonly events: E[];
  readonly close?: { readonly code: ErrorCode; readonly reason: string };
}

export type PhoneState = 'init' | 'awaitHs2' | 'awaitWelcome' | 'open' | 'closed';

export interface PhonePeerOptions {
  readonly staticKey: KeyPair;
  readonly hubPublicKey: Uint8Array;
  readonly mode: PhoneMode;
  /** Injectable for fixed test vectors. */
  readonly ephemeral?: KeyPair;
}

export class PhonePeer {
  private readonly hs: InitiatorHandshake;
  private tx: TransportSender | null = null;
  private rx: TransportReceiver | null = null;
  private _state: PhoneState = 'init';
  private _welcome: Welcome | null = null;

  constructor(private readonly opts: PhonePeerOptions) {
    this.hs = new InitiatorHandshake(opts.staticKey, opts.hubPublicKey, opts.ephemeral);
  }

  get state(): PhoneState {
    return this._state;
  }

  get welcome(): Welcome | null {
    return this._welcome;
  }

  /** First frame to send after the socket opens. */
  start(): Uint8Array {
    if (this._state !== 'init') throw new Error('already started');
    this._state = 'awaitHs2';
    return this.hs.writeHs1();
  }

  receive(frame: Uint8Array): PeerOutput<PhoneEvent> {
    switch (this._state) {
      case 'awaitHs2':
        return this.onHs2(frame);
      case 'awaitWelcome':
      case 'open':
        return this.onTransport(frame);
      default:
        return this.close('bad_message', `unexpected frame in state ${this._state}`);
    }
  }

  /**
   * Frames for one item: offer followed by its chunks.
   * Every returned frame has already consumed a transport counter, so the caller MUST send all of
   * them, in order, before sending anything else. Skipping one makes the hub close the connection.
   */
  sendItem(bytes: Uint8Array, meta: ItemMeta, itemId?: string): Result<{ itemId: string; frames: Uint8Array[] }> {
    if (this._state !== 'open' || !this.tx) return err('bad_message', 'connection not open');
    const planned = planItem(bytes, meta, itemId);
    if (!planned.ok) return planned;
    const { offer, chunks } = planned.value;
    const frames = [this.tx.seal(encodeMessage(offer))];
    chunks.forEach((body, index) => {
      frames.push(this.tx!.seal(encodeMessage({ type: 'item.chunk', itemId: offer.itemId, index }, body)));
    });
    return ok({ itemId: offer.itemId, frames });
  }

  ping(t: number): Uint8Array {
    return this.seal({ type: 'ping', t });
  }

  /**
   * Seals an arbitrary message without planning or validation. For tools/fake-phone (including
   * the rogue-device agents) and tests that need to send crafted or out-of-order messages.
   * The real phone app must use sendItem().
   */
  sealRaw(msg: Message, body?: Uint8Array): Uint8Array {
    if (this._state !== 'open' || !this.tx) throw new Error('connection not open');
    return this.tx.seal(encodeMessage(msg, body));
  }

  unpair(): Uint8Array {
    const frame = this.seal({ type: 'unpair' });
    this._state = 'closed';
    return frame;
  }

  private seal(msg: Message): Uint8Array {
    if (!this.tx || this._state === 'closed') throw new Error('connection not open');
    return this.tx.seal(encodeMessage(msg));
  }

  private onHs2(frame: Uint8Array): PeerOutput<PhoneEvent> {
    const info = this.hs.readHs2(frame);
    if (!info.ok) return this.close(info.error.code, info.error.message);
    if (info.value.v !== PROTOCOL_VERSION) return this.close('unsupported_version', `hub speaks v${info.value.v}`);
    const mode = this.opts.mode;
    const hs3 = this.hs.writeHs3(
      mode.mode === 'pair'
        ? { v: PROTOCOL_VERSION, mode: 'pair', token: toB64url(mode.token), deviceName: mode.deviceName, model: mode.model }
        : { v: PROTOCOL_VERSION, mode: 'resume' },
    );
    const keys = this.hs.split();
    this.tx = new TransportSender(keys.send);
    this.rx = new TransportReceiver(keys.receive);
    this._state = 'awaitWelcome';
    return { send: [hs3], events: [{ type: 'handshake.ok', hubName: info.value.hubName }] };
  }

  private onTransport(frame: Uint8Array): PeerOutput<PhoneEvent> {
    const plain = this.rx!.open(frame);
    if (!plain.ok) return this.close(plain.error.code, plain.error.message);
    const decoded = decodeMessage(plain.value);
    if (!decoded.ok) {
      return { send: [this.seal({ type: 'error', code: decoded.error.code, message: decoded.error.message })], events: [] };
    }
    const { msg } = decoded.value;

    if (this._state === 'awaitWelcome') {
      if (msg.type === 'welcome') {
        this._welcome = msg;
        this._state = 'open';
        return { send: [], events: [{ type: 'welcome', welcome: msg }] };
      }
      if (msg.type === 'error') return this.close(msg.code, msg.message, [{ type: 'error', code: msg.code, message: msg.message }]);
      return this.close('bad_message', `expected welcome, got ${msg.type}`);
    }

    switch (msg.type) {
      case 'item.ack':
        return { send: [], events: [{ type: 'item.ack', ack: msg }] };
      case 'ping':
        return { send: [this.seal({ type: 'pong', t: Date.now(), echo: msg.t })], events: [] };
      case 'pong':
        return { send: [], events: [{ type: 'pong', t: msg.t, echo: msg.echo }] };
      case 'unpair':
        return this.close('unknown_device', 'hub unpaired this phone', [{ type: 'unpaired' }]);
      case 'error':
        return { send: [], events: [{ type: 'error', code: msg.code, message: msg.message }] };
      default:
        return { send: [this.seal({ type: 'error', code: 'bad_message', message: `phone does not accept ${msg.type}` })], events: [] };
    }
  }

  private close(code: ErrorCode, reason: string, events: PhoneEvent[] = []): PeerOutput<PhoneEvent> {
    this._state = 'closed';
    return { send: [], events, close: { code, reason } };
  }
}
