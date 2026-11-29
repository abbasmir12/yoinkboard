// Manager for ml-worker.mjs (local Whisper STT + tesseract OCR). Restarts once on crash.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

type Pending = { resolve: (r: { ok: boolean; text?: string; ms?: number; error?: string }) => void; timer: NodeJS.Timeout };

export class MlWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private restarts = 0;
  ready = false;

  constructor(
    private readonly script: string,
    private readonly modelDir: string,
  ) {}

  start(): void {
    const p = spawn(process.execPath, [this.script], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CROSSBOARD_MODEL_DIR: this.modelDir },
      windowsHide: true,
    });
    this.proc = p;
    createInterface({ input: p.stdout }).on('line', (line) => {
      let m: { id?: number; ready?: boolean; ok?: boolean; text?: string; ms?: number; error?: string };
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m.ready) {
        this.ready = true;
        void this.call('warm', {}, 180_000); // load Whisper + tesseract now, not on the first question
        return;
      }
      const w = m.id !== undefined ? this.pending.get(m.id) : undefined;
      if (!w) return;
      clearTimeout(w.timer);
      this.pending.delete(m.id!);
      w.resolve({ ok: m.ok === true, ...(m.text !== undefined ? { text: m.text } : {}), ...(m.ms !== undefined ? { ms: m.ms } : {}), ...(m.error ? { error: m.error } : {}) });
    });
    p.stderr.resume(); // library noise only; we never write content to stderr
    p.on('exit', () => {
      this.ready = false;
      for (const w of this.pending.values()) w.resolve({ ok: false, error: 'worker exited' });
      this.pending.clear();
      if (this.restarts++ < 1) this.start();
    });
  }

  private call(op: string, payload: object, timeoutMs: number): Promise<{ ok: boolean; text?: string; ms?: number; error?: string }> {
    if (!this.proc) return Promise.resolve({ ok: false, error: 'worker not running' });
    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, timeoutMs);
      this.pending.set(id, { resolve, timer });
      this.proc!.stdin.write(JSON.stringify({ id, op, ...payload }) + '\n');
    });
  }

  transcribe(pcm: Float32Array) {
    const b64 = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64');
    return this.call('stt', { pcm: b64 }, 30_000);
  }

  ocr(image: Uint8Array) {
    return this.call('ocr', { image: Buffer.from(image).toString('base64') }, 30_000);
  }

  stop(): void {
    this.restarts = 99;
    this.proc?.kill();
  }
}
