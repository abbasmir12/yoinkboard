#!/usr/bin/env node
// Baseline: time to plan + encrypt + decrypt + reassemble a 2 MB screenshot, and one handshake.
// Run after `npx tsc -b packages/protocol`. Hermes numbers must be measured on a real phone.
import {
  InitiatorHandshake,
  Reassembler,
  ResponderHandshake,
  TransportReceiver,
  TransportSender,
  decodeMessage,
  encodeMessage,
  generateKeyPair,
  planItem,
  randomBytes,
} from '../packages/protocol/dist/index.js';

const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const runs = 15;

const hsTimes = [];
for (let r = 0; r < runs; r++) {
  const phone = generateKeyPair();
  const hub = generateKeyPair();
  const t0 = performance.now();
  const i = new InitiatorHandshake(phone, hub.publicKey);
  const s = new ResponderHandshake(hub);
  s.readHs1(i.writeHs1());
  i.readHs2(s.writeHs2({ v: 1, hubName: 'x' }));
  s.readHs3(i.writeHs3({ v: 1, mode: 'resume' }));
  i.split();
  s.split();
  hsTimes.push(performance.now() - t0);
}

// randomBytes is capped at 64 KiB per call (getRandomValues limit); content doesn't matter here.
const image = new Uint8Array(2 * 1024 * 1024).map((_, i) => (i * 2654435761) >>> 24);
const key = randomBytes(32);
const itemTimes = [];
for (let r = 0; r < runs; r++) {
  const t0 = performance.now();
  const { value } = planItem(image, { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: 0 });
  const tx = new TransportSender(key);
  const rx = new TransportReceiver(key);
  const frames = [tx.seal(encodeMessage(value.offer))];
  value.chunks.forEach((c, index) => frames.push(tx.seal(encodeMessage({ type: 'item.chunk', itemId: value.offer.itemId, index }, c))));
  const asm = Reassembler.create(decodeMessage(rx.open(frames[0]).value).value.msg).value;
  for (const f of frames.slice(1)) {
    const d = decodeMessage(rx.open(f).value).value;
    asm.accept(d.msg.index, d.body);
  }
  if (!asm.finish().ok) throw new Error('integrity');
  itemTimes.push(performance.now() - t0);
}

console.log(JSON.stringify({
  runtime: `node ${process.version}`,
  handshake_ms_p50: +median(hsTimes).toFixed(2),
  screenshot_2MB_end_to_end_ms_p50: +median(itemTimes).toFixed(1),
  frames: Math.ceil(image.length / 65536) + 1,
}));
