// PURE: recognises a copied link (YouTube or any website) without any model (spec link-actions).
// Only http(s). Tracking parameters are removed. The host is shown in ASCII (punycode), so a lookalike
// domain such as "уoutube.com" (Cyrillic у) is visible as xn--… instead of passing as youtube.com.

export type LinkKind = 'youtube' | 'web';

export interface LinkInfo {
  readonly kind: LinkKind;
  /** Cleaned URL that would be opened. */
  readonly url: string;
  /** ASCII hostname without "www.", e.g. "youtube.com" or "xn--outube-xyz.com". */
  readonly host: string;
  /** Host contains an IDN label (xn--): shown with a warning. */
  readonly lookalike: boolean;
  readonly youtube?: { readonly id: string; readonly startSec?: number; readonly shorts: boolean };
  /** The URL carries something that looks like a credential (token=, key=, reset link…): never send it to an AI. */
  readonly privateParams: boolean;
}

const MAX_URL = 2048;
const TRACKING = /^(utm_[a-z]+|si|fbclid|gclid|dclid|msclkid|igshid|mc_[a-z]+|ref_src|feature|pp|_hsenc|_hsmi|yclid)$/i;
const PRIVATE_PARAM = /^(token|access_token|id_token|refresh_token|auth|authorization|key|api_key|apikey|code|otp|password|pass|pwd|secret|sig|signature|session|sessionid|sid|reset|invite|magic|ticket|x-amz-signature|x-amz-credential)$/i;
const YT_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'youtube-nocookie.com']);
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Parses YouTube's t= / start= ("90", "90s", "1m30s", "1h2m3s"). */
export function parseStart(v: string | null): number | undefined {
  if (!v) return undefined;
  if (/^\d{1,6}s?$/.test(v)) return Number.parseInt(v, 10);
  const m = /^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s)?$/.exec(v);
  if (!m || (!m[1] && !m[2] && !m[3])) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/**
 * The copied text counts as a link if, trimmed, it is a single URL, or a short message (≤ 300 chars)
 * containing exactly one URL ("Check this out https://youtu.be/…").
 */
export function detectLink(text: string): LinkInfo | null {
  const t = text.trim();
  if (!t || t.length > MAX_URL + 300) return null;
  let candidate: string | null = null;
  if (!/\s/.test(t)) candidate = t;
  else if (t.length <= 300) {
    const found = t.match(/\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi) ?? [];
    if (found.length === 1) candidate = found[0]!.replace(/[).,!?;:]+$/, '');
  }
  if (!candidate) return null;
  if (/^www\./i.test(candidate)) candidate = `https://${candidate}`;
  if (!/^https?:\/\//i.test(candidate) || candidate.length > MAX_URL) return null;
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null; // https://youtube.com@evil.example style tricks
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') && host !== 'localhost') return null;

  const privateParams = [...u.searchParams.keys()].some((k) => PRIVATE_PARAM.test(k)) || /\/(reset|verify|magic|invite|auth)[-_/]/i.test(u.pathname);
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.hash = u.hash.length > 200 ? '' : u.hash;

  const bare = host.replace(/^www\./, '');
  const base = { host: bare, lookalike: bare.split('.').some((l) => l.startsWith('xn--')), privateParams };
  const yt = YT_HOSTS.has(bare) ? youtube(u, bare) : null;
  if (yt) return { kind: 'youtube', ...base, url: yt.url, youtube: yt.info };
  return { kind: 'web', ...base, url: u.toString() };
}

function youtube(u: URL, host: string): { url: string; info: NonNullable<LinkInfo['youtube']> } | null {
  let id: string | null = null;
  let shorts = false;
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') id = parts[0] ?? null;
  else if (parts[0] === 'watch') id = u.searchParams.get('v');
  else if (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') {
    id = parts[1] ?? null;
    shorts = parts[0] === 'shorts';
  }
  if (!id || !YT_ID.test(id)) return null; // channels, playlists, search: treat as an ordinary website
  const startSec = parseStart(u.searchParams.get('t') ?? u.searchParams.get('start'));
  const url = shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}${startSec ? `&t=${startSec}s` : ''}`;
  return { url, info: startSec !== undefined ? { id, startSec, shorts } : { id, shorts } };
}

/** What the popup asks out loud. */
export function linkQuestion(l: LinkInfo, deviceFirstName: string): string {
  if (l.kind === 'youtube') return `You copied a YouTube video on ${deviceFirstName}. Want me to open it here?`;
  return `You copied a link to ${l.host}. Want me to open it?`;
}

export const fmtStart = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}`) + `:${String(s % 60).padStart(2, '0')}`;
