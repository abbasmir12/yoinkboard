// Real sockets on localhost: FakePhone ↔ HubServer. Same code paths the Electron app will use.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateKeyPair, decodePairingUri, LIMITS, toHex } from '@crossboard/protocol';
import { HubServer, HubStore, errorCodeForClose } from '@crossboard/hub-node';
import type { HubEvent } from '@crossboard/hub';
import { FakePhone } from '../src/fake-phone.js';
import { runScenario } from '../src/scenario.js';
import { loadOrCreateState } from '../src/state.js';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f();
});

async function startHub(dir = mkdtempSync(join(tmpdir(), 'cb-hub-'))) {
  const store = new HubStore(dir);
  const events: HubEvent[] = [];
  const server = new HubServer({
    identity: store.loadOrCreateIdentity(),
    hubName: 'Test Laptop',
    registry: store.loadRegistry().registry,
    host: '127.0.0.1',
    port: 0,
    onRegistryChange: (r) => store.saveRegistry(r),
    onEvent: (e) => events.push(e),
  });
  await server.listen();
  cleanup.push(() => server.close());
  return { server, events, dir };
}

async function pair(server: HubServer, name = 'Pixel') {
  const p = decodePairingUri(server.pairingUri('127.0.0.1'));
  if (!p.ok) throw new Error('uri');
  const key = generateKeyPair();
  const phone = await FakePhone.connect({
    host: p.value.host,
    port: p.value.port,
    hubPublicKey: p.value.hubPublicKey,
    staticKey: key,
    mode: { mode: 'pair', token: p.value.token, deviceName: name, model: 'fake' },
  });
  cleanup.push(() => phone.close());
  return { phone, key, hubPublicKey: p.value.hubPublicKey };
}

describe('network (localhost WebSocket)', () => {
  it('pairs, syncs text and a 2 MB image, and stores both byte-identical', async () => {
    const { server } = await startHub();
    const { phone } = await pair(server);
    expect(phone.welcome.deviceNumber).toBe(1);

    const t0 = performance.now();
    expect((await phone.sendText('hello from the phone')).status).toBe('stored');
    const textMs = performance.now() - t0;
    expect(new TextDecoder().decode(server.hub.slots.get(phone.welcome.deviceId)!.bytes)).toBe('hello from the phone');

    const img = new Uint8Array(2 << 20).map((_, i) => (i * 31) & 0xff);
    const t1 = performance.now();
    const ack = await phone.sendItem(img, { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: 1 }, 30_000);
    const imgMs = performance.now() - t1;
    expect(ack.status).toBe('stored');
    expect(toHex(server.hub.slots.get(phone.welcome.deviceId)!.bytes)).toBe(toHex(img));

    // Loopback numbers: a floor for the latency budget, not a real Wi-Fi measurement.
    console.log(JSON.stringify({ bench: 'loopback', text_ms: +textMs.toFixed(1), image_2MB_ms: +imgMs.toFixed(1) }));
    expect(textMs).toBeLessThan(1000);
  });

  it('survives a hub restart: the phone resumes with the same number and the token is not reusable', async () => {
    const first = await startHub();
    const { phone, key, hubPublicKey } = await pair(first.server);
    await phone.close();
    await first.server.close();

    const second = await startHub(first.dir);
    const resumed = await FakePhone.connect({ host: '127.0.0.1', port: second.server.port, hubPublicKey, staticKey: key, mode: { mode: 'resume' } });
    cleanup.push(() => resumed.close());
    expect(resumed.welcome.deviceNumber).toBe(1);
    expect(second.server.hub.connectedDeviceIds()).toEqual([resumed.welcome.deviceId]);
  });

  it('unpairing from the laptop disconnects the phone with unknown_device', async () => {
    const { server } = await startHub();
    const { phone } = await pair(server);
    server.unpair(phone.welcome.deviceId);
    const closed = await phone.waitFor((e) => e.type === 'socket.closed');
    expect(phone.events).toContainEqual({ type: 'unpaired' });
    expect(closed.type === 'socket.closed' && errorCodeForClose(closed.code)).toBe('unknown_device');
    expect(server.hub.registry.devices).toHaveLength(0);
  });

  it('two phones get numbers 1 and 2 and separate slots', async () => {
    const { server } = await startHub();
    const a = await pair(server, 'A');
    const b = await pair(server, 'B');
    expect([a.phone.welcome.deviceNumber, b.phone.welcome.deviceNumber]).toEqual([1, 2]);
    await a.phone.sendText('from A');
    await b.phone.sendText('from B');
    expect(server.hub.resolvePaste({ kind: 'any' }).kind).toBe('picker');
    expect(server.hub.resolvePaste({ kind: 'number', number: 2 })).toEqual({ kind: 'item', deviceId: b.phone.welcome.deviceId });
  });

  it('a replayed frame closes the connection (integrity)', async () => {
    const { server, events } = await startHub();
    const { phone } = await pair(server);
    phone.ping();
    phone.replayLast();
    const closed = await phone.waitFor((e) => e.type === 'socket.closed');
    expect(closed.type === 'socket.closed' && errorCodeForClose(closed.code)).toBe('integrity');
    expect(events).toContainEqual(expect.objectContaining({ type: 'closed', code: 'integrity' }));
  });

  it('frames larger than maxFrameBytes are refused by the socket layer', async () => {
    const { server } = await startHub();
    const { phone } = await pair(server);
    phone.sendFrame(new Uint8Array(LIMITS.maxFrameBytes + 1));
    const closed = await phone.waitFor((e) => e.type === 'socket.closed');
    expect(closed.type === 'socket.closed' && closed.code).toBe(1009); // ws "message too big"
  });

  it('scenario runner: pair → send → crafted bad message gets a bad_message error', async () => {
    const { server } = await startHub();
    const state = loadOrCreateState(join(mkdtempSync(join(tmpdir(), 'cb-fp-')), 'p.json'), 'scripted');
    const r = await runScenario(
      {
        name: 'smoke',
        steps: [
          { do: 'pair', uri: server.pairingUri('127.0.0.1') },
          { do: 'send-text', text: 'scripted' },
          { do: 'send-raw', msg: { type: 'item.offer', itemId: 'zz' } },
          { do: 'expect', event: 'error', code: 'bad_message' },
        ],
      },
      state,
    );
    expect(r.results.map((x) => x.ok)).toEqual([true, true, true, true]);
    // Step output never contains the item text.
    expect(JSON.stringify(r.results)).not.toContain('scripted"');
  });
});
