// Hub core: shared state (registry, tokens, slots) + one IO-free HubPeer per connection.
// The Electron app, fake-phone tests, MCP server and demo replay all drive this same code.
import {
  LIMITS,
  PROTOCOL_VERSION,
  Reassembler,
  ResponderHandshake,
  TransportReceiver,
  TransportSender,
  decodeMessage,
  encodePairingUri,
  encodeMessage,
  type ErrorCode,
  type ItemKind,
  type ItemSource,
  type KeyPair,
  type Message,
  type MimeType,
  type PeerOutput,
} from '@crossboard/protocol';
import { findById, findByPublicKey, pairDevice, unpairDevice, emptyRegistry, type PairedDevice, type Registry } from './registry.js';
import { resolvePasteTarget, type PasteRequest, type PasteTarget } from './resolve.js';
import { Slots, type SlotItem } from './slots.js';
import { PairingTokens, type IssuedToken } from './tokens.js';

/** Events carry metadata only, never content (privacy steering). */
export type HubEvent =
  | { readonly type: 'paired'; readonly deviceId: string; readonly deviceNumber: number; readonly isNew: boolean }
  | { readonly type: 'connected'; readonly deviceId: string; readonly deviceNumber: number }
  | {
      readonly type: 'item.stored';
      readonly deviceId: string;
      readonly itemId: string;
      readonly kind: ItemKind;
      readonly mime: MimeType;
      readonly size: number;
      readonly source: ItemSource;
      readonly sensitive: boolean;
      readonly receivedAt: number;
    }
  | { readonly type: 'item.rejected'; readonly deviceId: string; readonly itemId: string; readonly reason: ErrorCode }
  | { readonly type: 'unpaired'; readonly deviceId: string }
  /** `disconnected` = the socket closed normally (not a protocol error). */
  | { readonly type: 'closed'; readonly deviceId: string | null; readonly code: ErrorCode | 'disconnected'; readonly reason: string };

export interface HubOptions {
  readonly identity: KeyPair;
  readonly hubName: string;
  readonly registry?: Registry;
  readonly now?: () => number;
  /** Called after every registry change so the app can persist it. */
  readonly onRegistryChange?: (registry: Registry) => void;
}

export class Hub {
  readonly identity: KeyPair;
  readonly hubName: string;
  readonly slots = new Slots();
  readonly tokens = new PairingTokens();
  readonly now: () => number;
  private _registry: Registry;
  private readonly peers = new Set<HubPeer>();
  private readonly onRegistryChange: ((r: Registry) => void) | undefined;

  constructor(opts: HubOptions) {
    this.identity = opts.identity;
    this.hubName = opts.hubName;
    this._registry = opts.registry ?? emptyRegistry;
    this.now = opts.now ?? Date.now;
    this.onRegistryChange = opts.onRegistryChange;
  }

  get registry(): Registry {
    return this._registry;
  }

  /** @internal used by HubPeer */
  setRegistry(next: Registry): void {
    this._registry = next;
    this.onRegistryChange?.(next);
  }

  issuePairingToken(token?: Uint8Array): IssuedToken {
    return this.tokens.issue(this.now(), token);
  }

  /** Issues a fresh token and returns the QR URI. Invalidates any previous QR. */
  pairingUri(host: string, port: number): string {
    const { token, expiresAt } = this.issuePairingToken();
    return encodePairingUri({ v: PROTOCOL_VERSION, host, port, hubPublicKey: this.identity.publicKey, token, hubName: this.hubName, expiresAt });
  }

  createPeer(): HubPeer {
    const peer = new HubPeer(this);
    this.peers.add(peer);
    return peer;
  }

  /** @internal */
  forgetPeer(peer: HubPeer): void {
    this.peers.delete(peer);
  }

  connectedDeviceIds(): string[] {
    return [...this.peers].filter((p) => p.state === 'open' && p.deviceId).map((p) => p.deviceId!);
  }

  /**
   * Unpairs a device from the laptop side. Returns, per open connection of that device, the
   * frame to send (an `unpair` message) before the app closes the socket.
   */
  unpair(deviceId: string): { peer: HubPeer; frame: Uint8Array }[] {
    this.setRegistry(unpairDevice(this._registry, deviceId));
    this.slots.clear(deviceId);
    const out: { peer: HubPeer; frame: Uint8Array }[] = [];
    for (const peer of this.peers) {
      if (peer.deviceId === deviceId && peer.state === 'open') out.push({ peer, frame: peer.sendUnpairAndClose() });
    }
    return out;
  }

