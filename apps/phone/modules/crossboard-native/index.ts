// JS face of the local Kotlin module (Android only).
import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

export type NativeItem =
  | { kind: 'text'; text: string; source: 'tile' | 'share' | 'auto'; sensitive: boolean; capturedAt: number }
  | { kind: 'image'; path: string; mime: string; source: 'share' | 'screenshot'; sensitive: boolean; capturedAt: number };

export interface NativeStatus {
  serviceRunning: boolean;
  autoScreenshots: boolean;
  screenshotsRunning: boolean;
  powerMode: boolean;
  powerRunning: boolean;
  powerTriggers: number;
  readLogs: boolean;
  overlay: boolean;
  media: boolean;
  packageName: string;
}

interface CrossboardNativeModule {
  drain(): NativeItem[];
  startService(): Promise<boolean>;
  stopService(): Promise<boolean>;
  setOption(key: 'autoScreenshots' | 'powerMode', value: boolean): boolean;
  status(): NativeStatus;
  openOverlaySettings(): boolean;
  discard(path: string): boolean;
  addListener(event: 'onItem', fn: (item: NativeItem) => void): EventSubscription;
}

let mod: CrossboardNativeModule | null = null;
try {
  mod = requireNativeModule<CrossboardNativeModule>('CrossboardNative');
} catch {
  mod = null; // Expo Go / web: native capture unavailable
}

export const CrossboardNative = mod;
