# Crossboard: How We Used Kiro

Running record for the final write-up. Every entry needs: **what we did**, **why this project needed it**, **before/after evidence**, **what didn't work**.

Rule: no feature is listed unless it exists because Crossboard needs it.

---

## Feature plan and status

| # | Feature | Kiro surface | Status |
|---|---|---|---|
| 1 | Android platform-truth steering (fileMatch) + approved-lessons pipeline | IDE | Steering written; lesson hook created; before/after experiment pending |
| 2 | Spec-driven protocol + property-based tests; PBT suite used to score a vibe-coded rival | IDE | Spec done, 13 properties passing; experiment pending |
| 3 | Fake-phone fleet + `rogue-device` custom agents as parallel subagents | IDE | `sealRaw()` hook point ready; CLI + agent next |
| 4 | Demo-as-test: replay the demo after each spec task, enforce latency budget | IDE (PostTaskExec) + CI | Gate hook created (verify only so far) |
| 5 | Prompt-injection red team: `red-team` agent builds corpus, command hook runs deterministic eval | IDE + pre-commit | Day 5 |
| 6 | Crossboard MCP server + Kiro Power + PreToolUse hook that forces redaction | IDE (+ Crew, conditional) | Day 6 |
| + | Privacy guard hook: agent can't read real user data | IDE | Created, self-tested 6/6, firing proof pending |

---

## 1. Steering

**What we did** (`.kiro/steering/`, 9 files, all four inclusion modes)

| File | Mode | Why it exists here |
|---|---|---|
| `product.md` | always | Five promises the code must not break (pull-by-default, pinned numbers, privacy, AI never acts alone, latency) |
| `tech.md` | always | Stack and "don't trust remembered APIs" (Expo 58, noble v2, zod v4 are all newer than most training data) |
| `structure.md` | always | Package boundaries: pure `packages/*`, IO only in apps |
| `privacy-untrusted-input.md` | always | Clipboard content is untrusted and sensitive; never log, never send secrets to AI |
| `lessons.md` | always | Approved rules learned from real failures |
| `protocol-contract.md` | fileMatch (protocol, hub, fake-phone, net code) | Embeds `messages.ts` via `#[[file:]]`, so both ends of the wire always see the same schema |
| `android-platform-truths.md` | fileMatch (Kotlin, manifest, phone modules) | Corrects model knowledge on Android 10+ clipboard limits, FGS types, MediaStore pending rows. Each rule is tagged [doc] / [device] / [verify] |
| `latency-budget.md` | auto | Loaded only when performance comes up |
| `lessons-proposed.md` | manual | Hook output waiting for human approval; not active guidance |

**Strategy**
Steering that costs context on every request is kept short and limited to hard rules. Platform knowledge loads only when the agent touches matching files.

The confidence tags make the steering honest: a [verify] rule tells the agent to check before relying on it, and rules are promoted to [device] once confirmed on our test phone.

**Before/after evidence** _(planned)_
Run the same prompt ("send the clipboard to the laptop whenever the user copies something") in two fresh sessions on `apps/phone/modules/**`, one with `android-platform-truths.md` disabled and one with it enabled. Save both outputs to `docs/evidence/steering-android-before.md` and `-after.md`.

## 2. Specs + property-based testing

**Spec** `.kiro/specs/protocol-pairing/`:
- 7 requirements in EARS form.
- A design that writes the handshake as a message table and maps 13 correctness properties to requirement IDs.
- 11 tasks, 9 of them with property-test sub-tasks.

**Properties implemented** (fast-check, 200 runs locally, 2000 in CI)

| ID | What it checks |
|---|---|
| P1 | Pairing URI round-trip; strict rejection of missing, duplicate, unknown or wrong-length fields |
| P2 | Phone and hub derive equal, direction-distinct keys |
| P3 | MITM: a phone that scanned hub A never completes with impostor B, and never reveals its token |
| — | Forged identity: claiming another phone's public key fails at HS3 |
| — | Any bit flip in HS2/HS3 breaks the handshake |
| P4–P6 | Transport round-trip; any bit flip rejected; replay, drop and swap rejected, after which the receiver stays failed |
| P7–P8 | Message round-trip; random bytes or JSON never throw; extra fields rejected |
| P9 | Chunk reassembly under any order and duplicates; wrong length, out-of-range index or tampered byte rejected |
| P10–P11 | Device numbers pinned, unique, lowest-free under random pair/unpair sequences; registry persistence round-trip |
| P12 | Paste-target resolution matches Req 7 on random states, including stale slots of unpaired phones |
| P13 | End-to-end: pair, resume, random text and image items arrive byte-identical |

**What PBT caught**
- **A wrong test vector.** It wasn't found by PBT as such. The strict canonical base64url decoder (written so P1's round-trip could hold) rejected `'AB'`, a string I had wrongly assumed was canonical. A lax decoder would accept two strings for one key, and only the strict decoder made that visible.
- **CI-level run counts matter.** At 2000 runs, one property hit the timeout. Not a protocol bug, but it showed the local 200-run setting hides slow properties.

### Specs vs vibe coding experiment _(planned)_
The device-number allocator gets built twice:
1. In a vibe session, from a one-line prompt, on a throwaway branch.
2. From Req 6 of the spec (already done: `packages/hub/src/registry.ts`).

P10 and P11 then run against both versions. Record the failures, shrunk counterexamples, time spent, and lines of code.

## 3. Custom agents and subagents
_Planned: `rogue-device` (Day 2–4) and `red-team` (Day 5)._

## 4. Hooks

| Hook | Trigger | Action | Why Crossboard needs it |
|---|---|---|---|
| `guard-user-data` | PreToolUse (anchored tool-ID regex) | command `scripts/hooks/guard-user-data.mjs`, exit 2 = block | The agent must never pull real paired keys or clipboard items into its context. Steering asks; this hook enforces |
| `spec-task-gate` | PostTaskExec | command `node scripts/verify.mjs` | Every spec task ends with typecheck + 54 tests; later also the latency replay |
| `propose-lesson` | PostTaskExec | agent prompt | Turns failures caused by wrong assumptions into *proposed* steering rules; a human approves them |

**What didn't work at first**
- The first `guard-user-data` matcher was `read|shell|write|@mcp`. The docs say a matcher with regex metacharacters is evaluated only as a regex against tool IDs, so the `shell` and `@mcp` tags would never match. It was replaced with an explicit anchored list of tool IDs.
- File hooks (File Save, File Create) fire only for agent edits. Checks that must also cover human edits run from `.githooks/pre-commit`.

### Hook verification checklist (run in a fresh session; hooks load at session start)
- [ ] `guard-user-data`: ask Kiro to `read_file .crossboard/registry.json`. Expect "Blocked by Crossboard privacy guard". Screenshot the hook card.
- [ ] `guard-user-data`: ask Kiro to read `packages/protocol/src/messages.ts`. Expect it to be allowed.
- [ ] `spec-task-gate`: run any spec task. Expect `verify: tests ok` in the hook output.
- [ ] `propose-lesson`: after a task with a real wrong-assumption failure, expect an entry in `lessons-proposed.md`.

## 5. MCP + Powers
_Day 6._

## 6. Kiro surfaces compared (IDE / CLI / Crew)
_Only if more than one is used._

## What didn't work
- See the "What failed" lists in DEVLOG.md entries. They are copied here at the end.
