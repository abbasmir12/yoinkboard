// Privacy gate shared by the assistant and the agent bridge: phone sensitivity flag + local secret filter.
import { CATEGORY_LABEL, scanSecrets, type SecretCategory } from './secret-filter.js';

export interface GateResult {
  readonly ok: boolean;
  readonly categories: readonly SecretCategory[];
  /** Human label with articles for "it contains …", e.g. "an API key, a password" or "private data". */
  readonly what: string;
}

const ARTICLE: Record<SecretCategory, 'a' | 'an'> = { card: 'a', otp: 'a', api_key: 'an', private_key: 'a', jwt: 'an', password: 'a' };

export function privacyGate(input: { readonly sensitive: boolean; readonly text: string }): GateResult {
  const scan = scanSecrets(input.text);
  return {
    ok: !input.sensitive && !scan.flagged,
    categories: scan.categories,
    what: scan.categories.map((c) => `${ARTICLE[c]} ${CATEGORY_LABEL[c]}`).join(', ') || 'private data',
  };
}