  resolvePaste(request: PasteRequest): PasteTarget {
    return resolvePasteTarget(this._registry, this.slots.metas(), request);
  }

  device(deviceId: string): PairedDevice | undefined {
    return findById(this._registry, deviceId);
  }
}

export type HubPeerState = 'awaitHs1' | 'awaitHs3' | 'open' | 'closed';

export class HubPeer {
  private readonly hs: ResponderHandshake;
  private tx: TransportSender | null = null;
  private rx: TransportReceiver | null = null;
  private _state: HubPeerState = 'awaitHs1';
  private _deviceId: string | null = null;
  private readonly inflight = new Map<string, Reassembler>();
  private readonly createdAt: number;

  constructor(private readonly hub: Hub) {
    this.hs = new ResponderHandshake(hub.identity);
    this.createdAt = hub.now();
  }

  get state(): HubPeerState {
    return this._state;
  }

  get deviceId(): string | null {
    return this._deviceId;
  }

  /** Call periodically; closes connections stuck in the handshake (Req 2.6). */
  checkTimeout(now: number = this.hub.now()): PeerOutput<HubEvent> | null {
    if ((this._state === 'awaitHs1' || this._state === 'awaitHs3') && now - this.createdAt > LIMITS.handshakeTimeoutMs) {
      return this.close('timeout', 'handshake timed out');
    }
    return null;
  }

  /** The socket closed underneath us. */
  disconnected(): PeerOutput<HubEvent> {
    if (this._state === 'closed') return { send: [], events: [] };
    const deviceId = this._deviceId;
    this.finish();
    return { send: [], events: [{ type: 'closed', deviceId, code: 'disconnected', reason: 'socket closed' }] };
  }

  receive(frame: Uint8Array): PeerOutput<HubEvent> {
    if (frame.length > LIMITS.maxFrameBytes) return this.close('too_large', 'frame too large');
    switch (this._state) {
      case 'awaitHs1':
        return this.onHs1(frame);
      case 'awaitHs3':
        return this.onHs3(frame);
      case 'open':
        return this.onTransport(frame);
      default:
        return { send: [], events: [], close: { code: 'bad_message', reason: 'connection closed' } };
    }
  }

  /** @internal */
  sendUnpairAndClose(): Uint8Array {
    const frame = this.seal({ type: 'unpair' });
    this.finish();
    return frame;
  }

  private onHs1(frame: Uint8Array): PeerOutput<HubEvent> {
    const r = this.hs.readHs1(frame);
    if (!r.ok) return this.close(r.error.code, r.error.message);
    const hs2 = this.hs.writeHs2({ v: PROTOCOL_VERSION, hubName: this.hub.hubName });
    this._state = 'awaitHs3';
    return { send: [hs2], events: [] };
  }

  private onHs3(frame: Uint8Array): PeerOutput<HubEvent> {
    const r = this.hs.readHs3(frame);
    if (!r.ok) return this.close(r.error.code, r.error.message);
    const keys = this.hs.split();
    this.tx = new TransportSender(keys.send);
    this.rx = new TransportReceiver(keys.receive);
    const { phonePublicKey, auth } = r.value;

    if (auth.v !== PROTOCOL_VERSION) return this.reject('unsupported_version', `hub speaks v${PROTOCOL_VERSION}`);

    let device: PairedDevice;
    const events: HubEvent[] = [];
    if (auth.mode === 'pair') {
      if (!this.hub.tokens.consume(auth.token, this.hub.now())) return this.reject('bad_token', 'pairing code invalid or expired');
      const paired = pairDevice(this.hub.registry, phonePublicKey, auth.deviceName, auth.model, this.hub.now());
      if (!paired.ok) return this.reject(paired.error.code, paired.error.message);
      this.hub.setRegistry(paired.value.registry);
      device = paired.value.device;
      events.push({ type: 'paired', deviceId: device.deviceId, deviceNumber: device.number, isNew: paired.value.isNew });
    } else {
      const known = findByPublicKey(this.hub.registry, phonePublicKey);
      if (!known) return this.reject('unknown_device', 'this phone is not paired');
      device = known;
    }

    this._deviceId = device.deviceId;
    this._state = 'open';
    events.push({ type: 'connected', deviceId: device.deviceId, deviceNumber: device.number });
    const welcome = this.seal({
      type: 'welcome',
      deviceId: device.deviceId,
      deviceNumber: device.number,
      colour: device.colour,
      hubName: this.hub.hubName,
    });
    return { send: [welcome], events };
  }

