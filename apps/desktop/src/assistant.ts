// Voice-first assistant orchestrator (spec voice-assistant). Runs in the Electron main process.
// Pipeline order (ai-pipeline steering): transcript → decision model (metadata only) → secret filter → analysis.
import { BrowserWindow, ipcMain, nativeImage, screen, session } from 'electron';
import { join } from 'node:path';
import { utf8Decode } from '@crossboard/protocol';
import type { Hub, SlotItem } from '@crossboard/hub';
import {
  ANALYSIS_SYSTEM,
  CATEGORY_LABEL,
  DECISION_JSON_SCHEMA,
  analysisUserText,
  buildDecisionRequest,
  chatJson,
  chatStream,
  fallbackDecision,
  next,
  parseDecision,
  scanSecrets,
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
  readonly ai: AiConfig;
  readonly settings: () => { voice: boolean; assistant: boolean };
  readonly log: (o: object) => void;
}

interface Session {
  readonly deviceId: string;
  readonly itemId: string;
  readonly kind: 'text' | 'image';
  readonly source: string;
  readonly deviceName: string;
  readonly question: string;
  state: AState;
  reasked: boolean;
  ocr: Promise<string> | null;
  history: ChatMessage[];
  abort: AbortController | null;
  startedAt: number;
}

const W = 400;

export class Assistant {
  private win: BrowserWindow | null = null;
  private s: Session | null = null;
  private dismissTimer: NodeJS.Timeout | null = null;

  constructor(private readonly d: AssistantDeps) {
    // Microphone only for the assistant popup, only from our local file (Req 2.6).
    const allow = (wc: Electron.WebContents | null, perm: string) => (perm === 'media' || perm === 'clipboard-sanitized-write') && !!this.win && wc?.id === this.win.webContents.id;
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
  }

  // ---- entry point: a new item arrived ------------------------------------------------------
  onItemStored(deviceId: string, itemId: string): void {
    if (!this.d.settings().assistant) return;
    const hub = this.d.hub();
    const slot = hub.slots.get(deviceId);
    const dev = hub.device(deviceId);
    if (!slot || !dev || slot.itemId !== itemId) return;

    // Busy in a conversation: tell the popup, don't hijack it (Req 1.4).
    if (this.s && (this.s.state === 'answering' || this.s.state === 'chatting' || this.s.state === 'gating')) {
      this.send('banner', { text: `New ${slot.kind === 'image' ? 'screenshot' : 'text'} from ${dev.name}` });
      return;
    }
    this.s?.abort?.abort();
    const kind = slot.kind;
    const question = kind === 'image' ? `New screenshot from ${firstWord(dev.name)}. Want me to look at it?` : `New text from ${firstWord(dev.name)}. Want me to look at it?`;
    this.s = {
      deviceId,
      itemId,
      kind,
      source: slot.source,
      deviceName: dev.name,
      question,
      state: 'idle',
      reasked: false,
      ocr: kind === 'image' ? this.ocr(slot) : null, // start OCR now so the privacy gate is instant later
      history: [],
      abort: null,
      startedAt: performance.now(),
    };
    this.event({ type: 'item' });
    this.show({
      mode: 'prompt',
      device: { number: dev.number, colour: dev.colour, name: dev.name },
      item: { kind, size: slot.size, source: slot.source, preview: this.preview(slot) },
      question,
      voice: this.d.settings().voice,
      aiReady: this.d.ai.enabled,
    });
    this.d.log({ type: 'assistant.prompt', itemId, kind, popup_ms: +(performance.now() - this.s.startedAt).toFixed(1) });
    this.armDismiss();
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
    const decision = await this.decide(s, text);
    if (s !== this.s) return;
    this.send('decision', decision);
    if (decision.decision !== 'analyze' && decision.reply) this.send('say', { text: decision.reply });
    if (decision.decision === 'analyze') s.history.push({ role: 'user', content: decision.instruction || 'Explain what this is.' });
    const reasked = s.reasked;
    if (decision.decision === 'unclear') s.reasked = true;
    if (decision.decision === 'skip' || decision.decision === 'later') {
      // Let the reply be spoken before the popup goes away.
      setTimeout(() => this.event({ type: 'decided', decision: decision.decision, reasked }), 1800);
      return;
    }
    this.event({ type: 'decided', decision: decision.decision, reasked });
    if (s.state === 'prompting') this.send('reask', { question: 'Sorry, should I analyze it? Say yes or no.' });
  }

