// crossboard://pair?v=1&h=<host>&p=<port>&k=<hubPk b64url>&t=<token b64url>&n=<hub name>&x=<expiresAt ms>
// Hand-rolled (no URL / URLSearchParams) so it behaves identically in Hermes.
import { fromB64url, toB64url } from './bytes.js';
import { LIMITS, PROTOCOL_VERSION } from './constants.js';
import { err, ok, type Result } from './result.js';

export const PAIRING_URI_PREFIX = 'crossboard://pair?';

export interface PairingPayload {
  readonly v: number;
  readonly host: string;
  readonly port: number;
  readonly hubPublicKey: Uint8Array;
  readonly token: Uint8Array;
  readonly hubName: string;
  readonly expiresAt: number;
}

const KEYS = ['v', 'h', 'p', 'k', 't', 'n', 'x'] as const;

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const HOSTNAME = /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

export function isValidHost(host: string): boolean {
  return IPV4.test(host) || HOSTNAME.test(host);
}

export function isValidHubName(name: string): boolean {
  return name.length >= 1 && name.length <= LIMITS.maxHubNameLength && !CONTROL.test(name);
}

export function encodePairingUri(p: PairingPayload): string {
  const values: Record<(typeof KEYS)[number], string> = {
    v: String(p.v),
    h: p.host,
    p: String(p.port),
    k: toB64url(p.hubPublicKey),
    t: toB64url(p.token),
    n: p.hubName,
    x: String(p.expiresAt),
  };
  return PAIRING_URI_PREFIX + KEYS.map((k) => `${k}=${encodeURIComponent(values[k])}`).join('&');
}

export function decodePairingUri(uri: string): Result<PairingPayload> {
  if (uri.length > LIMITS.maxPairingUriLength) return err('too_large', 'pairing URI too long');
  if (!uri.startsWith(PAIRING_URI_PREFIX)) return err('bad_message', 'not a Crossboard pairing URI');

  const fields = new Map<string, string>();
  for (const part of uri.slice(PAIRING_URI_PREFIX.length).split('&')) {
    const eq = part.indexOf('=');
    if (eq <= 0) return err('bad_message', 'malformed parameter');
    const key = part.slice(0, eq);
    if (!(KEYS as readonly string[]).includes(key)) return err('bad_message', `unknown parameter '${key.slice(0, 8)}'`);
    if (fields.has(key)) return err('bad_message', `duplicate parameter '${key}'`);
    let value: string;
    try {
      value = decodeURIComponent(part.slice(eq + 1));
    } catch {
      return err('bad_message', `bad encoding in '${key}'`);
    }
    fields.set(key, value);
  }
  for (const k of KEYS) if (!fields.has(k)) return err('bad_message', `missing parameter '${k}'`);
  const get = (k: (typeof KEYS)[number]) => fields.get(k)!;

  if (!/^[1-9]\d{0,3}$/.test(get('v'))) return err('bad_message', 'bad version');
  const v = Number(get('v'));
  if (v !== PROTOCOL_VERSION) return err('unsupported_version', `unsupported protocol version ${v}`);

  const host = get('h');
  if (!isValidHost(host)) return err('bad_message', 'bad host');

  if (!/^[1-9]\d{0,4}$/.test(get('p'))) return err('bad_message', 'bad port');
  const port = Number(get('p'));
  if (port > 65_535) return err('bad_message', 'bad port');

  const hubPublicKey = fromB64url(get('k'));
  if (!hubPublicKey || hubPublicKey.length !== 32) return err('bad_message', 'bad hub key');

  const token = fromB64url(get('t'));
  if (!token || token.length !== 16) return err('bad_message', 'bad token');

  const hubName = get('n');
  if (!isValidHubName(hubName)) return err('bad_message', 'bad hub name');

  if (!/^(0|[1-9]\d{0,14})$/.test(get('x'))) return err('bad_message', 'bad expiry');
  const expiresAt = Number(get('x'));

  return ok({ v, host, port, hubPublicKey, token, hubName, expiresAt });
}
