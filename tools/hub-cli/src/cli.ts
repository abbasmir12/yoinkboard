#!/usr/bin/env node
// crossboard-hub: the hub without Electron. For development, CI, the demo replay and judges.
//   crossboard-hub [--port 47800] [--data-dir .dev-hub] [--name "My Laptop"] [--uri-file pair.txt]
// Keys typed on stdin: p = new pairing QR, l = list devices, u<N> = unpair device N, q = quit.
// Output: JSON lines of metadata-only events. Item content is never printed.
import { writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import QRCode from 'qrcode';
import { findByNumber } from '@crossboard/hub';
import { HubServer, HubStore, lanIPv4Addresses } from '@crossboard/hub-node';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '47800' },
    host: { type: 'string', default: '0.0.0.0' },
    'data-dir': { type: 'string', default: '.dev-hub' },
    name: { type: 'string', default: hostname().slice(0, 64) || 'Yoinkboard hub' },
    'uri-file': { type: 'string' },
    'no-qr': { type: 'boolean', default: false },
  },
});

const log = (o: object) => console.log(JSON.stringify({ t: Date.now(), ...o }));

const store = new HubStore(values['data-dir']);
const { registry, recovered } = store.loadRegistry();
if (recovered) log({ type: 'warning', message: 'registry was corrupt; moved aside and started empty' });

const server = new HubServer({
  identity: store.loadOrCreateIdentity(),
  hubName: values.name,
  registry,
  host: values.host,
  port: Number(values.port),
  onRegistryChange: (r) => store.saveRegistry(r),
  onEvent: (e) => log(e),
});

async function showPairing(): Promise<void> {
  const uri = server.pairingUri();
  if (values['uri-file']) writeFileSync(values['uri-file'], uri);
  log({ type: 'pairing', uri, expiresInMs: 120_000 });
  if (!values['no-qr']) process.stderr.write(await QRCode.toString(uri, { type: 'terminal', small: true }));
}

const { port } = await server.listen();
log({ type: 'listening', port, lan: lanIPv4Addresses(), devices: server.hub.registry.devices.length });
await showPairing();

const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const cmd = line.trim();
  if (cmd === 'p') await showPairing();
  else if (cmd === 'l') log({ type: 'devices', devices: server.hub.registry.devices.map(({ publicKey: _pk, ...d }) => ({ ...d, connected: server.hub.connectedDeviceIds().includes(d.deviceId) })) });
  else if (/^u[1-9]$/.test(cmd)) {
    const d = findByNumber(server.hub.registry, Number(cmd.slice(1)));
    if (d) server.unpair(d.deviceId);
    else log({ type: 'warning', message: `no device ${cmd.slice(1)}` });
  } else if (cmd === 'q') {
    await server.close();
    process.exit(0);
  }
});

process.on('SIGINT', async () => {
  await server.close();
  process.exit(0);
});
