// Minimal OpenAI-compatible Chat Completions client (fetch only; works in Node and Electron).
import { isOpenRouter, type AiConfig } from './config.js';

export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string | readonly ContentPart[];
}

export class AiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

function headers(c: AiConfig): Record<string, string> {
  // Local servers (Ollama, LM Studio) need no key: send no Authorization header at all.
  const h: Record<string, string> = { 'Content-Type': 'application/json', ...(c.apiKey ? { Authorization: `Bearer ${c.apiKey}` } : {}) };
  if (isOpenRouter(c)) {
    h['HTTP-Referer'] = 'https://github.com/crossboard';
    h['X-Title'] = 'Yoinkboard';
  }
  return h;
}

/** Model ids from GET {baseUrl}/models (OpenAI-compatible). Used only to suggest names in Settings. */
export async function listModels(c: AiConfig, timeoutMs = 6000): Promise<string[]> {
  const res = await fetch(`${c.baseUrl}/models`, { headers: headers(c), signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new AiError(`HTTP ${res.status}`, res.status);
  const j = (await res.json()) as { data?: { id?: unknown }[]; models?: { name?: unknown }[] };
  const ids = (j.data ?? []).map((m) => m.id).concat((j.models ?? []).map((m) => m.name));
  return [...new Set(ids.filter((x): x is string => typeof x === 'string' && x.length <= 200))].sort().slice(0, 1000);
}

/** One tiny request with no user content, to check base URL, key and model together. */
export async function testConnection(c: AiConfig, timeoutMs = 15000): Promise<{ ok: true; ms: number; model: string } | { ok: false; error: string }> {
  const t0 = performance.now();
  try {
    const res = await post(c, { model: c.model, messages: [{ role: 'user', content: 'Reply with: OK' }], max_tokens: 5, temperature: 0 }, AbortSignal.timeout(timeoutMs));
    const j = (await res.json()) as { model?: string };
    return { ok: true, ms: Math.round(performance.now() - t0), model: j.model ?? c.model };
  } catch (e) {
    const err = e as Error;
    if (err.name === 'TimeoutError') return { ok: false, error: 'No answer in 15 s.' };
    if (err instanceof AiError) return { ok: false, error: err.message };
    return { ok: false, error: "Can't reach that address. Is the server running?" };
  }
}

async function post(c: AiConfig, body: object, signal: AbortSignal): Promise<Response> {
  const res = await fetch(`${c.baseUrl}/chat/completions`, { method: 'POST', headers: headers(c), body: JSON.stringify(body), signal });
  if (!res.ok) {
    // The body may echo our prompt; keep only the status and the provider's short error message.
    let msg = `HTTP ${res.status}`;
    try {
      const j = (await res.json()) as { error?: { message?: string } };
      if (j.error?.message) msg += `: ${j.error.message.slice(0, 120)}`;
    } catch {
      /* ignore */
    }
    throw new AiError(msg, res.status);
  }
  return res;
}

/** Single JSON-schema-constrained completion. Returns the raw message text. */
export async function chatJson(
  c: AiConfig,
  opts: { model: string; messages: readonly ChatMessage[]; schemaName: string; schema: object; maxTokens: number; timeoutMs: number },
): Promise<{ text: string; ms: number; model: string }> {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const res = await post(
      c,
      {
        model: opts.model,
        messages: opts.messages,
        temperature: 0,
        max_tokens: opts.maxTokens,
        response_format: { type: 'json_schema', json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
      },
      ctrl.signal,
    );
    const j = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
    return { text: j.choices?.[0]?.message?.content ?? '', ms: performance.now() - t0, model: j.model ?? opts.model };
  } finally {
    clearTimeout(timer);
  }
}

/** Streams a completion (SSE). Calls onDelta for each text delta; resolves with timings. */
export async function chatStream(
  c: AiConfig,
  opts: { messages: readonly ChatMessage[]; maxTokens: number; signal?: AbortSignal; onDelta: (text: string) => void; webSearch?: boolean },
): Promise<{ firstTokenMs: number | null; totalMs: number; model: string }> {
  const t0 = performance.now();
  const body: Record<string, unknown> = { model: c.model, messages: opts.messages, stream: true, max_tokens: opts.maxTokens, temperature: 0.3 };
  // OpenRouter server tool: OpenRouter runs the search; we never fetch the page ourselves.
  if (opts.webSearch && isOpenRouter(c)) body.tools = [{ type: 'openrouter:web_search' }];
  if (isOpenRouter(c) && c.fallbackModels.length) body.models = [c.model, ...c.fallbackModels];
  const res = await post(c, body, opts.signal ?? new AbortController().signal);
  if (!res.body) throw new AiError('no response body');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let first: number | null = null;
  let model = c.model;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const j = JSON.parse(data) as { model?: string; choices?: { delta?: { content?: string } }[]; error?: { message?: string } };
        if (j.error) throw new AiError(j.error.message?.slice(0, 120) ?? 'stream error');
        if (j.model) model = j.model;
        const d = j.choices?.[0]?.delta?.content;
        if (d) {
          first ??= performance.now() - t0;
          opts.onDelta(d);
        }
      } catch (e) {
        if (e instanceof AiError) throw e;
        /* keep-alive comments / partial JSON: ignore */
      }
    }
  }
  return { firstTokenMs: first, totalMs: performance.now() - t0, model };
}
