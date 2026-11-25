// Latest item per paired device. Bytes stay in memory only.
import type { ItemKind, ItemSource, MimeType } from '@crossboard/protocol';

export interface SlotMeta {
  readonly deviceId: string;
  readonly itemId: string;
  readonly kind: ItemKind;
  readonly mime: MimeType;
  readonly size: number;
  readonly source: ItemSource;
  readonly sensitive: boolean;
  readonly createdAt: number;
  readonly receivedAt: number;
}

export interface SlotItem extends SlotMeta {
  readonly bytes: Uint8Array;
}

export class Slots {
  private readonly items = new Map<string, SlotItem>();

  set(item: SlotItem): void {
    this.items.set(item.deviceId, item);
  }

  get(deviceId: string): SlotItem | undefined {
    return this.items.get(deviceId);
  }

  clear(deviceId: string): void {
    this.items.delete(deviceId);
  }

  /** Metadata only: safe to log, show in UI or pass to the resolver. */
  metas(): SlotMeta[] {
    return [...this.items.values()].map(({ bytes: _bytes, ...meta }) => meta);
  }
}
