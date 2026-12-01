// Voice-first assistant orchestrator (spec voice-assistant). Runs in the Electron main process.
// Pipeline order (ai-pipeline steering): transcript → decision model (metadata only) → secret filter → analysis.
import { BrowserWindow, ipcMain, nativeImage, screen, session, shell } from 'electron';
import { join } from 'node:path';
import { utf8Decode, type MimeType } from '@crossboard/protocol';
import type { Hub, SlotItem } from '@crossboard/hub';
import {
  ANALYSIS_SYSTEM,
  DECISION_JSON_SCHEMA,
  analysisUserText,
  buildDecisionRequest,
  chatJson,
  chatStream,
  fallbackDecision,
  next,
  parseDecision,
  privacyGate,
  detectLink,
  fmtStart,
  isOpenRouter,
  linkQuestion,
  type LinkInfo,
  wrapData,
  type AEvent,
  type AState,
  type AiConfig,
  type ChatMessage,
  type ContentPart,
  type Decision,
} from '@crossboard/ai';
import type { MlWorker } from './ml.js';

export interface AssistantDeps {
  readonly appRoot: string;
  readonly hub: () => Hub;
  readonly ml: MlWorker;
  /** Read on every use, so a provider change in Settings applies without a restart. */
  readonly ai: () => AiConfig;
  readonly settings: () => { voice: boolean; assistant: boolean };
  readonly log: (o: object) => void;
}

/**
 * A conversation keeps its OWN copy of its items. Hub slots hold only the latest item per phone,
 * so a new screenshot from the same phone must not pull the rug out from under an open chat.
 */
interface SItem {
  readonly itemId: string;
  readonly deviceId: string;
  readonly kind: 'text' | 'image';
  readonly mime: MimeType;
  readonly bytes: Uint8Array;
  readonly sensitive: boolean;
  readonly source: string;
  readonly size: number;
  readonly ocr: Promise<string> | null;
  /** Copied text that is a link (spec link-actions). Detected locally, no model involved. */
  readonly link: LinkInfo | null;
}

interface Session {
  readonly deviceName: string;
  readonly question: string;
  readonly items: SItem[];
  state: AState;
  reasked: boolean;
  instruction: string;
  /** Follow-up turns after the first composite user message. */
  history: ChatMessage[];
  /** An item that arrived during the conversation, waiting for Add / Ask separately / dismiss. */
  pending: SItem | null;
  abort: AbortController | null;
  startedAt: number;
}

const W = 400;
const DEFAULT_INSTRUCTION = 'Explain what this is and what I might want to do with it.';

export class Assistant {
  private win: BrowserWindow | null = null;
  private s: Session | null = null;
  private dismissTimer: NodeJS.Timeout | null = null;

