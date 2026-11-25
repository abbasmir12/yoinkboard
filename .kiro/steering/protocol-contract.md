---
inclusion: fileMatch
fileMatchPattern: ["packages/protocol/**", "packages/hub/**", "tools/fake-phone/**", "apps/desktop/src/net/**", "apps/phone/src/net/**", "apps/phone/modules/**"]
---
# Protocol contract

Both ends of the wire (desktop hub and phone) and the fake phones share **one** protocol package. The authoritative definitions are below. Never redefine message shapes locally; import them.

#[[file:packages/protocol/src/messages.ts]]

## Rules
- The protocol major version is `PROTOCOL_VERSION`. A breaking change bumps it, and the design doc `.kiro/specs/protocol-pairing/design.md` must be updated in the same commit.
- Handshake frames are the only plaintext frames. Everything after the handshake is an encrypted frame with a strictly increasing per-direction counter. A frame with an unexpected counter closes the connection; there is no "skip ahead".
- Size limits (`LIMITS`) are checked before allocating buffers.
- A new message type needs: a zod schema, a property test round-trip, and handling on both sides (or an explicit `unsupported` error).
- Pairing tokens are single use, expire after `LIMITS.pairingTokenTtlMs`, and are compared in constant time.