  /** Decision model: metadata + transcript ONLY (Req 3.1). Falls back locally (Req 3.3). */
  private async decide(s: Session, transcript: string): Promise<Decision> {
    const local = fallbackDecision(transcript);
    if (!this.d.ai.enabled) return local;
    const req = buildDecisionRequest({ kind: s.kind, source: s.source, deviceName: s.deviceName, question: s.question, transcript });
    try {
      const r = await chatJson(this.d.ai, {
        model: this.d.ai.decisionModel,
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

  /** Privacy gate (Req 4): phone sensitivity flag + local secret filter on text / OCR text. */
  private async gate(): Promise<void> {
    const s = this.s;
    if (!s) return;
    const slot = this.slot(s);
    if (!slot) return this.event({ type: 'gate', ok: false });
    if (!this.d.ai.enabled) {
      this.send('blocked', { reason: 'AI is off. Add CROSSBOARD_AI_API_KEY to .env and restart to enable it.' });
      return this.event({ type: 'gate', ok: false });
    }
    if (s.history.length === 0) s.history.push({ role: 'user', content: 'Explain what this is and what I might want to do with it.' });
    const text = slot.kind === 'text' ? utf8Decode(slot.bytes) ?? '' : await (s.ocr ?? Promise.resolve(''));
    const scan = scanSecrets(text);
    if (slot.sensitive || scan.flagged) {
      const what = scan.categories.map((c) => CATEGORY_LABEL[c]).join(', ') || 'private data';
      this.d.log({ type: 'assistant.blocked', itemId: s.itemId, categories: scan.categories, phoneSensitive: slot.sensitive });
      this.send('blocked', { reason: `This looks like it contains a ${what}, so it stays on this laptop.` });
      this.send('say', { text: "That looks private, so I won't send it to the AI." });
      return this.event({ type: 'gate', ok: false });
    }
    this.event({ type: 'gate', ok: true });
    await this.answer(s, slot, text);
  }

  private async answer(s: Session, slot: SlotItem, text: string): Promise<void> {
    const instruction = typeof s.history[0]?.content === 'string' ? s.history[0].content : 'Explain this.';
    const first: ContentPart[] = [{ type: 'text', text: analysisUserText(instruction, slot.kind, slot.kind === 'text' ? text : undefined) }];
    if (slot.kind === 'image') first.push({ type: 'image_url', image_url: { url: imageDataUrl(slot) } });
    const messages: ChatMessage[] = [{ role: 'system', content: ANALYSIS_SYSTEM }, { role: 'user', content: first }, ...s.history.slice(1)];
    await this.stream(s, messages);
  }

  private async stream(s: Session, messages: ChatMessage[]): Promise<void> {
    s.abort = new AbortController();
    this.send('answerStart', {});
    let full = '';
    try {
      const r = await chatStream(this.d.ai, {
        messages,
        maxTokens: 900,
        signal: s.abort.signal,
        onDelta: (t) => {
          full += t;
          if (s === this.s) this.send('delta', { text: t });
        },
      });
      this.d.log({ type: 'assistant.answer', model: r.model, first_token_ms: r.firstTokenMs && Math.round(r.firstTokenMs), total_ms: Math.round(r.totalMs), chars: full.length });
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
    const slot = this.slot(s);
    if (!slot) return;
    s.history.push({ role: 'user', content: text.trim() });
    this.event({ type: 'followUp' });
    this.send('userMessage', { text: text.trim() });
    const itemText = slot.kind === 'text' ? utf8Decode(slot.bytes) ?? '' : '';
    const instruction = typeof s.history[0]?.content === 'string' ? s.history[0].content : '';
    const first: ContentPart[] = [{ type: 'text', text: analysisUserText(instruction, slot.kind, slot.kind === 'text' ? itemText : undefined) }];
    if (slot.kind === 'image') first.push({ type: 'image_url', image_url: { url: imageDataUrl(slot) } });
    await this.stream(s, [{ role: 'system', content: ANALYSIS_SYSTEM }, { role: 'user', content: first }, ...s.history.slice(1)]);
  }

  // ---- helpers -------------------------------------------------------------------------------
  private slot(s: Session): SlotItem | null {
    const slot = this.d.hub().slots.get(s.deviceId);
    return slot && slot.itemId === s.itemId ? slot : null;
  }

  private ocr(slot: SlotItem): Promise<string> {
    const t0 = performance.now();
    return this.d.ml.ocr(slot.bytes).then((r) => {
      this.d.log({ type: 'assistant.ocr', ok: r.ok, ms: Math.round(performance.now() - t0), chars: r.text?.length ?? 0 });
      return r.ok ? r.text ?? '' : '';
    });
  }

  /** Local-only preview for the popup (never logged). */
  private preview(slot: SlotItem): string {
    if (slot.kind === 'text') return (utf8Decode(slot.bytes) ?? '').slice(0, 280);
    const img = nativeImage.createFromBuffer(Buffer.from(slot.bytes));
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
    this.place(w, 240);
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
    if (this.s) this.d.log({ type: 'assistant.closed', itemId: this.s.itemId, why, state: this.s.state });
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

function imageDataUrl(slot: SlotItem): string {
  if (slot.mime === 'image/jpeg' || slot.mime === 'image/png') return `data:${slot.mime};base64,${Buffer.from(slot.bytes.buffer, slot.bytes.byteOffset, slot.bytes.byteLength).toString('base64')}`;
  const png = nativeImage.createFromBuffer(Buffer.from(slot.bytes)).toPNG();
  return `data:image/png;base64,${png.toString('base64')}`;
}
