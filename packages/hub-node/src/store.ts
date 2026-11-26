// On-disk state for a hub: its static identity key and the paired-device registry.
// Never stores item content. Writes are atomic (temp file + rename).
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { fromB64url, publicKeyFromSecret, randomBytes, toB64url, type KeyPair } from '@crossboard/protocol';
import { deserializeRegistry, emptyRegistry, serializeRegistry, type Registry } from '@crossboard/hub';

const IdentitySchema = z.strictObject({ v: z.literal(1), secretKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export class HubStore {
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private path(name: string): string {
    return join(this.dir, name);
  }

  private writeAtomic(name: string, text: string): void {
    const tmp = this.path(`${name}.tmp`);
    writeFileSync(tmp, text, { mode: 0o600 });
    renameSync(tmp, this.path(name));
  }

  /** Loads the hub key, creating it on first run. A corrupt key is an error, not a silent reset (it would orphan every pairing). */
  loadOrCreateIdentity(): KeyPair {
    const file = this.path('identity.json');
    if (!existsSync(file)) {
      const secretKey = randomBytes(32);
      this.writeAtomic('identity.json', JSON.stringify({ v: 1, secretKey: toB64url(secretKey) }));
      return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
    }
    const parsed = IdentitySchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    const secretKey = parsed.success ? fromB64url(parsed.data.secretKey) : null;
    if (!secretKey || secretKey.length !== 32) throw new Error(`hub identity file is corrupt: ${file}`);
    return { secretKey, publicKey: publicKeyFromSecret(secretKey) };
  }

  /** Missing → empty. Corrupt → moved aside and empty, with `recovered: true` so the UI can say so. */
  loadRegistry(): { registry: Registry; recovered: boolean } {
    const file = this.path('registry.json');
    if (!existsSync(file)) return { registry: emptyRegistry, recovered: false };
    const r = deserializeRegistry(readFileSync(file, 'utf8'));
    if (r.ok) return { registry: r.value, recovered: false };
    renameSync(file, this.path(`registry.corrupt-${Date.now()}.json`));
    return { registry: emptyRegistry, recovered: true };
  }

  saveRegistry(registry: Registry): void {
    this.writeAtomic('registry.json', serializeRegistry(registry));
  }
}
