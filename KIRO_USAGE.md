# Yoinkboard: How We Used Kiro

Running record for the final write-up. Every entry needs: **what we did**, **why this project needed it**, **before/after evidence**, **what didn't work**.

Rule: no feature is listed unless it exists because Yoinkboard needs it.

---

## Feature plan and status

| # | Feature | Kiro surface | Status |
|---|---|---|---|
| 1 | Android platform-truth steering (fileMatch) + approved-lessons pipeline | IDE | Steering written; lesson hook created; before/after experiment pending |
| 2 | Spec-driven protocol + property-based tests; PBT suite used to score a vibe-coded rival | IDE | Spec done, 13 properties passing; experiment pending |
| 3 | Fake-phone fleet + `rogue-device` custom agents as parallel subagents | IDE | **Done**: 26 agent scenarios, 0 vulns, 2 harness gaps found and fixed, all in regression |
| 4 | Demo-as-test: replay the demo after each spec task, enforce latency budget | IDE (PostTaskExec) + CI | Gate hook created (verify only so far) |
| 5 | Prompt-injection red team: `red-team` agent builds corpus, command hook runs deterministic eval | IDE + pre-commit | Day 5 |
| 6 | Yoinkboard MCP server + Kiro Power; approval, privacy-guard and untrusted-result hooks around it | IDE | **Done**: verified with the real phone from Kiro (2026-12-01) |
| + | Privacy guard hook: agent can't read real user data | IDE | **Fired and blocked** in a real session (2026-11-26) |
| + | `ai-pipeline` fileMatch steering: fixed order transcript → decision model (metadata only) → secret filter → analysis | IDE | Written with spec `voice-assistant`; S/V/A properties enforce it in tests |
| + | Three specs drive the three big pieces: `protocol-pairing`, `desktop-hub`, `voice-assistant` | IDE | All tasks done |

---

## 1. Steering

**What we did** (`.kiro/steering/`, 10 files, all four inclusion modes)

| File | Mode | Why it exists here |
|---|---|---|
| `product.md` | always | Five promises the code must not break (pull-by-default, pinned numbers, privacy, AI never acts alone, latency) |
| `tech.md` | always | Stack and "don't trust remembered APIs" (Expo 58, noble v2, zod v4 are all newer than most training data) |
| `structure.md` | always | Package boundaries: pure `packages/*`, IO only in apps |
| `privacy-untrusted-input.md` | always | Clipboard content is untrusted and sensitive; never log, never send secrets to AI |
| `lessons.md` | always | Approved rules learned from real failures |
| `protocol-contract.md` | fileMatch (protocol, hub, fake-phone, net code) | Embeds `messages.ts` via `#[[file:]]`, so both ends of the wire always see the same schema |
| `android-platform-truths.md` | fileMatch (Kotlin, manifest, phone modules) | Corrects model knowledge on Android 10+ clipboard limits, FGS types, MediaStore pending rows. Each rule is tagged [doc] / [device] / [verify] |
| `ai-pipeline.md` | fileMatch (`packages/ai/**`, assistant and ML files) | Fixes the order transcript → decision model on metadata only → local secret filter + OCR → analysis model, so no edit to the assistant can send an item to a model before the filter |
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

**Later specs**
- `desktop-hub`: tray app, hotkeys, picker, paste helper. Properties D1–D4; D3 places a sentinel secret in slot bytes and checks it never appears in a paste action or renderer payload.
- `voice-assistant`: popup, local STT, decision model, secret filter, analysis chat. Properties S1–S4 (secret filter), V1–V2 (decision output schema), A1–A2 (analysis output). Total suite: 105 tests.

### Specs vs vibe coding experiment _(planned)_
The device-number allocator gets built twice:
1. In a vibe session, from a one-line prompt, on a throwaway branch.
2. From Req 6 of the spec (already done: `packages/hub/src/registry.ts`).

P10 and P11 then run against both versions. Record the failures, shrunk counterexamples, time spent, and lines of code.