  private onTransport(frame: Uint8Array): PeerOutput<HubEvent> {
    // A device can be unpaired from another connection or the UI while this one is open.
    if (!this.hub.device(this._deviceId!)) return this.close('unknown_device', 'device was unpaired');

    const plain = this.rx!.open(frame);
    if (!plain.ok) return this.close(plain.error.code, plain.error.message); // never answer a forged frame
    const decoded = decodeMessage(plain.value);
    if (!decoded.ok) return this.reply({ type: 'error', code: decoded.error.code, message: decoded.error.message });
    const { msg, body } = decoded.value;

    switch (msg.type) {
      case 'item.offer': {
        if (this.inflight.has(msg.itemId)) return this.ackRejected(msg.itemId, 'bad_message');
        if (this.inflight.size >= LIMITS.maxInflightItems) return this.ackRejected(msg.itemId, 'too_many_inflight');
        const r = Reassembler.create(msg);
        if (!r.ok) return this.ackRejected(msg.itemId, r.error.code);
        this.inflight.set(msg.itemId, r.value);
        return { send: [], events: [] };
      }
      case 'item.chunk': {
        const r = this.inflight.get(msg.itemId);
        if (!r) return this.ackRejected(msg.itemId, 'bad_message');
        const accepted = r.accept(msg.index, body);
        if (!accepted.ok) {
          this.inflight.delete(msg.itemId);
          return this.ackRejected(msg.itemId, accepted.error.code);
        }
        if (accepted.value === 'partial') return { send: [], events: [] };
        this.inflight.delete(msg.itemId);
        const bytes = r.finish();
        if (!bytes.ok) return this.ackRejected(msg.itemId, bytes.error.code);
        const o = r.offer;
        const item: SlotItem = {
          deviceId: this._deviceId!,
          itemId: o.itemId,
          kind: o.kind,
          mime: o.mime,
          size: o.size,
          source: o.source,
          sensitive: o.sensitive,
          createdAt: o.createdAt,
          receivedAt: this.hub.now(),
          bytes: bytes.value,
        };
        this.hub.slots.set(item);
        const { bytes: _bytes, createdAt: _c, ...meta } = item;
        return {
          send: [this.seal({ type: 'item.ack', itemId: o.itemId, status: 'stored' })],
          events: [{ type: 'item.stored', ...meta }],
        };
      }
      case 'ping':
        return this.reply({ type: 'pong', t: this.hub.now(), echo: msg.t });
      case 'pong':
        return { send: [], events: [] };
      case 'unpair': {
        const deviceId = this._deviceId!;
        this.hub.setRegistry(unpairDevice(this.hub.registry, deviceId));
        this.hub.slots.clear(deviceId);
        const out = this.close('unknown_device', 'phone unpaired');
        return { ...out, events: [{ type: 'unpaired', deviceId }, ...out.events] };
      }
      case 'error':
        return this.close(msg.code, 'peer reported an error');
      default:
        return this.reply({ type: 'error', code: 'bad_message', message: `hub does not accept ${msg.type}` });
    }
  }

  private seal(msg: Message): Uint8Array {
    return this.tx!.seal(encodeMessage(msg));
  }

  private reply(msg: Message): PeerOutput<HubEvent> {
    return { send: [this.seal(msg)], events: [] };
  }

  private ackRejected(itemId: string, reason: ErrorCode): PeerOutput<HubEvent> {
    return {
      send: [this.seal({ type: 'item.ack', itemId, status: 'rejected', reason })],
      events: [{ type: 'item.rejected', deviceId: this._deviceId!, itemId, reason }],
    };
  }

  /** Sends an encrypted error (keys exist after HS3), then closes. */
  private reject(code: ErrorCode, message: string): PeerOutput<HubEvent> {
    const frame = this.seal({ type: 'error', code, message });
    const out = this.close(code, message);
    return { ...out, send: [frame] };
  }

  private close(code: ErrorCode, reason: string): PeerOutput<HubEvent> {
    const deviceId = this._deviceId;
    this.finish();
    return { send: [], events: [{ type: 'closed', deviceId, code, reason }], close: { code, reason } };
  }

  private finish(): void {
    this._state = 'closed';
    this.inflight.clear();
    this.hub.forgetPeer(this);
  }
}
