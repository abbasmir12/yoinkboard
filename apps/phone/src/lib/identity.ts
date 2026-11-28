// The phone's long-term key and its paired hub, kept in the Android Keystore-backed SecureStore.
import * as SecureStore from 'expo-secure-store';
import { fromB64url, generateKeyPair, publicKeyFromSecret, toB64url, type KeyPair, type PairingPayload } from '@crossboard/protocol';

const KEY = 'crossboard.identity.v1';
const HUB = 'crossboard.hub.v1';

export interface PairedHub {
  readonly host: string;
  readonly port: number;
  readonly publicKey: string; // base64url
  readonly name: string;
  readonly deviceNumber?: number;
  readonly colour?: string;
}

export async function loadOrCreateKey(): Promise<KeyPair> {
  const stored = await SecureStore.getItemAsync(KEY);
  const secretKey = stored ? fromB64url(stored) : null;
  if (secretKey && secretKey.length === 32) return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
  const kp = generateKeyPair();
  await SecureStore.setItemAsync(KEY, toB64url(kp.secretKey));
  return kp;
}

export async function loadHub(): Promise<PairedHub | null> {
  const raw = await SecureStore.getItemAsync(HUB);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PairedHub;
  } catch {
    return null;
  }
}

export async function saveHub(hub: PairedHub | null): Promise<void> {
  if (hub) await SecureStore.setItemAsync(HUB, JSON.stringify(hub));
  else await SecureStore.deleteItemAsync(HUB);
}

export const hubFromPayload = (p: PairingPayload): PairedHub => ({
  host: p.host,
  port: p.port,
  publicKey: toB64url(p.hubPublicKey),
  name: p.hubName,
});