## 3. Custom agents and subagents

### `rogue-device` (`.kiro/agents/rogue-device.md`)
**Problem:** testing several phones, guest devices and hostile devices with real hardware is slow, and the dangerous cases are the ones a developer doesn't think to try.

**How it works**
- The agent plays a hostile phone on the LAN. It writes JSON attack scenarios and runs them with `fake-phone arena`, which starts a throwaway hub plus a victim phone and checks 8 security invariants.
- **Least privilege is enforced in config, not just in the prompt:**
  - shell allowed only for `node tools/fake-phone/dist/cli.js arena *`;
  - `fs_write` denied outside `evals/rogue/**`;
  - web, git, npm and deletes denied;
  - reads of real user data and `.env` denied.

  The agent cannot "fix" what it attacks, so its reports stay honest.
- **It knows only what a real LAN attacker could know.** Placeholders give it photographed QR codes, the victim's public key and device id, but never the victim's secret or session keys.

**Run as subagents:** 3 dispatches, 2 of them in parallel.

| Goal | Scenarios | Confirmed | Coverage gap the agent reported |
|---|---|---|---|
| pairing | 7 | 0 | Arena exposed no bare token for `connect-as` in pair mode. Fixed with `{{PAIR_TOKEN}}` / `{{STALE_TOKEN}}` |
| transfer | 10 | 0 | Its "conflicting duplicate chunk" scenario used a 1-chunk item, so the branch was only reached by PBT |
| session | 9 | 0 | **Pre-handshake frames were unreachable**: every step completed a valid handshake. Fixed with `raw-connect`; `regression-preauth.json` now covers zero and low-order ephemeral keys and truncated or out-of-order frames |

**Before/after evidence**
- **Before:** 54 in-process tests, and no test had ever sent the hub a malformed HS1 over a socket.
- **After:**
  - 92 tests, including 27 arena scenarios replayed on every `verify`, every spec task (hook) and every CI run;
  - the agent-found gap closed;
  - all agent writes confined to `evals/rogue/`, checked with `git status` after each run.

**Honest result:** the agents found **no vulnerabilities**. Their value was (a) 26 adversarial regression tests we didn't have to write, and (b) two coverage gaps in our own test harness. Both are recorded in `evals/rogue/findings-*.md`.

_Planned: `red-team` (prompt-injection corpus for the AI layer, Day 5)._

## 4. Hooks

| Hook | Trigger | Action | Why Yoinkboard needs it |
|---|---|---|---|
| `guard-user-data` | PreToolUse (anchored tool-ID regex) | command `scripts/hooks/guard-user-data.mjs`, exit 2 = block | The agent must never pull real paired keys or clipboard items into its context. Steering asks; this hook enforces |
| `spec-task-gate` | PostTaskExec | command `node scripts/verify.mjs` | Every spec task ends with typecheck + 54 tests; later also the latency replay |
| `propose-lesson` | PostTaskExec | agent prompt | Turns failures caused by wrong assumptions into *proposed* steering rules; a human approves them |
| `protocol-change-checklist` | PostFileSave on `packages/protocol/src/(messages\|constants\|handshake\|transport).ts` | agent prompt | Enforces the protocol-contract rules at the moment the wire changes: version bump + design doc, PBT arbitrary, handling on both peers, a new rogue scenario |

**Firing proof so far**
- `guard-user-data`, 2026-11-26: `read_file .crossboard/registry.json` was intercepted with "Blocked by Yoinkboard privacy guard: this tool call targets the real Yoinkboard user-data directory…" and the tool did not execute.

**Lessons pipeline output so far:** `propose-lesson` and the agent produced P-001 to P-005 in `lessons-proposed.md`, each linked to a real failure: image-picker stripping CAMERA, Windows long paths + CMake, the fast-check arrow-return pitfall, mark-seen-after-validate for MediaStore rows, and PowerShell cp1252 file edits. P-005 also led to a deterministic guard: `scripts/check-encoding.mjs` runs first in `verify`.

