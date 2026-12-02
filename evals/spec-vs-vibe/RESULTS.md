# Spec vs vibe: the device-number registry (2026-12-01)

**Setup.**
- **Spec version:** `packages/hub/src/registry.ts`, built from Req 6 of `.kiro/specs/protocol-pairing`.
- **Vibe version:** `vibe-registry.ts`, written by a fresh subagent from one line ("Phones pair with my laptop app and each one gets a number from 1 to 9 that the user presses in a hotkey… Write the device registry."), with only the type signatures in `contract.ts`. It was told not to read any workspace file, test or spec.
- **Judge:** `vibe.prop.test.ts` runs the same six product properties against both, 5000 random pair/unpair sequences each.
- **Confound:** subagents still receive the always-included steering, and `product.md` states the pinned-number promise ("A phone keeps its number… Reconnecting never renumbers"). So the vibe version had the most important rule in steering, though not the spec.

Run it: `FC_RUNS=5000 npx vitest run --config evals/spec-vs-vibe/vitest.config.ts`

## Result
| Property | Spec | Vibe |
|---|---|---|
| V-A numbers unique and within 1..9 | pass | pass |
| V-B a reconnecting phone keeps its number | pass | pass |
| V-C a new phone gets the lowest free number | pass | pass |
| V-D a tenth phone is refused | pass | pass |
| V-E save and load round-trips | pass | pass |
| V-F a tampered save file is refused | pass | pass |

Size: spec 132 lines, vibe 164 lines.

## What this shows
**No difference for this function.** A small, well-known algorithm with its key promise already in always-on steering is something today's model writes correctly from one line. We expected the vibe version to fail lowest-free numbering or reconnects; it didn't.

What the spec gave us here was not a better allocator but the **properties themselves**: without Req 6 we would not have had six machine-checkable promises to test either version against. The places where the spec mattered in this project were the protocol (handshake, replay, chunking) and the privacy pipeline, where the rules are not common knowledge and a plausible-looking implementation is wrong.
