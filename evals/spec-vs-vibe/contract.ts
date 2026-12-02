// The ONLY thing the vibe-coded version was given besides a one-line prompt: these signatures,
// so both implementations can be run by the same property tests. No requirements, no tests.
export type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };

export interface PairedDevice {
  readonly deviceId: string;
  readonly publicKey: string;
  readonly name: string;
  readonly model: string;
  readonly number: number;
  readonly colour: string;
  readonly pairedAt: number;
}

export interface Registry {
  readonly version: 1;
  readonly devices: readonly PairedDevice[];
}

export interface RegistryImpl {
  readonly emptyRegistry: Registry;
  pairDevice(reg: Registry, publicKey: Uint8Array, name: string, model: string, now: number): Result<{ registry: Registry; device: PairedDevice; isNew: boolean }>;
  unpairDevice(reg: Registry, deviceId: string): Registry;
  findByPublicKey(reg: Registry, publicKey: Uint8Array): PairedDevice | undefined;
  serializeRegistry(reg: Registry): string;
  deserializeRegistry(text: string): Result<Registry>;
}
