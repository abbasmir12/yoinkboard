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
  const h: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` };
  if (isOpenRouter(c)) {
    h['HTTP-Referer'] = 'https://github.com/crossboard';
    h['X-Title'] = 'Crossboard';
  }
  return h;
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
  opts: { messages: readonly ChatMessage[]; maxTokens: number; signal?: AbortSignal; onDelta: (text: string) => void },
): Promise<{ firstTokenMs: number | null; totalMs: number; model: string }> {
  const t0 = performance.now();
  const body: Record<string, unknown> = { model: c.model, messages: opts.messages, stream: true, max_tokens: opts.maxTokens, temperature: 0.3 };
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
