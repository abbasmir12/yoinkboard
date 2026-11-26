// Scripted phone behaviour as JSON, so tests, the demo replay and the rogue-device agents can
// drive the real protocol without writing code. Output is metadata only, never item content.
import { z } from 'zod';
import { decodePairingUri, fromB64url, fromHex, publicKeyFromSecret, randomBytes, type Message } from '@crossboard/protocol';
import { FakePhone, type FakePhoneEvent } from './fake-phone.js';
import { keyOf, withHub, type FakePhoneState } from './state.js';

const Step = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('pair'), uri: z.string(), deviceName: z.string().optional() }),
  z.strictObject({ do: z.literal('connect') }),
  /** Unauthenticated socket, no handshake: follow with send-frame-hex to attack HS1/HS3 parsing. */
  z.strictObject({ do: z.literal('raw-connect') }),
  /** Connect presenting a different static key (e.g. a guessed/stolen public key without its secret). */
  z.strictObject({ do: z.literal('connect-as'), secretKeyHex: z.string().regex(/^[0-9a-f]{64}$/), mode: z.enum(['resume', 'pair']), tokenB64: z.string().optional() }),
  z.strictObject({ do: z.literal('send-text'), text: z.string().min(1) }),
  z.strictObject({ do: z.literal('send-image'), bytes: z.number().int().min(1).max(25 << 20) }),
  /** Encrypted but unvalidated message: the attacker controls the header. */
  z.strictObject({ do: z.literal('send-raw'), msg: z.record(z.string(), z.unknown()), bodyHex: z.string().optional() }),
  /** Bytes straight onto the socket, no encryption. */
  z.strictObject({ do: z.literal('send-frame-hex'), hex: z.string().regex(/^([0-9a-f]{2})*$/) }),
  z.strictObject({ do: z.literal('replay-last') }),
  z.strictObject({ do: z.literal('ping') }),
  z.strictObject({ do: z.literal('unpair') }),
  z.strictObject({ do: z.literal('wait'), ms: z.number().int().min(0).max(30_000) }),
  z.strictObject({ do: z.literal('disconnect') }),
  /** Fails the scenario unless a matching event arrives in time. */
  z.strictObject({
    do: z.literal('expect'),
    event: z.enum(['welcome', 'item.ack', 'pong', 'unpaired', 'error', 'socket.closed']),
    status: z.enum(['stored', 'rejected']).optional(),
    code: z.string().optional(),
    timeoutMs: z.number().int().min(1).max(30_000).optional(),
  }),
]);
export const ScenarioSchema = z.strictObject({ name: z.string(), steps: z.array(Step).min(1).max(500) });
export type Scenario = z.infer<typeof ScenarioSchema>;
export type ScenarioStep = z.infer<typeof Step>;

export interface StepResult {
  readonly step: number;
  readonly do: ScenarioStep['do'];
  readonly ok: boolean;
  readonly ms: number;
  readonly detail?: unknown;
}

/** Metadata-only view of an event (welcome, ack status, error code). */
export function describeEvent(e: FakePhoneEvent): unknown {
  switch (e.type) {
    case 'welcome':
      return { type: e.type, deviceNumber: e.welcome.deviceNumber, deviceId: e.welcome.deviceId };
    case 'item.ack':
      return { type: e.type, itemId: e.ack.itemId, status: e.ack.status, reason: e.ack.reason };
    default:
      return e;
  }
}

