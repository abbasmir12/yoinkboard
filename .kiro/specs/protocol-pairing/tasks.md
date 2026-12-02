# Implementation Plan: Protocol and Pairing

- [x] 1. Scaffold packages and tooling
  - Root npm workspaces, `tsconfig.base.json`, vitest, fast-check
  - `packages/protocol` and `packages/hub` with `src/`, `test/`, `package.json`, `tsconfig.json`
  - `scripts/verify.mjs` (typecheck + tests)
  - _Requirements: 4.1_

- [x] 2. Constants, bytes helpers and result type
  - `LIMITS`, `PROTOCOL_VERSION`, `PALETTE`, base64url, hex, constant-time equality, `Result`
  - _Requirements: 1.2, 2.4, 3.5_

- [x] 3. Message schemas and framing
  - [x] 3.1 zod schemas for all v1 messages and error codes (`messages.ts`)
  - [x] 3.2 Plaintext encode/decode (`u32 header length || JSON || body`)
  - [x]* 3.3 Property P7 (round-trip) and P8 (garbage never throws)
  - _Requirements: 4.1–4.4_

- [x] 4. Pairing URI
  - [x] 4.1 `encodePairingUri` / `decodePairingUri` with strict validation
  - [x]* 4.2 Property P1
  - _Requirements: 1.1, 1.3, 1.4_

- [x] 5. Handshake
  - [x] 5.1 Symmetric state (`mixHash`, `mixKey`, `encryptAndHash`, `decryptAndHash`, `split`)
  - [x] 5.2 Phone (initiator) and hub (responder) handshake functions for HS1–HS3
  - [x]* 5.3 Properties P2 and P3, plus a fixed-vector unit test
  - _Requirements: 2.1–2.3, 2.7_

- [x] 6. Transport encryption
  - [x] 6.1 `TransportSender` / `TransportReceiver` with strict counters and size checks
  - [x]* 6.2 Properties P4, P5 and P6
  - _Requirements: 3.1–3.5_

- [x] 7. Chunking and reassembly
  - [x] 7.1 `planChunks(bytes)` → offer + chunks; `Reassembler` with size, index, length and SHA-256 checks
  - [x]* 7.2 Property P9
  - _Requirements: 5.1–5.4_

- [x] 8. Hub registry and pairing tokens
  - [x] 8.1 `Registry` pure functions (pair, unpair, lookup, serialize)
  - [x] 8.2 `PairingTokens` (issue, consume, TTL, single use)
  - [x]* 8.3 Properties P10 and P11
  - _Requirements: 1.2, 6.1–6.7_

- [x] 9. Slots and paste-target resolution
  - [x] 9.1 `Slots` + `resolvePasteTarget`
  - [x]* 9.2 Property P12 against the specification
  - _Requirements: 7.1–7.4_

- [x] 10. Peer state machines
  - [x] 10.1 `PhonePeer` (protocol package): connect (pair or resume), `sendItem`, handle `welcome`/`ack`/`error`
  - [x] 10.2 `HubPeer` (hub package): handshake, token or registry check, welcome, offers, chunks, acks, in-flight limit, unpair
  - [x]* 10.3 Property P13 (end-to-end, in memory)
  - _Requirements: 2.4–2.6, 4.2, 5.2, 5.5, 5.6, 6.4–6.6_

- [x] 11. Checkpoint: `npm run verify` passes; record test counts and property run counts in docs/DEVLOG.md and docs/KIRO_USAGE.md

Tasks marked `*` are property-based test tasks.

## Follow-ups found during implementation
- [x] Measure handshake and 2 MB encrypt time in Hermes on a real phone (Node baseline: 9 ms and 52 ms) (release build: 268 ms and 3410 ms; DEVLOG 2026-11-28)
- [x] Verify `TextDecoder({ fatal: true })` and `crypto.getRandomValues` (via `expo-crypto`) exist in Hermes on Expo SDK 58 (not relied on: protocol uses a pure-JS strict utf8Decode, and getRandomValues is polyfilled from expo-crypto; pairing works on the device)
