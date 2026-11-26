import { networkInterfaces } from 'node:os';

const PRIVATE = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];

/** Private, non-internal IPv4 addresses, most likely Wi-Fi/Ethernet first. */
export function lanIPv4Addresses(): string[] {
  const out: { name: string; address: string }[] = [];
  for (const [name, infos] of Object.entries(networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family === 'IPv4' && !info.internal && PRIVATE.some((re) => re.test(info.address))) out.push({ name, address: info.address });
    }
  }
  // Virtual adapters (WSL, Hyper-V, VirtualBox, Docker) are unreachable from a phone.
  const virtual = /vethernet|wsl|hyper-v|virtualbox|vmware|docker|vbox|loopback/i;
  out.sort((a, b) => Number(virtual.test(a.name)) - Number(virtual.test(b.name)));
  return out.map((x) => x.address);
}

export function pickLanAddress(): string | null {
  return lanIPv4Addresses()[0] ?? null;
}
