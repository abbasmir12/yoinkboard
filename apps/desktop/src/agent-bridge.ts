// Agent bridge (spec agent-bridge): a loopback-only HTTP endpoint that lets the local MCP server
// fetch the latest phone item after the privacy gate. Off by default. Never logs content.
import { randomBytes } from 'node:crypto';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { nativeImage } from 'electron';
import { utf8Decode } from '@crossboard/protocol';
import { findByNumber, type Hub, type SlotItem } from '@crossboard/hub';
import {
  BRIDGE,
  ItemRequestSchema,
  buildItemResult,
  checkRequest,
  emptyResult,
  noticeText,
  phonesMeta,
  sanitizeClient,
  selectSlot,
  type BridgeFile,
  type ItemContent,
} from './core/agent-bridge.js';
import type { MlWorker } from './ml.js';

export interface AgentBridgeDeps {
  readonly hub: () => Hub;
  readonly ml: MlWorker;
  /** Path of agent-bridge.json in the user-data folder. */
  readonly file: string;
  readonly log: (o: object) => void;
  readonly notice: (message: string) => void;
}

interface Waiter {
  readonly phone: number | undefined;
  readonly after: number;
  readonly resolve: (s: SlotItem | undefined) => void;
  readonly timer: NodeJS.Timeout;
}

const MAX_WAITERS = 4;

export class AgentBridge {
  private server: Server | null = null;
  private port = 0;
  private token = '';
  private readonly waiters = new Set<Waiter>();
  /** OCR per item id, so a repeated fetch of the same screenshot is instant. Holds the last few only. */
  private readonly ocrCache = new Map<string, Promise<string | null>>();

  constructor(private readonly d: AgentBridgeDeps) {}

  get running(): boolean {
    return this.server !== null;
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.token = randomBytes(BRIDGE.tokenBytes).toString('base64url');
    const s = createServer((req, res) => void this.handle(req, res).catch(() => this.json(res, 500, { error: 'internal' })));
    s.requestTimeout = BRIDGE.maxWaitMs + 10_000;
    await new Promise<void>((resolve, reject) => {
      s.once('error', reject);
      s.listen(0, '127.0.0.1', () => resolve());
    });
    this.server = s;
    this.port = (s.address() as AddressInfo).port;
    const file: BridgeFile = { v: 1, port: this.port, token: this.token, pid: process.pid };
    writeFileSync(this.d.file, JSON.stringify(file), { mode: 0o600 });
    try {
      chmodSync(this.d.file, 0o600);
    } catch {
      /* Windows: the user-data folder is already per-user */
    }
    this.d.log({ type: 'bridge.on', port: this.port });
  }

  /** Synchronous file removal first, so it also works from will-quit. */
  stop(): void {
    rmSync(this.d.file, { force: true });
    for (const w of this.waiters) {
      clearTimeout(w.timer);
      w.resolve(undefined);
    }
    this.waiters.clear();
    this.server?.close();
    this.server?.closeAllConnections();
    if (this.server) this.d.log({ type: 'bridge.off' });
    this.server = null;
    this.token = '';
  }

  /** Called on every item.stored hub event. Wakes matching wait_for_item calls. */
  onItemStored(): void {
    for (const w of [...this.waiters]) {
      const s = selectSlot(this.d.hub(), w.phone, w.after);
      if (!s) continue;
      clearTimeout(w.timer);
      this.waiters.delete(w);
      w.resolve(s);
    }
  }

  // ---- HTTP ---------------------------------------------------------------------------------
  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const check = checkRequest({ host: req.headers.host, origin: req.headers.origin, authorization: req.headers.authorization }, { port: this.port, token: this.token });
    if (!check.ok) {
      this.d.log({ type: 'bridge.denied', status: check.status });
      req.resume();
      return this.json(res, check.status, { error: 'denied' });
    }
    const client = sanitizeClient(header(req, 'x-yoinkboard-client'));
    const url = req.url ?? '';

    if (req.method === 'GET' && url === '/v1/phones') {
      req.resume();
      return this.json(res, 200, phonesMeta(this.d.hub(), Date.now()));
    }
    if (req.method !== 'POST' || url !== '/v1/item') {
      req.resume();
      return this.json(res, 404, { error: 'not found' });
    }

