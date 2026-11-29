#!/usr/bin/env node
// Downloads the local AI models once, into .cache/models (gitignored), so OCR and voice work offline.
//   node scripts/prefetch-models.mjs [--skip-whisper]
// Uses each library's own loader, which also proves the library runs on this machine.
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(join(process.cwd(), 'apps/desktop/package.json'));
const root = resolve('.cache/models');
mkdirSync(join(root, 'tesseract'), { recursive: true });
mkdirSync(join(root, 'hf'), { recursive: true });

function du(dir) {
  let n = 0;
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    n += f.isDirectory() ? du(p) : statSync(p).size;
  }
  return n;
}

// 1. Tesseract English (OCR for screenshots).
{
  const t0 = performance.now();
  const { createWorker } = require('tesseract.js');
  const worker = await createWorker('eng', 1, { cachePath: join(root, 'tesseract') });
  // Tiny synthetic image is not needed: loading the language is what downloads it.
  await worker.terminate();
  console.log(JSON.stringify({ model: 'tesseract-eng', ms: Math.round(performance.now() - t0), mb: +(du(join(root, 'tesseract')) / 1e6).toFixed(1) }));
}

// 2. Whisper base.en, quantized (voice stretch goal).
if (!process.argv.includes('--skip-whisper')) {
  const t0 = performance.now();
  const { pipeline, env } = await import(pathToFileURL(require.resolve('@huggingface/transformers')).href);
  env.cacheDir = join(root, 'hf');
  const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', { dtype: 'q8' });
  const out = await asr(new Float32Array(16000)); // 1 s of silence: proves inference runs
  console.log(JSON.stringify({ model: 'whisper-base.en-q8', ms: Math.round(performance.now() - t0), mb: +(du(join(root, 'hf')) / 1e6).toFixed(1), silenceText: String(out.text ?? '').trim().slice(0, 20) }));
}
