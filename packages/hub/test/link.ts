// In-memory "socket" between a PhonePeer and a HubPeer. Delivers frames until both sides are quiet.
import { PhonePeer, generateKeyPair, type KeyPair, type PhoneEvent, type PhoneMode } from '@crossboard/protocol';
import type { Hub, HubEvent, HubPeer } from '../src/index.js';

export interface Link {
  readonly phone: PhonePeer;
  readonly hubPeer: HubPeer;
  readonly hubEvents: HubEvent[];
  readonly phoneEvents: PhoneEvent[];
  closedBy: 'hub' | 'phone' | null;
  /** Deliver frames phone → hub (and any replies) until quiescent. */
  pump(toHub: Uint8Array[]): void;
}

export function connect(hub: Hub, staticKey: KeyPair, mode: PhoneMode, hubPublicKey: Uint8Array = hub.identity.publicKey): Link {
  const phone = new PhonePeer({ staticKey, hubPublicKey, mode });
  const hubPeer = hub.createPeer();
  const link: Link = {
    phone,
    hubPeer,
    hubEvents: [],
    phoneEvents: [],
    closedBy: null,
    pump(initial) {
      let toHub = [...initial];
      let toPhone: Uint8Array[] = [];
      for (let guard = 0; (toHub.length || toPhone.length) && guard < 10_000; guard++) {
        for (const f of toHub.splice(0)) {
          if (hubPeer.state === 'closed') break;
          const o = hubPeer.receive(f);
          toPhone.push(...o.send);
          link.hubEvents.push(...o.events);
          if (o.close) link.closedBy ??= 'hub';
        }
        for (const f of toPhone.splice(0)) {
          if (phone.state === 'closed') break;
          const o = phone.receive(f);
          toHub.push(...o.send);
          link.phoneEvents.push(...o.events);
          if (o.close) link.closedBy ??= 'phone';
        }
      }
    },
  };
  link.pump([phone.start()]);
  return link;
}

export function pairPhone(hub: Hub, name = 'Pixel', key: KeyPair = generateKeyPair()): { key: KeyPair; link: Link } {
  const { token } = hub.issuePairingToken();
  const link = connect(hub, key, { mode: 'pair', token, deviceName: name, model: 'Test' });
  return { key, link };
}
