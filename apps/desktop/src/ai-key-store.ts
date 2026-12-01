// Stores the AI API key encrypted with the OS keychain (Electron safeStorage: DPAPI on Windows,
// Keychain on macOS, libsecret on Linux). The key never goes to a renderer and is never logged.
import { existsSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { safeStorage } from 'electron';

export interface StoredKey {
  /** Endpoint the key was saved for (keys are only reused for the same host; see keyFor). */
  readonly baseUrl: string;
  readonly key: string;
}

export class AiKeyStore {
  constructor(private readonly file: string) {}

  get available(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  /** null = nothing stored (fall back to .env); a stored empty key means "removed on purpose". */
  load(): StoredKey | null {
    if (!existsSync(this.file)) return null;
    try {
      const v = JSON.parse(safeStorage.decryptString(readFileSync(this.file))) as Partial<StoredKey>;
      return typeof v.baseUrl === 'string' && typeof v.key === 'string' ? { baseUrl: v.baseUrl, key: v.key } : null;
    } catch {
      return null; // other user / reinstalled OS: treat as not stored
    }
  }

  save(v: StoredKey): void {
    if (!this.available) throw new Error('OS encryption is not available, so the key cannot be stored safely.');
    writeFileSync(this.file, safeStorage.encryptString(JSON.stringify(v)), { mode: 0o600 });
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }
}