export async function runScenario(
  scenario: Scenario,
  state: FakePhoneState,
  onResult: (r: StepResult) => void = () => {},
): Promise<{ ok: boolean; state: FakePhoneState; results: StepResult[] }> {
  let phone: FakePhone | null = null;
  const results: StepResult[] = [];
  let ok = true;

  const hubTarget = () => {
    if (!state.hub) throw new Error('not paired: run a "pair" step first');
    return { host: state.hub.host, port: state.hub.port, hubPublicKey: fromB64url(state.hub.publicKey)! };
  };
  const need = () => {
    if (!phone) throw new Error('not connected');
    return phone;
  };

  for (const [i, step] of scenario.steps.entries()) {
    const t0 = performance.now();
    let detail: unknown;
    try {
      switch (step.do) {
        case 'pair': {
          const p = decodePairingUri(step.uri.trim());
          if (!p.ok) throw new Error(`${p.error.code}: ${p.error.message}`);
          await phone?.close();
          phone = await FakePhone.connect({
            host: p.value.host,
            port: p.value.port,
            hubPublicKey: p.value.hubPublicKey,
            staticKey: keyOf(state),
            mode: { mode: 'pair', token: p.value.token, deviceName: step.deviceName ?? state.name, model: 'fake-phone' },
          });
          state = withHub(state, p.value);
          detail = describeEvent({ type: 'welcome', welcome: phone.welcome });
          break;
        }
        case 'connect': {
          await phone?.close();
          phone = await FakePhone.connect({ ...hubTarget(), staticKey: keyOf(state), mode: { mode: 'resume' } });
          detail = describeEvent({ type: 'welcome', welcome: phone.welcome });
          break;
        }
        case 'raw-connect': {
          await phone?.close();
          const t = hubTarget();
          phone = await FakePhone.connectRaw(t.host, t.port, t.hubPublicKey);
          break;
        }
        case 'connect-as': {
          await phone?.close();
          const secretKey = fromHex(step.secretKeyHex);
          const mode =
            step.mode === 'pair'
              ? { mode: 'pair' as const, token: fromB64url(step.tokenB64 ?? '') ?? new Uint8Array(16), deviceName: 'rogue', model: 'fake-phone' }
              : { mode: 'resume' as const };
          phone = await FakePhone.connect({ ...hubTarget(), staticKey: { secretKey, publicKey: publicKeyFromSecret(secretKey) }, mode });
          detail = describeEvent({ type: 'welcome', welcome: phone.welcome });
          break;
        }
        case 'send-text':
          detail = describeEvent({ type: 'item.ack', ack: await need().sendText(step.text) });
          break;
        case 'send-image': {
          const bytes = new Uint8Array(step.bytes);
          for (let o = 0; o < bytes.length; o += 65_536) bytes.set(randomBytes(Math.min(65_536, bytes.length - o)), o);
          const ack = await need().sendItem(bytes, { kind: 'image', mime: 'image/png', source: 'fake', sensitive: false, createdAt: Date.now() }, 30_000);
          detail = describeEvent({ type: 'item.ack', ack });
          break;
        }
        case 'send-raw':
          need().sendRaw(step.msg as unknown as Message, step.bodyHex ? fromHex(step.bodyHex) : undefined);
          break;
        case 'send-frame-hex':
          need().sendFrame(fromHex(step.hex));
          break;
        case 'replay-last':
          need().replayLast();
          break;
        case 'ping':
          need().ping();
          break;
        case 'unpair':
          need().unpair();
          state = { ...state, hub: null };
          break;
        case 'wait':
          await new Promise((r) => setTimeout(r, step.ms));
          break;
        case 'disconnect':
          await phone?.close();
          phone = null;
          break;
        case 'expect': {
          const e = await need().waitFor(
            (e) =>
              e.type === step.event &&
              (step.status === undefined || (e.type === 'item.ack' && e.ack.status === step.status)) &&
              (step.code === undefined || ('code' in e && String(e.code) === step.code)),
            step.timeoutMs ?? 5000,
          );
          detail = describeEvent(e);
          break;
        }
      }
      const r: StepResult = { step: i, do: step.do, ok: true, ms: +(performance.now() - t0).toFixed(1), ...(detail === undefined ? {} : { detail }) };
      results.push(r);
      onResult(r);
    } catch (e) {
      ok = false;
      const r: StepResult = { step: i, do: step.do, ok: false, ms: +(performance.now() - t0).toFixed(1), detail: { error: (e as Error).message } };
      results.push(r);
      onResult(r);
      break;
    }
  }
  await phone?.close();
  return { ok, state, results };
}
