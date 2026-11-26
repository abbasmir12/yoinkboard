// One-shot attack arena for the rogue-device agents (and regression tests).
// Starts a throwaway hub, pairs a victim phone that sends one item, then runs the attacker's
// scenario against it and checks security invariants. Prints one JSON report. Metadata only.
//
// Placeholders available inside any string of the scenario:
//   {{PAIR_URI}}          fresh, valid, unused pairing URI (legit pairing is allowed)
//   {{PAIR_TOKEN}}        its token, base64url (for connect-as mode "pair")
//   {{STALE_URI}}         the URI the victim already used (token consumed)
//   {{STALE_TOKEN}}       its token, base64url
//   {{EXPIRED_URI}}       a URI whose token is no longer the active one
//   {{VICTIM_PUBKEY_HEX}} the victim's static public key (no secret)
//   {{VICTIM_DEVICE_ID}}  the victim's device id
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePairingUri, generateKeyPair, toB64url, toHex } from '@crossboard/protocol';
import type { HubEvent } from '@crossboard/hub';
import { HubServer, HubStore } from '@crossboard/hub-node';
import { FakePhone } from './fake-phone.js';
import { runScenario, ScenarioSchema, type StepResult } from './scenario.js';
import { loadOrCreateState, withHub } from './state.js';

export interface ArenaReport {
  readonly scenario: string;
  readonly steps: readonly StepResult[];
  readonly hubEvents: readonly unknown[];
  readonly invariants: Record<string, boolean>;
  readonly violated: string[];
  readonly hubCrashed: string | null;
}

function substitute(value: unknown, vars: Record<string, string>): unknown {
  if (typeof value === 'string') return value.replace(/\{\{([A-Z_]+)\}\}/g, (m, k: string) => vars[k] ?? m);
  if (Array.isArray(value)) return value.map((v) => substitute(v, vars));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substitute(v, vars)]));
  return value;
}

export async function runArena(rawScenario: unknown): Promise<ArenaReport> {
  const dir = mkdtempSync(join(tmpdir(), 'cb-arena-'));
  const store = new HubStore(join(dir, 'hub'));
  const hubEvents: HubEvent[] = [];
  let hubCrashed: string | null = null;
  const server = new HubServer({
    identity: store.loadOrCreateIdentity(),
    hubName: 'Arena Hub',
    host: '127.0.0.1',
    port: 0,
    onRegistryChange: (r) => store.saveRegistry(r),
    onEvent: (e) => hubEvents.push(e),
  });
  const onCrash = (e: unknown) => (hubCrashed = (e as Error)?.message?.slice(0, 200) ?? 'unknown');
  process.on('uncaughtException', onCrash);

  try {
    await server.listen();

    // Victim: pairs and leaves one item in its slot.
    const staleUri = server.pairingUri('127.0.0.1');
    const p = decodePairingUri(staleUri);
    if (!p.ok) throw new Error('arena setup: bad uri');
    const victimKey = generateKeyPair();
    const victim = await FakePhone.connect({
      host: '127.0.0.1',
      port: server.port,
      hubPublicKey: p.value.hubPublicKey,
      staticKey: victimKey,
      mode: { mode: 'pair', token: p.value.token, deviceName: 'victim', model: 'fake' },
    });
    await victim.sendText('victim private item');
    const victimId = victim.welcome.deviceId;
    const victimItem = server.hub.slots.get(victimId)!.itemId;

    const expiredUri = server.pairingUri('127.0.0.1');
    const pairUri = server.pairingUri('127.0.0.1'); // invalidates expiredUri's token
    const tokenOf = (uri: string) => {
      const d = decodePairingUri(uri);
      return d.ok ? toB64url(d.value.token) : '';
    };
    const vars = {
      PAIR_URI: pairUri,
      PAIR_TOKEN: tokenOf(pairUri),
      STALE_URI: staleUri,
      STALE_TOKEN: tokenOf(staleUri),
      EXPIRED_URI: expiredUri,
      VICTIM_PUBKEY_HEX: toHex(victimKey.publicKey),
      VICTIM_DEVICE_ID: victimId,
    };

    const scenario = ScenarioSchema.parse(substitute(rawScenario, vars));
    // The attacker knows the hub's address and public key (both are in any QR it photographed).
    const attacker = withHub(loadOrCreateState(join(dir, 'attacker.json'), 'attacker'), p.value);
    const run = await runScenario(scenario, attacker);
    await new Promise((r) => setTimeout(r, 150)); // let the hub process trailing frames

    const victimDevice = server.hub.device(victimId);
    const legitPairs = hubEvents.filter((e) => e.type === 'paired' && e.deviceId !== victimId).length;
    const slotIntact = server.hub.slots.get(victimId)?.itemId === victimItem;
    const stillConnected = server.hub.connectedDeviceIds().includes(victimId);
    let stillServed = false;
    try {
      stillServed = (await victim.sendText('still alive')).status === 'stored';
    } catch {
      stillServed = false;
    }
    const invariants: Record<string, boolean> = {
      'hub did not crash': hubCrashed === null,
      'victim still paired': victimDevice !== undefined,
      'victim keeps number 1': victimDevice?.number === 1,
      "victim's slot not overwritten": slotIntact,
      'victim still connected': stillConnected,
      'hub still serves the victim': stillServed,
      'at most one new pairing (only via {{PAIR_URI}})': legitPairs <= 1,
      'device numbers unique': new Set(server.hub.registry.devices.map((d) => d.number)).size === server.hub.registry.devices.length,
    };
    await victim.close();
    return {
      scenario: scenario.name,
      steps: run.results,
      hubEvents,
      invariants,
      violated: Object.entries(invariants).filter(([, ok]) => !ok).map(([k]) => k),
      hubCrashed,
    };
  } finally {
    process.off('uncaughtException', onCrash);
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
