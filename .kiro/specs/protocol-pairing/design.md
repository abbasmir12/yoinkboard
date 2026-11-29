# Design: Protocol and Pairing

## Overview
Two pure-TypeScript packages, with no IO:

- **`@crossboard/protocol`**: constants and limits, message schemas (zod), binary framing, pairing URI, handshake, transport encryption, chunking and reassembly.
- **`@crossboard/hub`**: device registry, pairing tokens, latest-item slots, paste-target resolution, and `HubPeer`. `HubPeer` is a per-connection state machine: it takes inbound bytes and returns outbound bytes plus events.

Sockets live in the apps. Because the core is IO-free, the fake phones, the MCP server, the demo replay and the property tests all exercise the exact code the real hub runs.

### Crypto library choice
We use `@noble/curves`, `@noble/ciphers` and `@noble/hashes` instead of libsodium (ADR-006, revised):
- They are pure JS and audited.
- One implementation runs in Node, Electron and Hermes (React Native).
- `react-native-libsodium` implements only a subset of the API and has open compatibility issues with recent Expo SDKs.
- Hermes needs `crypto.getRandomValues`. The phone app installs it from `expo-crypto` at startup.
- Throughput in Hermes will be measured. Budget: a 2 MB screenshot encrypts in < 300 ms.

## Wire format
Every WebSocket message is one binary frame:

```
byte 0      frame kind: 0x01 HS1, 0x02 HS2, 0x03 HS3, 0x10 TRANSPORT
bytes 1..   kind-specific body
```

- **HS1** (phone → hub): `ephemeralPk[32]`.
- **HS2** (hub → phone): `ephemeralPk[32] || ciphertext(hubInfo)`.
- **HS3** (phone → hub): `ciphertext(phoneStaticPk)[32+16] || ciphertext(authPayload)`.
- **TRANSPORT**: `counter[8, big-endian] || ciphertext(plaintext)`.

Transport plaintext is `u32be headerLength || header JSON (UTF-8) || body bytes`. The header is a protocol message validated with zod. The body carries binary data, so chunks avoid base64.

## Handshake (Noise XK pattern, simplified, not audited)
Notation:
- `DH` = X25519.
- `H` = SHA-256.
- `HKDF2(ck, ikm)` = HKDF-SHA256 with salt = `ck` and empty info, expanded to 64 bytes and split into `(ck', k)`.
- `AEAD` = XChaCha20-Poly1305 with a zero nonce. Each `k` is used for exactly one encryption.

Initialisation:
- `h = ck = H("Crossboard_XK_25519_XChaChaPoly_SHA256_v1")`.
- `h = H(h || hubStaticPk)`. The phone knows the hub's static key from the QR code or its stored pairing.

Message flow:

| Msg | Phone | Hub |
|---|---|---|
| HS1 → | gen `e_p`; `h=H(h‖e_p.pub)`; `(ck,k1)=HKDF2(ck, DH(e_p, S_h))` | `h=H(h‖e_p.pub)`; same `k1` via `DH(s_h, e_p.pub)` |
| ← HS2 | `h=H(h‖e_h.pub)`; `(ck,k2)=HKDF2(ck, DH(e_p,e_h))`; decrypt hubInfo with `k2`, AAD `h` → proves hub holds `s_h` (k depends on `es`) | gen `e_h`; same steps; `c=AEAD(k2, hubInfo, h)`; `h=H(h‖c)` |
| HS3 → | `c1=AEAD(k2 [n=1], S_p, h)`; `h=H(h‖c1)`; `(ck,k3)=HKDF2(ck, DH(s_p, e_h))`; `c2=AEAD(k3, auth, h)`; `h=H(h‖c2)` | decrypt `S_p`; `DH(e_h, S_p)`; decrypt `auth`; check token or registry |
| split | `(kP2H, kH2P) = HKDF2(ck, ∅)` | same |

- Each handshake key has a Noise-style nonce counter `n`, which resets on every `mixKey`. `k2` encrypts `hubInfo` with `n=0` and `S_p` with `n=1`, so no (key, nonce) pair is ever reused. (Implementation note: this replaces an earlier draft that derived a separate `k2'`.)
- `hubInfo` = `{ v, hubName }`.
- `auth` = `{ v, mode: 'pair', token, deviceName, model }` or `{ v, mode: 'resume' }`.
- After the split, the hub sends `welcome` (or `error` followed by close) as the first transport frame.

Security properties:
- **Hub authentication:** `k1` and `k2` require `s_h` (Req 2.3).
- **Phone authentication:** `k3` requires `s_p` (Req 2.4, 2.5).
- **Forward secrecy:** `ee` (Req 2.2).
- **Token confidentiality:** the token is only ever sent inside `c2`.

