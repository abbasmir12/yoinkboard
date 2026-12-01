// Talks to the Yoinkboard desktop app's agent bridge (127.0.0.1 + bearer token from the bridge file).
// The bridge file is re-read on every call, so restarting the app or toggling the bridge just works.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

export const BridgeFileSchema = z.strictObject({
  v: z.literal(1),
  port: z.number().int().min(1).max(65535),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  pid: z.number().int().nonnegative(),
});

const PhoneMetaSchema = z.object({
  number: z.number().int(),
  name: z.string().max(200),
  colour: z.string().max(16),
  online: z.boolean(),
  latest: z.object({ kind: z.enum(['text', 'image']), size: z.number(), source: z.string().max(32), ageSec: z.number() }).nullable(),
});
export const PhonesSchema = z.object({ hubName: z.string().max(200), phones: z.array(PhoneMetaSchema).max(16) });
export type Phones = z.infer<typeof PhonesSchema>;

export const ItemResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    phone: z.object({ number: z.number().int(), name: z.string().max(200) }),
    item: z.object({ kind: z.enum(['text', 'image']), source: z.string().max(32), size: z.number(), ageSec: z.number() }),
    text: z.string().optional(),
    truncated: z.boolean().optional(),
    ocrText: z.string().optional(),
    image: z.object({ mime: z.literal('image/jpeg'), base64: z.string() }).optional(),
  }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(['no_item', 'no_phone', 'blocked', 'unchecked', 'timeout']),
    message: z.string().max(500),
    categories: z.array(z.string().max(32)).max(10).optional(),
  }),
]);
export type ItemResult = z.infer<typeof ItemResultSchema>;

export interface ItemQuery {
  readonly phone?: number | undefined;
  readonly includeImage?: boolean | undefined;
  readonly waitMs?: number | undefined;
}

/** What the MCP tools need. The HTTP implementation is below; tests use a fake. */
export interface Bridge {
  phones(client: string): Promise<Phones>;
  item(q: ItemQuery, client: string): Promise<ItemResult>;
}

/** Thrown with a message meant for the agent (and the user), never a stack. */
export class BridgeUnavailable extends Error {}

export const UNAVAILABLE =
  "Yoinkboard isn't reachable. Ask the user to open the Yoinkboard desktop app and turn on Settings → Coding agents (MCP).";

export function defaultBridgeFile(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home = homedir()): string {
  if (env.CROSSBOARD_BRIDGE_FILE) return env.CROSSBOARD_BRIDGE_FILE;
  // Same folder as Electron's app.getPath('appData') + 'Crossboard' (ADR-015: codename kept in data paths).
  const base =
    platform === 'win32'
      ? env.APPDATA ?? join(home, 'AppData', 'Roaming')
      : platform === 'darwin'
        ? join(home, 'Library', 'Application Support')
        : env.XDG_CONFIG_HOME ?? join(home, '.config');
  return join(base, 'Crossboard', 'agent-bridge.json');
}

export class HttpBridge implements Bridge {
  constructor(private readonly file: string = defaultBridgeFile()) {}

  async phones(client: string): Promise<Phones> {
    return PhonesSchema.parse(await this.request('GET', '/v1/phones', undefined, 10_000, client));
  }

  async item(q: ItemQuery, client: string): Promise<ItemResult> {
    const body = { ...(q.phone !== undefined ? { phone: q.phone } : {}), includeImage: q.includeImage ?? true, waitMs: q.waitMs ?? 0 };
    return ItemResultSchema.parse(await this.request('POST', '/v1/item', body, (q.waitMs ?? 0) + 45_000, client));
  }

  private async request(method: 'GET' | 'POST', path: string, body: object | undefined, timeoutMs: number, client: string): Promise<unknown> {
    let cfg: z.infer<typeof BridgeFileSchema>;
    try {
      cfg = BridgeFileSchema.parse(JSON.parse(await readFile(this.file, 'utf8')));
    } catch {
      throw new BridgeUnavailable(UNAVAILABLE);
    }
    let res: Response;
    try {
      res = await fetch(`http://127.0.0.1:${cfg.port}${path}`, {
        method,
        headers: { authorization: `Bearer ${cfg.token}`, 'x-yoinkboard-client': client.slice(0, 40), ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new BridgeUnavailable(UNAVAILABLE); // app quit without removing the file, or bridge just turned off
    }
    if (res.status === 401) throw new BridgeUnavailable('The Yoinkboard app rejected the request (its token changed). Try again in a moment.');
    if (!res.ok) throw new BridgeUnavailable(`The Yoinkboard app answered ${res.status}.`);
    return res.json();
  }
}
