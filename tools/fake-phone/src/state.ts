// Persistent identity of one fake phone (synthetic keys only, gitignored under .fake-phones/).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { fromB64url, generateKeyPair, publicKeyFromSecret, toB64url, type KeyPair, type PairingPayload } from '@crossboard/protocol';

const B64_32 = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const StateSchema = z.strictObject({
  v: z.literal(1),
  name: z.string().min(1).max(40),
  secretKey: B64_32,
  hub: z.strictObject({ host: z.string(), port: z.number().int(), publicKey: B64_32, name: z.string() }).nullable(),
});
export type FakePhoneState = z.infer<typeof StateSchema>;

export function loadOrCreateState(path: string, name: string): FakePhoneState {
  if (existsSync(path)) {
    const parsed = StateSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
    if (!parsed.success) throw new Error(`fake phone state is invalid: ${path}`);
    return parsed.data;
  }
  return { v: 1, name, secretKey: toB64url(generateKeyPair().secretKey), hub: null };
}

export function saveState(path: string, state: FakePhoneState): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(state, null, 2));
}

export function keyOf(state: FakePhoneState): KeyPair {
  const secretKey = fromB64url(state.secretKey)!;
  return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
}

export function withHub(state: FakePhoneState, p: PairingPayload): FakePhoneState {
  return { ...state, hub: { host: p.host, port: p.port, publicKey: toB64url(p.hubPublicKey), name: p.hubName } };
}
