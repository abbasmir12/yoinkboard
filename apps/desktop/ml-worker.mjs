// Local ML worker (runs as plain Node via ELECTRON_RUN_AS_NODE). Speech-to-text with Whisper base.en
// and OCR with tesseract, both fully offline once models are cached. JSON lines over stdio.
// Never prints transcripts or OCR text to stderr/logs; results go only to the parent over stdout.
//   in:  {"id":1,"op":"stt","pcm":"<base64 Float32LE, 16 kHz mono>"}
//        {"id":2,"op":"ocr","image":"<base64>"}
//        {"id":3,"op":"warm"}
//   out: {"id":1,"ok":true,"text":"...","ms":812}
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const modelDir = process.env.CROSSBOARD_MODEL_DIR;
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');

let asrP = null;
let ocrP = null;

function asr() {
  asrP ??= (async () => {
    const { pipeline, env } = await import(pathToFileURL(require.resolve('@huggingface/transformers')).href);
    if (modelDir) env.cacheDir = join(modelDir, 'hf');
    return pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', { dtype: 'q8' });
  })();
  return asrP;
}

function ocr() {
  ocrP ??= (async () => {
    const { createWorker } = require('tesseract.js');
    return createWorker('eng', 1, modelDir ? { cachePath: join(modelDir, 'tesseract') } : {});
  })();
  return ocrP;
}

// Whisper hallucinates these on silence/noise; treat as "no speech".
const HALLUCINATIONS = /^(\s*[\[(].*[\])]\s*|you\.?|thank you\.?|thanks for watching\.?|bye\.?|\.+)$/i;

async function handle(msg) {
  const t0 = performance.now();
  if (msg.op === 'warm') {
    await Promise.all([asr(), ocr()]);
    return { ok: true };
  }
  if (msg.op === 'stt') {
    const buf = Buffer.from(msg.pcm, 'base64');
    const pcm = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
    const r = await (await asr())(pcm);
    let text = String(r?.text ?? '').trim();
    if (HALLUCINATIONS.test(text)) text = '';
    return { ok: true, text, ms: Math.round(performance.now() - t0) };
  }
  if (msg.op === 'ocr') {
    const w = await ocr();
    const r = await w.recognize(Buffer.from(msg.image, 'base64'));
    return { ok: true, text: String(r?.data?.text ?? ''), ms: Math.round(performance.now() - t0) };
  }
  return { ok: false, error: 'unknown op' };
}

createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  try {
    out({ id: msg.id, ...(await handle(msg)) });
  } catch (e) {
    out({ id: msg.id, ok: false, error: String(e?.message ?? e).slice(0, 120) });
  }
});
out({ ready: true });
