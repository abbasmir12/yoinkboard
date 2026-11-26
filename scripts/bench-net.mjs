#!/usr/bin/env node
// Loopback sync latency (FakePhone → HubServer over a real WebSocket), p50/p95.
// This is a floor for the budget in .kiro/steering/latency-budget.md, NOT a Wi-Fi measurement.
// Usage: npx tsc -b tools/fake-phone tools/hub-cli && node scripts/bench-net.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendFileSync, mkdirSync } from 'node:fs';
import { decodePairingUri, generateKeyPair } from '../packages/protocol/dist/index.js';
import { HubServer, HubStore } from '../packages/hub-node/dist/index.js';
import { FakePhone } from '../tools/fake-phone/dist/index.js';

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1);
};

const store = new HubStore(mkdtempSync(join(tmpdir(), 'cb-bench-')));
const server = new HubServer({ identity: store.loadOrCreateIdentity(), hubName: 'bench', host: '127.0.0.1', port: 0 });
await server.listen();
const p = decodePairingUri(server.pairingUri('127.0.0.1')).value;
const phone = await FakePhone.connect({
  host: p.host, port: p.port, hubPublicKey: p.hubPublicKey, staticKey: generateKeyPair(),
  mode: { mode: 'pair', token: p.token, deviceName: 'bench', model: 'fake' },
});

const text = [];
for (let i = 0; i < 50; i++) {
  const t0 = performance.now();
  await phone.sendText(`bench item ${i} `.repeat(20));
  text.push(performance.now() - t0);
}
const image = [];
const img = new Uint8Array(2 << 20).map((_, i) => (i * 2654435761) >>> 24);
for (let i = 0; i < 10; i++) {
  const t0 = performance.now();
  await phone.sendItem(img, { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: 0 }, 30_000);
  image.push(performance.now() - t0);
}
await phone.close();
await server.close();

const result = {
  t: new Date().toISOString(),
  source: 'loopback',
  runtime: `node ${process.version}`,
  text_sync_ms: { p50: pct(text, 50), p95: pct(text, 95), n: text.length },
  image_2MB_sync_ms: { p50: pct(image, 50), p95: pct(image, 95), n: image.length },
};
mkdirSync('bench', { recursive: true });
appendFileSync('bench/latency.jsonl', JSON.stringify(result) + '\n');
console.log(JSON.stringify(result));
