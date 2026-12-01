// PURE: AI provider profiles chosen in the desktop Settings (ADR-016). Any OpenAI-compatible endpoint.
// The API key is NOT part of the profile: the app stores it separately, encrypted, and never sends it
// to a renderer. See `publicView`.
import { z } from 'zod';
import type { AiConfig } from './config.js';

export const PROVIDERS = ['openrouter', 'ollama', 'custom'] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface ProviderPreset {
  readonly label: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly needsKey: boolean;
  readonly hint: string;
}

export const PRESETS: Record<Provider, ProviderPreset> = {
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash-lite',
    needsKey: true,
    hint: 'Hundreds of models with one key. The default model is cheap, fast and reads screenshots.',
  },
  ollama: {
    label: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5vl:7b',
    needsKey: false,
    hint: 'Runs on this computer, so nothing leaves it. Pick a vision model (e.g. qwen2.5vl, llava, gemma3) to analyse screenshots.',
  },
  custom: {
    label: 'Custom',
    baseUrl: '',
    model: '',
    needsKey: false,
    hint: 'Any OpenAI-compatible API: LM Studio, vLLM, OpenAI, Groq, Together, Azure…',
  },
};

const LIMIT = { url: 300, model: 200, key: 500 } as const;

/** http is allowed only for this machine and private networks (local LLM servers); everything else needs https. */
export function checkBaseUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const s = raw.trim().replace(/\/+$/, '');
  if (!s) return { ok: false, error: 'Enter a base URL.' };
  if (s.length > LIMIT.url) return { ok: false, error: 'That URL is too long.' };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: 'That is not a valid URL.' };
  }
  if (u.username || u.password) return { ok: false, error: 'Put the key in the API key field, not in the URL.' };
  if (u.search || u.hash) return { ok: false, error: 'The base URL cannot contain ? or #.' };
  if (u.protocol === 'https:') return { ok: true, url: s };
  if (u.protocol === 'http:' && isLocalHost(u.hostname)) return { ok: true, url: s };
  if (u.protocol === 'http:') return { ok: false, error: 'Use https, or http only for this computer or your local network.' };
  return { ok: false, error: 'The URL must start with https:// (or http:// for a local server).' };
}

export function isLocalHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

const modelName = z.string().trim().max(LIMIT.model).regex(/^[^\s<>"'`]*$/, 'Model names have no spaces or quotes.');

/** Persisted in settings.json (no key). */
export const AiProfileSchema = z.strictObject({
  provider: z.enum(PROVIDERS),
  baseUrl: z.string().max(LIMIT.url),
  model: modelName,
  /** Empty = use `model` for the decision step too. */
  decisionModel: modelName.default(''),
});
export type AiProfile = z.infer<typeof AiProfileSchema>;

export const defaultProfile = (p: Provider = 'openrouter'): AiProfile => ({ provider: p, baseUrl: PRESETS[p].baseUrl, model: PRESETS[p].model, decisionModel: '' });

/** What the Settings form sends. `key` semantics: undefined = keep the stored key, '' = remove it. */
export const AiSaveRequestSchema = z.strictObject({
  provider: z.enum(PROVIDERS),
  baseUrl: z.string().max(LIMIT.url),
  model: modelName,
  decisionModel: modelName.default(''),
  key: z.string().max(LIMIT.key).optional(),
});
export type AiSaveRequest = z.infer<typeof AiSaveRequestSchema>;

export type ValidatedSave = { ok: true; profile: AiProfile; key: string | undefined } | { ok: false; error: string };

export function validateSave(input: unknown): ValidatedSave {
  const r = AiSaveRequestSchema.safeParse(input);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Invalid settings.' };
  const url = checkBaseUrl(r.data.baseUrl);
  if (!url.ok) return url;
  if (!r.data.model) return { ok: false, error: 'Enter a model name.' };
  const key = r.data.key === undefined ? undefined : r.data.key.trim();
  if (key !== undefined && /\s/.test(key)) return { ok: false, error: 'The API key cannot contain spaces.' };
  return { ok: true, profile: { provider: r.data.provider, baseUrl: url.url, model: r.data.model, decisionModel: r.data.decisionModel }, key };
}

/** Profile + stored key → runtime config. OpenRouter keeps the env fallback chain (ADR-010). */
export function aiConfigFromProfile(p: AiProfile, apiKey: string, fallbackModels: readonly string[] = []): AiConfig {
  const key = apiKey.trim();
  const url = checkBaseUrl(p.baseUrl);
  const needsKey = PRESETS[p.provider].needsKey;
  return {
    enabled: url.ok && p.model.length > 0 && (!needsKey || key.length > 0),
    baseUrl: url.ok ? url.url : '',
    apiKey: key,
    model: p.model,
    fallbackModels: p.provider === 'openrouter' ? fallbackModels : [],
    decisionModel: p.decisionModel || p.model,
  };
}

/** Safe to send to a renderer and to log: never contains the key. */
export interface AiPublicView {
  readonly provider: Provider;
  readonly baseUrl: string;
  readonly model: string;
  readonly decisionModel: string;
  readonly hasKey: boolean;
  /** Where the active config came from. */
  readonly source: 'settings' | 'env' | 'default';
  readonly enabled: boolean;
  /** true when items would go to this computer or the local network only. */
  readonly local: boolean;
  readonly host: string;
}

export function publicView(p: AiProfile, cfg: AiConfig, source: AiPublicView['source']): AiPublicView {
  let host = '';
  try {
    host = new URL(cfg.baseUrl).hostname;
  } catch {
    /* invalid URL: empty host */
  }
  return {
    provider: p.provider,
    baseUrl: p.baseUrl,
    model: p.model,
    decisionModel: p.decisionModel,
    hasKey: cfg.apiKey.length > 0,
    source,
    enabled: cfg.enabled,
    local: host !== '' && isLocalHost(host),
    host,
  };
}

/**
 * Which key to use for a (possibly new) endpoint. A stored key is reused only for the SAME host it was
 * saved for, so changing the URL can never send your OpenRouter key to some other server.
 */
export function keyFor(target: { baseUrl: string; key: string | undefined }, stored: { baseUrl: string; key: string }): string {
  if (target.key !== undefined) return target.key;
  const host = (u: string) => {
    try {
      return new URL(u).host.toLowerCase();
    } catch {
      return null;
    }
  };
  const a = host(target.baseUrl);
  return a !== null && a === host(stored.baseUrl) ? stored.key : '';
}

/** Guess the provider of an env-configured endpoint, so the form opens on the right tab. */
export function providerForUrl(url: string): Provider {
  if (/openrouter\.ai/.test(url)) return 'openrouter';
  if (/:11434(\/|$)/.test(url)) return 'ollama';
  return 'custom';
}
