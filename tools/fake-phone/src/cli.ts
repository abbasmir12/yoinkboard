#!/usr/bin/env node
// fake-phone: a scriptable Crossboard phone for people and agents without an Android device.
//   fake-phone pair "<crossboard://pair?...>" [--name Pixel-Fake]
//   fake-phone send-text "hello"          fake-phone send-file ./shot.png
//   fake-phone ping | unpair | info
//   fake-phone run scenario.json          (JSON lines of step results on stdout)
// Every command takes --state <file> (default .fake-phones/<name>.json).
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { ScenarioSchema, runScenario, type Scenario } from './scenario.js';
import { loadOrCreateState, saveState } from './state.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string', default: 'fake-phone' },
    state: { type: 'string' },
  },
});

const [command, arg] = positionals;
const statePath = values.state ?? join('.fake-phones', `${values.name}.json`);
const MIME: Record<string, 'image/png' | 'image/jpeg' | 'image/webp'> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function scenarioFor(): Scenario {
  switch (command) {
    case 'pair':
      if (!arg) throw new Error('usage: fake-phone pair "<pairing uri>"');
      return { name: 'pair', steps: [{ do: 'pair', uri: arg, deviceName: values.name }] };
    case 'send-text':
      if (!arg) throw new Error('usage: fake-phone send-text "<text>"');
      return { name: 'send-text', steps: [{ do: 'connect' }, { do: 'send-text', text: arg }] };
    case 'ping':
      return { name: 'ping', steps: [{ do: 'connect' }, { do: 'ping' }, { do: 'expect', event: 'pong' }] };
    case 'unpair':
      return { name: 'unpair', steps: [{ do: 'connect' }, { do: 'unpair' }, { do: 'wait', ms: 200 }] };
    case 'run':
      if (!arg) throw new Error('usage: fake-phone run <scenario.json>');
      return ScenarioSchema.parse(JSON.parse(readFileSync(arg, 'utf8')));
    default:
      throw new Error('commands: pair, send-text, send-file, ping, unpair, info, run, arena');
  }
}

async function main(): Promise<number> {
  let state = loadOrCreateState(statePath, values.name);

  if (command === 'arena') {
    if (!arg) throw new Error('usage: fake-phone arena <scenario.json>');
    const { runArena } = await import('./arena.js');
    const report = await runArena(JSON.parse(readFileSync(arg, 'utf8')));
    console.log(JSON.stringify(report, null, 2));
    return report.violated.length === 0 ? 0 : 1;
  }

  if (command === 'info') {
    console.log(JSON.stringify({ name: state.name, paired: state.hub !== null, hub: state.hub && { host: state.hub.host, port: state.hub.port, name: state.hub.name } }));
    return 0;
  }

  if (command === 'send-file') {
    if (!arg) throw new Error('usage: fake-phone send-file <image>');
    const mime = MIME[extname(arg).toLowerCase()];
    if (!mime) throw new Error('send-file supports .png .jpg .jpeg .webp');
    const { FakePhone } = await import('./fake-phone.js');
    const { fromB64url } = await import('@crossboard/protocol');
    const { keyOf } = await import('./state.js');
    if (!state.hub) throw new Error('not paired');
    const phone = await FakePhone.connect({ host: state.hub.host, port: state.hub.port, hubPublicKey: fromB64url(state.hub.publicKey)!, staticKey: keyOf(state), mode: { mode: 'resume' } });
    const t0 = performance.now();
    const ack = await phone.sendItem(new Uint8Array(readFileSync(arg)), { kind: 'image', mime, source: 'fake', sensitive: false, createdAt: Date.now() }, 30_000);
    console.log(JSON.stringify({ do: 'send-file', ok: ack.status === 'stored', status: ack.status, reason: ack.reason, ms: +(performance.now() - t0).toFixed(1) }));
    await phone.close();
    return ack.status === 'stored' ? 0 : 1;
  }

  const result = await runScenario(scenarioFor(), state, (r) => console.log(JSON.stringify(r)));
  state = result.state;
  saveState(statePath, state);
  return result.ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e: Error) => {
    console.error(`fake-phone: ${e.message}`);
    process.exit(2);
  },
);