    const body = await readBody(req, BRIDGE.maxBodyBytes);
    if (body === null) return this.json(res, 413, { error: 'body too large' });
    let parsed: unknown;
    try {
      parsed = JSON.parse(body || '{}');
    } catch {
      return this.json(res, 400, { error: 'bad json' });
    }
    const r = ItemRequestSchema.safeParse(parsed);
    if (!r.success) return this.json(res, 400, { error: 'bad request' });
    const { phone, includeImage, waitMs } = r.data;

    const t0 = performance.now();
    const hub = this.d.hub();
    let slot: SlotItem | undefined;
    if (waitMs > 0) {
      if (this.waiters.size >= MAX_WAITERS) return this.json(res, 429, { error: 'too many waiting calls' });
      slot = await this.wait(phone, Date.now(), waitMs, res);
    } else slot = selectSlot(hub, phone);

    const dev = slot ? hub.device(slot.deviceId) : undefined;
    if (!slot || !dev) {
      const result = emptyResult(phone, phone === undefined || !!findByNumber(hub.registry, phone), waitMs > 0);
      this.d.log({ type: 'bridge.item', client, outcome: result.ok ? 'sent' : result.reason });
      return this.json(res, 200, result);
    }
    const content = await this.content(slot, includeImage);
    const result = buildItemResult({ slot, phone: { number: dev.number, name: dev.name }, now: Date.now(), content });
    this.d.log({
      type: 'bridge.item',
      client,
      itemId: slot.itemId,
      kind: slot.kind,
      size: slot.size,
      outcome: result.ok ? 'sent' : result.reason,
      image: result.ok && !!result.image,
      ms: Math.round(performance.now() - t0),
    });
    this.d.notice(noticeText(client, result, dev.number, slot.kind));
    return this.json(res, 200, result);
  }

  private wait(phone: number | undefined, after: number, ms: number, res: ServerResponse): Promise<SlotItem | undefined> {
    return new Promise((resolve) => {
      const w: Waiter = {
        phone,
        after,
        resolve,
        timer: setTimeout(() => {
          this.waiters.delete(w);
          resolve(undefined);
        }, ms),
      };
      this.waiters.add(w);
      res.once('close', () => {
        // Client gave up (agent cancelled the tool call): stop waiting.
        if (!this.waiters.delete(w)) return;
        clearTimeout(w.timer);
        resolve(undefined);
      });
    });
  }

  private async content(slot: SlotItem, includeImage: boolean): Promise<ItemContent> {
    if (slot.kind === 'text') return { kind: 'text', text: utf8Decode(slot.bytes) };
    const ocrText = await this.ocr(slot);
    return { kind: 'image', ocrText, image: includeImage && ocrText !== null ? toJpeg(slot.bytes) : null };
  }

  /** null = OCR failed; the result builder then refuses the image (Req 4.2). */
  private ocr(slot: SlotItem): Promise<string | null> {
    let p = this.ocrCache.get(slot.itemId);
    if (!p) {
      const t0 = performance.now();
      p = this.d.ml.ocr(slot.bytes).then((r) => {
        this.d.log({ type: 'bridge.ocr', itemId: slot.itemId, ok: r.ok, ms: Math.round(performance.now() - t0) });
        return r.ok ? r.text ?? '' : null;
      });
      this.ocrCache.set(slot.itemId, p);
      while (this.ocrCache.size > 6) this.ocrCache.delete(this.ocrCache.keys().next().value!);
    }
    return p;
  }

  private json(res: ServerResponse, status: number, body: object): void {
    if (res.headersSent || res.destroyed) return;
    const data = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(data) });
    res.end(data);
  }
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

/** Reads at most `max` bytes. Returns null (and stops reading) if the body is larger. */
function readBody(req: IncomingMessage, max: number): Promise<string | null> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > max) {
    req.resume();
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (c: Buffer) => {
      total += c.length;
      if (total > max) {
        req.removeAllListeners('data');
        req.resume();
        resolve(null);
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(total > max ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

/** Downscale to BRIDGE.imageMaxPx on the long side and re-encode as JPEG (Req 4.3). */
function toJpeg(bytes: Uint8Array): { mime: 'image/jpeg'; base64: string } | null {
  const img = nativeImage.createFromBuffer(Buffer.from(bytes));
  if (img.isEmpty()) return null;
  const { width, height } = img.getSize();
  const scale = Math.min(1, BRIDGE.imageMaxPx / Math.max(width, height));
  const out = scale < 1 ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' }) : img;
  return { mime: 'image/jpeg', base64: out.toJPEG(85).toString('base64') };
}