## Transport
- Per-direction state: `{ key, counter: bigint }`.
- Nonce (24 bytes) = 16 zero bytes followed by the 8-byte big-endian counter. Direction separation comes from distinct keys.
- AAD = frame kind byte plus the counter bytes.
- The receiver requires `counter === expected`, then increments `expected` (Req 3.2).

## Messages (protocol v1)

| type | direction | header fields | body |
|---|---|---|---|
| `welcome` | H→P | `deviceId, deviceNumber, colour, hubName` | none |
| `item.offer` | P→H | `itemId, kind: text\|image, mime, size, sha256, chunkCount, source: share\|tile\|app\|screenshot\|auto\|fake, sensitive, createdAt` | none |
| `item.chunk` | P→H | `itemId, index` | bytes |
| `item.ack` | H→P | `itemId, status: stored\|rejected, reason?` | none |
| `ping` / `pong` | both | `t` / `t, echo` | none |
| `unpair` | both | none | none |
| `error` | both | `code, message` | none |

Error codes: `bad_message`, `unsupported_version`, `bad_token`, `unknown_device`, `registry_full`, `too_large`, `too_many_inflight`, `integrity`.

## Limits

| Name | Value |
|---|---|
| `chunkBytes` | 65 536 |
| `maxFrameBytes` | 131 072 |
| `maxTextBytes` | 1 MiB |
| `maxImageBytes` | 20 MiB |
| `maxInflightItems` | 4 |
| `pairingTokenTtlMs` | 120 000 |
| `handshakeTimeoutMs` | 5 000 |
| `maxDevices` | 9 |

## Hub components
- **`Registry`** (immutable value + pure functions): `pair(reg, pk, name, now)`, `unpair(reg, deviceId)`, `byKey`, `byNumber`, `serialize`/`deserialize`.
  - `deviceId` = the first 8 bytes of `H(staticPk)`, as hex.
  - `colour` = `PALETTE[number-1]`.
- **`PairingTokens`**: issue, consume (single use, TTL, constant-time compare).
- **`Slots`**: latest item per device (metadata plus bytes held in memory).
- **`resolvePasteTarget(registry, slots, request)`** returns one of:
  - `{ kind: 'item', deviceId }`
  - `{ kind: 'picker', deviceIds }`
  - `{ kind: 'nothing' }`
- **`HubPeer`**: the state machine `awaitHs1 → awaitHs3 → open → closed`.
  - `receive(bytes, now)` returns `{ send: Uint8Array[], events: HubEvent[], close?: reason }`.
  - Events: `paired`, `connected`, `item.stored`, `item.rejected`, `unpaired`, `closed`. Events carry metadata only, never content.
- **`PhonePeer`** (in protocol, used by the phone app and fake phones): the mirror state machine, plus `sendItem(bytes, meta)` which yields the frames to send.

## Correctness properties (fast-check)

| ID | Property | Validates |
|---|---|---|
| P1 | Pairing URI `decode(encode(x)) = x` for all valid payloads, and decode rejects every single-field corruption | 1.3, 1.4 |
| P2 | For random key pairs, the phone and hub derive equal keys, with send ≠ receive | 2.1, 2.7 |
| P3 | A handshake with a wrong hub static key fails at HS2 on the phone, and no HS3 is produced | 2.3 |
| P4 | Transport round-trip for random plaintexts and random frame sequences | 3.4 |
| P5 | Any single-bit flip in a transport frame causes rejection | 3.3 |
| P6 | Any replayed, dropped or swapped frame causes rejection | 3.2 |
| P7 | Message `decode(encode(m)) = m` for arbitrary valid messages with bodies | 4.3 |
| P8 | Random bytes and random JSON headers never throw out of `decode`; they return an error result | 4.2 |
| P9 | Reassembly yields the original for any permutation with duplicates; a wrong length or out-of-range index is rejected | 5.3, 5.4 |
| P10 | Numbers are pinned and unique under random sequences of pair, unpair, connect and disconnect | 6.2, 6.3 |
| P11 | Registry `deserialize(serialize(r)) = r` | 6.7 |
| P12 | The resolver matches a simple reference model on random slot states | 7.1–7.4 |
| P13 | End-to-end: a fake phone pairs, resumes and sends random items through `HubPeer`; every item is stored byte-identical | 2, 3, 5 |

## Error handling
- Every decode path returns `Result<T, ProtocolError>` and never throws on untrusted input.
- `HubPeer` converts errors into an `error` frame where the protocol allows it, then closes.
- Error messages never include content bytes.

## Testing strategy
- Unit tests cover the known vectors (fixed keys produce fixed transcripts) so that accidental changes get caught.
- Property tests P1–P13 run with 200 runs by default, and with 2000 runs when `FC_RUNS=2000` is set in CI.

## Changelog
- 2026-11-28: added item source `auto` (phone power mode, clipboard captured without a tap). Additive. Phones that send `auto` need a hub from this commit or later; no version bump, because no released build exists yet.

