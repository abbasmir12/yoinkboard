// On-device numbers for ADR-006b (budget: 2 MB screenshot encrypt in < 300 ms in Hermes).
import {
  InitiatorHandshake,
  ResponderHandshake,
  TransportSender,
  encodeMessage,
  generateKeyPair,
  planItem,
  randomBytes,
} from '@crossboard/protocol';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

export async function runCryptoBench(): Promise<Record<string, number | string>> {
  const hs: number[] = [];
  for (let r = 0; r < 5; r++) {
    const phone = generateKeyPair();
    const hub = generateKeyPair();
    const t0 = performance.now();
    const i = new InitiatorHandshake(phone, hub.publicKey);
    const s = new ResponderHandshake(hub);
    s.readHs1(i.writeHs1());
    i.readHs2(s.writeHs2({ v: 1, hubName: 'x' }));
    s.readHs3(i.writeHs3({ v: 1, mode: 'resume' }));
    hs.push(performance.now() - t0);
  }
  const img = new Uint8Array(2 << 20);
  for (let o = 0; o < img.length; o += 65536) img.set(randomBytes(65536), o);
  const enc: number[] = [];
  for (let r = 0; r < 3; r++) {
    await new Promise((res) => setTimeout(res, 0));
    const t0 = performance.now();
    const p = planItem(img, { kind: 'image', mime: 'image/png', source: 'app', sensitive: false, createdAt: 0 });
    if (!p.ok) throw new Error(p.error.message);
    const tx = new TransportSender(randomBytes(32));
    tx.seal(encodeMessage(p.value.offer));
    p.value.chunks.forEach((c, index) => tx.seal(encodeMessage({ type: 'item.chunk', itemId: p.value.offer.itemId, index }, c)));
    enc.push(performance.now() - t0);
  }
  // Breakdown: where does the time go?
  const { sha256 } = await import('@noble/hashes/sha2.js');
  const { xchacha20poly1305 } = await import('@noble/ciphers/chacha.js');
  let t0 = performance.now();
  sha256(img);
  const shaMs = performance.now() - t0;
  const key = randomBytes(32);
  const nonce = randomBytes(24);
  const chunk = img.subarray(0, 65536);
  t0 = performance.now();
  for (let i = 0; i < 32; i++) xchacha20poly1305(key, nonce).encrypt(chunk);
  const aeadMs = performance.now() - t0;
  const dev = (globalThis as { __DEV__?: boolean }).__DEV__ === true;
  return {
    runtime: dev ? 'hermes-debug' : 'hermes-release',
    handshake_ms_p50: +median(hs).toFixed(1),
    encrypt_2MB_ms_p50: +median(enc).toFixed(0),
    sha256_2MB_ms: +shaMs.toFixed(0),
    aead_2MB_ms: +aeadMs.toFixed(0),
  };
}
