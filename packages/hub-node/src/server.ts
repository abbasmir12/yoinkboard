// WebSocket transport for the IO-free Hub. Shared by the Electron app, the headless hub CLI,
// the MCP server and network tests. Never logs or emits item content.
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { ERROR_CODES, LIMITS, type ErrorCode, type PeerOutput } from '@crossboard/protocol';
import { Hub, type HubEvent, type HubOptions, type HubPeer } from '@crossboard/hub';
import { pickLanAddress } from './net.js';

export interface HubServerOptions extends HubOptions {
  /** Interface to bind. Default 0.0.0.0 (all). */
  readonly host?: string;
  /** Port to bind. 0 = ephemeral (tests). */
  readonly port?: number;
  readonly onEvent?: (event: HubEvent) => void;
}

/** WebSocket close codes 4000+ map 1:1 to protocol error codes. */
export const closeCodeFor = (code: ErrorCode): number => 4000 + ERROR_CODES.indexOf(code);
export const errorCodeForClose = (wsCode: number): ErrorCode | null => ERROR_CODES[wsCode - 4000] ?? null;

export function toBytes(data: RawData): Uint8Array {
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

export class HubServer {
  readonly hub: Hub;
  private readonly opts: HubServerOptions;
  private wss: WebSocketServer | null = null;
  private readonly sockets = new Map<HubPeer, WebSocket>();
  private timer: NodeJS.Timeout | null = null;

  constructor(opts: HubServerOptions) {
    this.opts = opts;
    this.hub = new Hub(opts);
  }

  async listen(): Promise<{ host: string; port: number }> {
    const wss = new WebSocketServer({
      host: this.opts.host ?? '0.0.0.0',
      port: this.opts.port ?? 0,
      maxPayload: LIMITS.maxFrameBytes, // ws rejects bigger frames before buffering them
      perMessageDeflate: false, // ciphertext doesn't compress; avoids CPU and compression oracles
    });
    this.wss = wss;
    await once(wss, 'listening');
    wss.on('connection', (ws) => this.onConnection(ws));
    this.timer = setInterval(() => this.checkTimeouts(), 1000);
    this.timer.unref();
    return { host: this.opts.host ?? '0.0.0.0', port: this.port };
  }

  get port(): number {
    return (this.wss?.address() as AddressInfo | null)?.port ?? 0;
  }

  /** Issues a new single-use token and returns the QR URI, using a reachable LAN address. */
  pairingUri(host: string = this.advertisedHost()): string {
    return this.hub.pairingUri(host, this.port);
  }

  advertisedHost(): string {
    const bound = this.opts.host ?? '0.0.0.0';
    return bound === '0.0.0.0' ? pickLanAddress() ?? '127.0.0.1' : bound;
  }

  /** Unpairs from the laptop side: tells open connections, then closes them. */
  unpair(deviceId: string): void {
    for (const { peer, frame } of this.hub.unpair(deviceId)) {
      const ws = this.sockets.get(peer);
      if (!ws) continue;
      ws.send(frame, () => ws.close(closeCodeFor('unknown_device'), 'unpaired'));
    }
    this.opts.onEvent?.({ type: 'unpaired', deviceId });
  }

  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    for (const ws of this.sockets.values()) ws.terminate();
    this.sockets.clear();
    if (this.wss) await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
    this.wss = null;
  }

  private onConnection(ws: WebSocket): void {
    const peer = this.hub.createPeer();
    this.sockets.set(peer, ws);
    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        this.apply(peer, ws, { send: [], events: [], close: { code: 'bad_message', reason: 'text frames not allowed' } });
        return;
      }
      this.apply(peer, ws, peer.receive(toBytes(data)));
    });
    ws.on('close', () => {
      this.apply(peer, ws, peer.disconnected());
      this.sockets.delete(peer);
    });
    ws.on('error', () => {
      // 'close' always follows; details may include peer data, so they are not logged.
    });
  }

  private apply(_peer: HubPeer, ws: WebSocket, out: PeerOutput<HubEvent>): void {
    for (const frame of out.send) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
    for (const event of out.events) this.opts.onEvent?.(event);
    if (out.close && ws.readyState === WebSocket.OPEN) ws.close(closeCodeFor(out.close.code), out.close.code);
  }

  private checkTimeouts(): void {
    for (const [peer, ws] of this.sockets) {
      const out = peer.checkTimeout();
      if (out) this.apply(peer, ws, out);
    }
  }
}