  constructor(private readonly d: AssistantDeps) {
    // Microphone (and clipboard write for "Copy") only for the assistant popup.
    const allow = (wc: Electron.WebContents | null, perm: string) =>
      (perm === 'media' || perm === 'clipboard-sanitized-write') && !!this.win && wc?.id === this.win.webContents.id;
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allow(wc, perm)));
    session.defaultSession.setPermissionCheckHandler((wc, perm) => allow(wc, perm));

    ipcMain.handle('as:analyze', () => this.event({ type: 'analyzeClicked' }));
    ipcMain.handle('as:dismiss', () => this.close('dismissed'));
    ipcMain.handle('as:mic', () => this.event({ type: 'micClicked' }));
    ipcMain.handle('as:spoken', () => this.event({ type: 'spoken' }));
    ipcMain.handle('as:noSpeech', () => this.event({ type: 'noSpeech' }));
    ipcMain.handle('as:audio', (_e, pcm: unknown) => this.onAudio(pcm));
    ipcMain.handle('as:followUp', (_e, text: unknown) => this.onFollowUp(typeof text === 'string' ? text.slice(0, 1000) : ''));
    ipcMain.handle('as:hover', (_e, on: unknown) => (on ? this.clearDismiss() : this.armDismiss()));
    ipcMain.handle('as:resize', (_e, h: unknown) => this.resize(typeof h === 'number' ? h : 220));
    ipcMain.handle('as:incoming', (_e, action: unknown) => this.onIncoming(action));
    ipcMain.handle('as:open', () => this.openLink('click'));
  }

  // ---- entry point: a new item arrived ------------------------------------------------------
  onItemStored(deviceId: string, itemId: string): void {
    const hub = this.d.hub();
    const slot = hub.slots.get(deviceId);
    const dev = hub.device(deviceId);
    if (!slot || !dev || slot.itemId !== itemId) return;
    const item = this.capture(slot);
    // Links get their popup even with the AI assistant off: opening one needs no AI.
    if (!this.d.settings().assistant && !item.link) return;

    // In a conversation: offer it in the tray instead of hijacking the chat.
    const st = this.s?.state;
    if (this.s && (st === 'answering' || st === 'chatting' || st === 'gating')) {
      this.s.pending = item;
      this.send('incoming', {
        device: { number: dev.number, colour: dev.colour, name: dev.name },
        item: { kind: item.kind, size: item.size, preview: this.preview(item) },
        count: this.s.items.length,
      });
      this.d.log({ type: 'assistant.incoming', itemId, kind: item.kind });
      return;
    }
    this.open(item);
  }

  private open(item: SItem): void {
    this.s?.abort?.abort();
    const dev = this.d.hub().device(item.deviceId);
    const name = dev?.name ?? 'your phone';
    const question = item.link ? linkQuestion(item.link, firstWord(name)) : `New ${item.kind === 'image' ? 'screenshot' : 'text'} from ${firstWord(name)}. Want me to look at it?`;
    this.s = {
      deviceName: name,
      question,
      items: [item],
      state: 'idle',
      reasked: false,
      instruction: DEFAULT_INSTRUCTION,
      history: [],
      pending: null,
      abort: null,
      startedAt: performance.now(),
    };
    this.event({ type: 'item' });
    void this.show({
      mode: 'prompt',
      device: { number: dev?.number ?? 0, colour: dev?.colour ?? '#FF6B2C', name },
      item: { kind: item.kind, size: item.size, source: item.source, preview: this.preview(item) },
      question,
      voice: this.d.settings().voice,
      aiReady: this.d.ai().enabled && this.d.settings().assistant,
      link: item.link ? this.linkView(item.link) : null,
    });
    this.d.log({ type: 'assistant.prompt', itemId: item.itemId, kind: item.kind, popup_ms: +(performance.now() - this.s.startedAt).toFixed(1) });
    this.armDismiss();
  }

  /** Tray actions for an item that arrived mid-conversation. */
  private async onIncoming(action: unknown): Promise<void> {
    const s = this.s;
    const it = s?.pending;
    if (!s || !it) return;
    s.pending = null;
    if (action === 'new') return this.open(it); // fresh conversation for the new item
    if (action !== 'attach') return void this.send('incomingClear', {});
    const gate = await this.gateItem(it);
    if (s !== this.s) return;
    if (!gate.ok) {
      this.d.log({ type: 'assistant.blocked', itemId: it.itemId, categories: gate.categories, phoneSensitive: it.sensitive, attach: true });
      return void this.send('incomingBlocked', { reason: `Not added: it looks like it contains ${gate.what}.` });
    }
    s.items.push(it);
    this.d.log({ type: 'assistant.attached', itemId: it.itemId, kind: it.kind, items: s.items.length });
    this.send('attached', { index: s.items.length, kind: it.kind, preview: this.preview(it) });
  }

  // ---- state machine driver -----------------------------------------------------------------
  private event(e: AEvent): void {
    const s = this.s;
    if (!s) return;
    const prev = s.state;
    s.state = next(prev, e);
    if (s.state === prev && e.type !== 'item') return;
    this.send('state', { state: s.state });
    if (s.state === 'listening' || s.state === 'answering' || s.state === 'gating') this.clearDismiss();
    if (s.state === 'gating') void this.gate();
    if (s.state === 'closed') this.close('flow');
  }

  private async onAudio(pcm: unknown): Promise<void> {
    const s = this.s;
    if (!s || !(pcm instanceof Float32Array || pcm instanceof ArrayBuffer)) return;
    const samples = pcm instanceof ArrayBuffer ? new Float32Array(pcm) : pcm;
    const inConversation = s.state === 'chatting';
    if (!inConversation) this.event({ type: 'speechEnd' });
    const t0 = performance.now();
    const r = await this.d.ml.transcribe(samples);
    const text = (r.ok ? r.text ?? '' : '').trim();
    this.d.log({ type: 'assistant.stt', ok: r.ok, ms: Math.round(performance.now() - t0), audio_s: +(samples.length / 16000).toFixed(1), words: text ? text.split(/\s+/).length : 0 });
    if (s !== this.s) return;
    this.send('transcript', { text });
    if (inConversation) {
      if (text) await this.onFollowUp(text);
      return;
    }
    this.event({ type: 'transcribed', empty: !text });
    if (!text) {
      this.send('hint', { text: "I didn't catch that. Tap the mic or a button." });
      this.armDismiss();
      return;
    }
    let decision = await this.decide(s, text);
    if (s !== this.s) return;
    if (decision.decision === 'open' && !s.items[0]?.link) decision = { decision: 'unclear', instruction: '', reply: "Sorry, I didn't catch that." }; // only links can be opened
    this.send('decision', decision);
    if (decision.decision === 'open') {
      if (decision.reply) this.send('say', { text: decision.reply });
      return void this.openLink('voice');
    }
    if (decision.decision !== 'analyze' && decision.reply) this.send('say', { text: decision.reply });
    if (decision.decision === 'analyze') s.instruction = decision.instruction || DEFAULT_INSTRUCTION;
    const reasked = s.reasked;
    if (decision.decision === 'unclear') s.reasked = true;
    if (decision.decision === 'skip' || decision.decision === 'later') {
      setTimeout(() => this.event({ type: 'decided', decision: decision.decision, reasked }), 1800); // let the reply be spoken
      return;
    }
    this.event({ type: 'decided', decision: decision.decision, reasked });
    if (s.state === 'prompting') this.send('reask', { question: 'Sorry, should I analyze it? Say yes or no.' });
  }

  // ---- links (spec link-actions) -------------------------------------------------------------
  /** What the popup shows for a link. The full URL is shown locally only, never logged. */
  private linkView(l: LinkInfo) {
    return {
      kind: l.kind,
      host: l.host,
      url: l.url,
      lookalike: l.lookalike,
      start: l.youtube?.startSec !== undefined ? fmtStart(l.youtube.startSec) : null,
      shorts: l.youtube?.shorts ?? false,
      // Summarising needs web search (OpenRouter server tool) and a link that carries no credential.
      canSummarise: this.d.ai().enabled && this.d.settings().assistant && isOpenRouter(this.d.ai()) && !l.privateParams,
    };
  }

  /**
   * Opens the link in the default browser. Only on the user's click or a spoken "open" decision,
   * and only for the link detected locally from the item: never a URL that came from a model.
   */
  private async openLink(trigger: 'click' | 'voice'): Promise<void> {
    const s = this.s;
    const it = s?.items[0];
    const link = it?.link ? detectLink(it.link.url) : null; // re-validate right before opening
    if (!s || !it || !link) return;
    this.clearDismiss();
    try {
      await shell.openExternal(link.url);
      this.d.log({ type: 'link.open', itemId: it.itemId, kind: link.kind, trigger });
      this.send('opened', { kind: link.kind });
    } catch {
      this.d.log({ type: 'link.open', itemId: it.itemId, kind: link.kind, trigger, ok: false });
      this.send('error', { text: "Couldn't open the browser." });
      return;
    }
    setTimeout(() => s === this.s && this.event({ type: trigger === 'click' ? 'openClicked' : 'dismiss' }), 1400);
  }

  /** Decision model: metadata + transcript ONLY (Req 3.1). Falls back locally (Req 3.3). */
  private async decide(s: Session, transcript: string): Promise<Decision> {
    const first = s.items[0]!;
    const local = fallbackDecision(transcript, { link: !!first.link });
    if (!this.d.ai().enabled) return local;
    const req = buildDecisionRequest({ kind: first.kind, source: first.source, deviceName: s.deviceName, question: s.question, transcript, ...(first.link ? { link: first.link.kind } : {}) });
    try {
      const r = await chatJson(this.d.ai(), {
        model: this.d.ai().decisionModel,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        schemaName: 'decision',
        schema: DECISION_JSON_SCHEMA,
        maxTokens: 160,
        timeoutMs: 4000,
      });
      const d = parseDecision(r.text);
      this.d.log({ type: 'assistant.decision', model: r.model, ms: Math.round(r.ms), decision: d?.decision ?? 'invalid', fallback: !d });
      return d ?? local;
    } catch (e) {
      this.d.log({ type: 'assistant.decision', ok: false, error: String((e as Error).message).slice(0, 80), fallback: true });
      return local;
    }
  }

  /** Privacy check for one item: phone sensitivity flag + local secret filter on text / OCR text. */
  private async gateItem(it: SItem): Promise<{ ok: boolean; what: string; categories: readonly string[] }> {
    const text = it.kind === 'text' ? utf8Decode(it.bytes) ?? '' : await (it.ocr ?? Promise.resolve(''));
    return privacyGate({ sensitive: it.sensitive, text });
  }

  /** Privacy gate (Req 4) before the first analysis. */
  private async gate(): Promise<void> {
    const s = this.s;
    if (!s) return;
    if (!this.d.ai().enabled) {
      this.send('blocked', { reason: 'AI is off. Choose a provider in Yoinkboard Settings, under AI provider.' });
      return this.event({ type: 'gate', ok: false });
    }
    const first = s.items[0]!;
    if (first.link && !this.linkView(first.link).canSummarise) {
      const reason = first.link.privateParams
        ? 'This link looks like it carries a login or reset code, so it stays on this laptop. You can still open it.'
        : 'Reading web pages needs OpenRouter (it has web search). You can still open the link.';
      this.d.log({ type: 'assistant.blocked', itemId: first.itemId, link: true, privateParams: first.link.privateParams });
      this.send('blocked', { reason });
      return this.event({ type: 'gate', ok: false });
    }
    const g = await this.gateItem(first);
    if (s !== this.s) return;
    if (!g.ok) {
      this.d.log({ type: 'assistant.blocked', itemId: first.itemId, categories: g.categories, phoneSensitive: first.sensitive });
      this.send('blocked', { reason: `This looks like it contains ${g.what}, so it stays on this laptop.` });
      this.send('say', { text: "That looks private, so I won't send it to the AI." });
      return this.event({ type: 'gate', ok: false });
    }
    this.event({ type: 'gate', ok: true });
    await this.stream(s);
  }

  /** First user message: the instruction plus every item in the conversation (each already gated). */
  private composite(s: Session): ContentPart[] {
    if (s.items.length === 1 && s.items[0]!.link) {
      const l = s.items[0]!.link!;
      const what = l.kind === 'youtube' ? 'a YouTube video' : 'a web page';
      const instruction = s.instruction === DEFAULT_INSTRUCTION ? `Tell me what this ${l.kind === 'youtube' ? 'video' : 'page'} is about in a few bullet points, and whether it's worth my time.` : s.instruction;
      return [
        {
          type: 'text',
          text: `User's request: ${instruction}\n\nThe item is a link to ${what} that the user copied on their phone. Use web search to find out what it is. If you cannot find it, say so plainly instead of guessing.\n${wrapData('item_content', l.url)}`,
        },
      ];
    }
    if (s.items.length === 1) {
      const it = s.items[0]!;
      const parts: ContentPart[] = [{ type: 'text', text: analysisUserText(s.instruction, it.kind, it.kind === 'text' ? utf8Decode(it.bytes) ?? '' : undefined) }];
      if (it.kind === 'image') parts.push({ type: 'image_url', image_url: { url: imageDataUrl(it) } });
      return parts;
    }
    const lines = [`User's request: ${s.instruction}`, '', `The user shared ${s.items.length} items from their phone, numbered in order. Refer to them as "item 1", "item 2", and so on.`];
    const images: ContentPart[] = [];
    s.items.forEach((it, i) => {
      if (it.kind === 'text') lines.push('', `Item ${i + 1} (copied text):`, wrapData('item_content', utf8Decode(it.bytes) ?? ''));
      else {
        images.push({ type: 'image_url', image_url: { url: imageDataUrl(it) } });
        lines.push('', `Item ${i + 1}: screenshot (attached image #${images.length}).`);
      }
    });
    return [{ type: 'text', text: lines.join('\n') }, ...images];
  }

  private async stream(s: Session): Promise<void> {
    s.abort = new AbortController();
    this.send('answerStart', {});
    let full = '';
    const messages: ChatMessage[] = [{ role: 'system', content: ANALYSIS_SYSTEM }, { role: 'user', content: this.composite(s) }, ...s.history];
    try {
      const r = await chatStream(this.d.ai(), {
        messages,
        maxTokens: 900,
        signal: s.abort.signal,
        webSearch: !!s.items[0]?.link,
        onDelta: (t) => {
          full += t;
          if (s === this.s) this.send('delta', { text: t });
        },
      });
      this.d.log({ type: 'assistant.answer', model: r.model, items: s.items.length, first_token_ms: r.firstTokenMs && Math.round(r.firstTokenMs), total_ms: Math.round(r.totalMs), chars: full.length });
      s.history.push({ role: 'assistant', content: full });
    } catch (e) {
      if (s.abort.signal.aborted) return;
      this.send('error', { text: `AI request failed: ${String((e as Error).message).slice(0, 100)}` });
    }
    if (s === this.s) {
      this.send('answerEnd', {});
      this.event({ type: 'answerDone' });
    }
  }

  private async onFollowUp(text: string): Promise<void> {
    const s = this.s;
    if (!s || !text.trim() || s.state !== 'chatting') return;
    s.history.push({ role: 'user', content: text.trim() });
    this.event({ type: 'followUp' });
    this.send('userMessage', { text: text.trim() });
    await this.stream(s);
  }

  // ---- helpers -------------------------------------------------------------------------------
  private capture(slot: SlotItem): SItem {
    return {
      itemId: slot.itemId,
      deviceId: slot.deviceId,
      kind: slot.kind,
      mime: slot.mime,
      bytes: slot.bytes,
      sensitive: slot.sensitive,
      source: slot.source,
      size: slot.size,
      ocr: slot.kind === 'image' ? this.ocr(slot.bytes, slot.itemId) : null, // start now so the gate is instant later
      link: slot.kind === 'text' ? detectLink(utf8Decode(slot.bytes) ?? '') : null,
    };
  }

  private ocr(bytes: Uint8Array, itemId: string): Promise<string> {
    const t0 = performance.now();
    return this.d.ml.ocr(bytes).then((r) => {
      this.d.log({ type: 'assistant.ocr', itemId, ok: r.ok, ms: Math.round(performance.now() - t0), chars: r.text?.length ?? 0 });
      return r.ok ? r.text ?? '' : '';
    });
  }

  /** Local-only preview for the popup (never logged). */
  private preview(it: SItem): string {
    if (it.kind === 'text') return (utf8Decode(it.bytes) ?? '').slice(0, 280);
    const img = nativeImage.createFromBuffer(Buffer.from(it.bytes));
    if (img.isEmpty()) return '';
    const { width, height } = img.getSize();
    const scale = Math.min(1, 720 / Math.max(width, height));
    return img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' }).toDataURL();
  }

  private ensureWin(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.win = new BrowserWindow({
      width: W,
      height: 240,
      frame: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      transparent: true,
      backgroundColor: '#00000000',
      focusable: true,
      webPreferences: { preload: join(this.d.appRoot, 'src', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    this.win.setAlwaysOnTop(true, 'floating');
    void this.win.loadFile(join(this.d.appRoot, 'renderer', 'assistant.html'));
    return this.win;
  }

  private async show(payload: object): Promise<void> {
    const w = this.ensureWin();
    if (w.webContents.isLoading()) await new Promise<void>((r) => w.webContents.once('did-finish-load', () => r()));
    if (!w.isVisible()) this.place(w, 240);
    w.webContents.send('assistant', { type: 'open', ...payload });
    w.showInactive(); // never steal focus from what the user is typing in (Req 1.2)
  }

  private place(w: BrowserWindow, h: number): void {
    const area = screen.getPrimaryDisplay().workArea;
    w.setBounds({ x: area.x + area.width - W - 16, y: area.y + area.height - h - 16, width: W, height: h });
  }

  private resize(h: number): void {
    if (!this.win || this.win.isDestroyed()) return;
    const area = screen.getPrimaryDisplay().workArea;
    this.place(this.win, Math.max(140, Math.min(Math.round(h), area.height - 40)));
  }

  private send(type: string, payload: object): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send('assistant', { type, ...payload });
  }

  private armDismiss(): void {
    this.clearDismiss();
    const st = this.s?.state;
    if (st === 'listening' || st === 'answering' || st === 'chatting' || st === 'gating' || st === 'transcribing' || st === 'deciding') return;
    this.dismissTimer = setTimeout(() => this.close('timeout'), 20_000); // Req 1.3
  }

  private clearDismiss(): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);
    this.dismissTimer = null;
  }

  private close(why: string): void {
    this.clearDismiss();
    this.s?.abort?.abort();
    if (this.s) this.d.log({ type: 'assistant.closed', items: this.s.items.length, why, state: this.s.state });
    this.s = null;
    this.send('close', {});
    setTimeout(() => this.win?.hide(), 220); // let the exit animation run
  }

  destroy(): void {
    this.win?.destroy();
  }
}

function firstWord(name: string): string {
  return name.split(/[\s_]+/)[0]?.slice(0, 20) || 'your phone';
}

function imageDataUrl(it: SItem): string {
  if (it.mime === 'image/jpeg' || it.mime === 'image/png') return `data:${it.mime};base64,${Buffer.from(it.bytes.buffer, it.bytes.byteOffset, it.bytes.byteLength).toString('base64')}`;
  const png = nativeImage.createFromBuffer(Buffer.from(it.bytes)).toPNG();
  return `data:image/png;base64,${png.toString('base64')}`;
}
