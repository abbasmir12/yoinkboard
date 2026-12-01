// PURE: the metadata-only state sent to the renderer (desktop-hub Req 3.1, 6.2).
import type { Hub } from '@crossboard/hub';

export interface DeviceView {
  readonly deviceId: string;
  readonly number: number;
  readonly colour: string;
  readonly name: string;
  readonly model: string;
  readonly connected: boolean;
  readonly latest: { readonly kind: 'text' | 'image'; readonly size: number; readonly receivedAt: number } | null;
}

export interface ViewState {
  readonly hubName: string;
  readonly address: string | null;
  readonly port: number;
  readonly devices: readonly DeviceView[];
  readonly pushMode: boolean;
  readonly voice: boolean;
  readonly assistant: boolean;
  readonly agents: boolean;
  readonly aiReady: boolean;
  readonly hotkeyFailures: readonly string[];
  readonly pasteHelper: 'ready' | 'starting' | 'unavailable';
}

export function buildViewState(
  hub: Pick<Hub, 'registry' | 'slots' | 'connectedDeviceIds' | 'hubName'>,
  extra: Omit<ViewState, 'devices' | 'hubName'>,
): ViewState {
  const connected = new Set(hub.connectedDeviceIds());
  const devices = hub.registry.devices.map((d) => {
    const s = hub.slots.get(d.deviceId);
    return {
      deviceId: d.deviceId,
      number: d.number,
      colour: d.colour,
      name: d.name,
      model: d.model,
      connected: connected.has(d.deviceId),
      latest: s ? { kind: s.kind, size: s.size, receivedAt: s.receivedAt } : null,
    };
  });
  return { hubName: hub.hubName, devices, ...extra };
}
