// Local secret filter. Returns categories only, never the matched values (design: S4).
export type SecretCategory = 'card' | 'otp' | 'api_key' | 'private_key' | 'jwt' | 'password';

export interface SecretScan {
  readonly flagged: boolean;
  readonly categories: readonly SecretCategory[];
}

export const CATEGORY_LABEL: Record<SecretCategory, string> = {
  card: 'card number',
  otp: 'one-time code',
  api_key: 'API key',
  private_key: 'private key',
  jwt: 'access token',
  password: 'password',
};

const API_KEY = [
  /\bsk-(?:or-|proj-|ant-)?[A-Za-z0-9_-]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/,
];
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const PASSWORD = /\b(?:password|passwd|pwd|passcode|pin)\s*[:=]\s*\S{3,}/i;
const OTP = /\b(?:otp|code|passcode|verification|verify|2fa|one[- ]time)\b[^\n\d]{0,40}\b(\d{4,8})\b|\b(\d{4,8})\b[^\n\d]{0,30}\b(?:is your|is the)\b[^\n]{0,30}\b(?:code|otp|pin)\b/i;
const CARD_CANDIDATE = /\b(?:\d[ -]?){12,18}\d\b/g;

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function hasCard(text: string): boolean {
  for (const m of text.matchAll(CARD_CANDIDATE)) {
    const digits = m[0].replace(/[ -]/g, '');
    if (digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && luhnValid(digits)) return true;
  }
  return false;
}

export function scanSecrets(text: string): SecretScan {
  const t = text.length > 200_000 ? text.slice(0, 200_000) : text;
  const found = new Set<SecretCategory>();
  if (hasCard(t)) found.add('card');
  if (OTP.test(t)) found.add('otp');
  if (API_KEY.some((re) => re.test(t))) found.add('api_key');
  if (PRIVATE_KEY.test(t)) found.add('private_key');
  if (JWT.test(t)) found.add('jwt');
  if (PASSWORD.test(t)) found.add('password');
  const categories = [...found];
  return { flagged: categories.length > 0, categories };
}
