// PURE: what should a paste hotkey do? No Electron, no content. (desktop-hub Req 4.3, 6.2, 7.1)
import type { MimeType, ItemKind } from '@crossboard/protocol';
import type { Hub, PasteRequest } from '@crossboard/hub';

export interface PickerCandidate {
  readonly deviceId: string;
  readonly number: number;
  readonly colour: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly size: number;
  readonly receivedAt: number;
}

export type PasteAction =
  | { readonly kind: 'paste'; readonly deviceId: string; readonly itemId: string; readonly mime: MimeType }
  | { readonly kind: 'picker'; readonly candidates: readonly PickerCandidate[] }
  | { readonly kind: 'notice'; readonly message: string };

type HubView = Pick<Hub, 'resolvePaste' | 'device' | 'slots' | 'registry'>;

export function decidePaste(hub: HubView, request: PasteRequest): PasteAction {
  const target = hub.resolvePaste(request);
  if (target.kind === 'item') {
    const slot = hub.slots.get(target.deviceId)!;
    return { kind: 'paste', deviceId: target.deviceId, itemId: slot.itemId, mime: slot.mime };
  }
  if (target.kind === 'picker') {
    const candidates = target.deviceIds.map((deviceId) => {
      const d = hub.device(deviceId)!;
      const s = hub.slots.get(deviceId)!;
      return { deviceId, number: d.number, colour: d.colour, name: d.name, kind: s.kind, size: s.size, receivedAt: s.receivedAt };
    });
    return { kind: 'picker', candidates };
  }
  if (request.kind === 'number') {
    const d = hub.registry.devices.find((x) => x.number === request.number);
    return { kind: 'notice', message: d ? `Nothing from ${d.name} (${d.number}) yet` : `No phone is paired as number ${request.number}` };
  }
  return { kind: 'notice', message: hub.registry.devices.length ? 'Nothing from your phones yet' : 'No phone paired yet. Open Yoinkboard to pair one.' };
}