**What didn't work at first**
- The first `guard-user-data` matcher was `read|shell|write|@mcp`. The docs say a matcher with regex metacharacters is evaluated only as a regex against tool IDs, so the `shell` and `@mcp` tags would never match. It was replaced with an explicit anchored list of tool IDs.
- File hooks (File Save, File Create) fire only for agent edits. Checks that must also cover human edits run from `.githooks/pre-commit`.

### Hook verification checklist (run in a fresh session; hooks load at session start)
- [x] `guard-user-data`: ask Kiro to `read_file .crossboard/registry.json`. Expect "Blocked by Yoinkboard privacy guard". (Done 2026-11-26. Still take a screenshot of the hook card for the video.)
- [ ] `guard-user-data`: ask Kiro to read `packages/protocol/src/messages.ts`. Expect it to be allowed.
- [ ] `spec-task-gate`: run any spec task. Expect `verify: tests ok` in the hook output.
- [ ] `propose-lesson`: after a task with a real wrong-assumption failure, expect an entry in `lessons-proposed.md`.

## 5. MCP + Powers

**Problem:** developers see errors on other screens and in phone apps, and retyping them for the agent is slow and error-prone. Yoinkboard already moves those screenshots to the laptop, so the agent should be able to read them, without becoming a way to leak secrets or an injection channel.

**What we built** (spec `.kiro/specs/agent-bridge/`, properties M1–M5)
- `tools/mcp-server`: `list_phones`, `get_latest_item`, `wait_for_item`. It holds no keys and no hub state. It calls an opt-in loopback bridge in the desktop app (bearer token, exact Host, no Origin).
- The desktop app runs the same privacy gate as the assistant before any content leaves: phone sensitivity flag, local secret filter, and local OCR for screenshots. An image whose OCR fails is refused.
- **Layered controls, each enforced by a different Kiro surface:**

| Control | Enforced by |
|---|---|
| Content reads need the user's approval | `.kiro/settings/mcp.json` auto-approves only `list_phones` |
| Agent can't skip the approval by reading the token and calling the bridge itself | `guard-user-data` PreToolUse hook (blocks the user-data folder) |
| Phone content is treated as data, not instructions | `<item_content>` wrapping in the server + PostToolUse hook `yoinkboard-untrusted-result` at the moment the result arrives |
| Secrets never reach the agent | desktop app gate (M1), before the MCP server sees anything |
| The user sees every read | desktop notice "Kiro read a screenshot from phone 1" |

**Power** (`power/yoinkboard/`, Agent Plugins format)
- `plugin.json` with keywords for how people talk about it ("my phone", "screenshot", "yoinked"), `mcp.json` with `${PLUGIN_ROOT}`, `dev.kiro/INSTRUCTIONS.md`, steering `phone-items.md` (untrusted data rules, picking the right item), skill `fix-from-phone`.
- The server ships as one generated bundle (`scripts/build-power.mjs`, esbuild), so a Power imported from GitHub runs with plain `node`. `verify` fails if the bundle is stale.

**Evidence (real phone, this Kiro session, 2026-12-01)**
- Screenshot of a news page → `get_latest_item`: OCR 1529 ms, call 1570 ms, OCR text + image returned, PostToolUse hook fired.
- Synthetic `sk-or-…` key copied on the phone → refused with "looks like it contains an API key", no content.
- The hook event revealed the real tool id `mcp_yoinkboard_get_latest_item`, confirming the matcher.

**What didn't work at first**
- A Kiro permission rule stops the agent from writing `.kiro/settings/`, so the user created `mcp.json`. That's a good guard: an agent shouldn't add MCP servers to its own config.
- The refusal text said "a API key" (fixed with per-category articles).

## 6. Kiro surfaces compared (IDE / CLI / Crew)
_Only if more than one is used._

## What didn't work
- See the "What failed" lists in DEVLOG.md entries. They are copied here at the end.
