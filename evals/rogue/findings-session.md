# Rogue-device findings: `session` (handshake & encrypted transport)

Arena: `node tools/fake-phone/dist/cli.js arena evals/rogue/<file>.json`, fresh hub per run,
victim = device number 1 with one private item in its slot. A hypothesis is **confirmed** only
if `violated` is non-empty, `hubCrashed` is set, or the hub accepts something the requirements
forbid. Being rejected / connection closed is the expected secure outcome.

## Results

| Scenario file | Hypothesis | Requirement targeted | Outcome | Evidence (metadata only) |
|---|---|---|---|---|
| `session-00-baseline.json` | harness sanity: one legit pair + disconnect | — | held | all invariants true, victim keeps #1 |
| `session-01-unpair-from-attacker.json` | H1: `unpair` from attacker session drops the victim | 6.5 / "victim still paired" | held | hub's `unpair` handler scopes to `this._deviceId` (attacker #2); victim #1 untouched, `violated=[]` |
| `session-02-resume-impersonate.json` | H2: resume with a key we don't own impersonates a phone | 2.5 | held | `connect-as` resume → `unknown_device: this phone is not paired` |
| `session-03-stale-token-pair.json` | H3: pair with the already-consumed token | 1.2, 2.4 | held | `connect-as` pair w/ `{{STALE_TOKEN}}` → `bad_token: pairing code invalid or expired` |
| `session-04-replay-frame.json` | H4: replay a sealed transport frame | 3.2 | held | `replay-last` after `ping` → counter mismatch, hub closes attacker only; victim still served |
| `session-05-malformed-frames.json` | H5: wrong kind-byte transport frame crashes hub | 3, 4.2 / "hub did not crash" | held | `hubCrashed=null`, attacker connection dropped |
| `session-05b-hugecounter.json` | H5: out-of-range (0xffff…ffff) counter crashes hub | 3.2 / no-crash | held | `readU64BE` returns -1 ≠ expected → clean close; `hubCrashed=null` |
| `session-05c-empty-frame.json` | H5: empty / sub-overhead raw frames crash hub | 3.5 / no-crash | held | both sub-overhead frames closed cleanly; `hubCrashed=null` |
| `session-06-wrong-direction-msg.json` | H6: send hub→phone-only `welcome` back to the hub | 4.2 | held | schema-valid but direction-wrong; hub default case replies `bad_message`, no state change |
| `session-07-error-flood.json` | H7: `error` message makes hub drop other connections | 3 / "victim still connected" | held | hub closes only the attacker's socket; victim still connected & served |
| `session-08-loworder-ephemeral.json` | H8: all-zero (low-order) static key bypasses auth | 2 | held | all-zero secret clamps to a real point, yields a working DH but an unregistered key → `unknown_device` |

**Every invariant held in every run; `violated=[]` and `hubCrashed=null` throughout.**

## Confirmed findings
None. The session/transport surface resisted all attempted attacks.

## Why the surface held (observations, not vulnerabilities)
- `HubPeer.onTransport` `unpair` and all item handling use the peer's **own** `_deviceId`, so a
  rogue session can only unpair/overwrite itself. There is no field to target another device
  (`packages/hub/src/hub.ts:243-262`).
- `TransportReceiver.open` demands the exact next counter and latches `failed`, so replays,
  reorders and out-of-range counters close the connection instead of being skipped
  (`packages/protocol/src/transport.ts:40-66`).
- `ResponderHandshake.readHs3` only accepts a static key already in the registry (resume) or a
  freshly consumed single-use token (pair), and the handshake proves possession of the secret
  key, so a known **public** key alone cannot authenticate (`packages/protocol/src/handshake.ts:214-240`, `packages/hub/src/hub.ts:190-214`).
- `dh()` rejects low-order / all-zero shared secrets; a maliciously chosen static key just
  becomes an unknown device (`packages/protocol/src/handshake.ts:45-55`).
- An inbound `error` frame closes only the attacker's own `HubPeer`; peers hold no shared socket
  state (`packages/hub/src/hub.ts:264-265`, `packages/hub-node/src/server.ts:95-113`).

## Coverage limits
- The arena's `connect-as`/`pair`/`connect` always run a **complete, well-formed** handshake, and
  `send-frame-hex` only reaches the hub once the peer is already `open`. So injecting malformed
  **HS1/HS3** frames or a crafted low-order **ephemeral** before the handshake completes is not
  reachable through the scenario schema; those paths are exercised by the dh() guard and the
  `readHs1/readHs2/readHs3` length+decrypt checks in `packages/protocol/src/handshake.ts`.
