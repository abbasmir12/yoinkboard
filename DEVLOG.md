# Crossboard: Dev Log

Dated entries: what changed, why, surprises, failures, Kiro feature involved, measured numbers.

---

## 2026-11-25: Planning

**What changed**
- Read the master brief. Created STATUS.md, DEVLOG.md, KIRO_USAGE.md and DECISIONS.md.
- No app code yet.

**Research**
- Studied the Kiroween 2025 winner (InteractionKit).
  - Its `.kiro/` held 3 file-edited → ask-agent hooks, 5 always-on steering docs, 2 specs and Context7 MCP.
  - It used no PBT, no powers, no custom agents and no steering inclusion modes.
- Checked current Kiro docs for hook triggers (`kiro.dev/docs/hooks/types.md`).

**Surprises**
- **File hooks ignore human edits.** File Create/Save/Delete hooks fire only for edits the agent makes. Hooks keyed on prompt files would never fire when a human edits a prompt, so our deterministic checks also need a git pre-commit hook or a CI job.
- **PreToolUse input rewrite needs a recent IDE.** `updatedInput` on PreToolUse requires Kiro IDE 1.4.236+.
- **Stop hooks can keep the agent working.** Exiting 1, or returning `{"decision":"block"}`, forces another agent turn.
- **Kiro Crew is a separate local agent.** Crew runs its own gateway with schedules, heartbeats and lessons. The docs don't describe a packaged "Crew app" format, so what counts as a "Kiro Crew App" for the bonus is unverified.
- **AGENTS.md is always included.** `MyApp/AGENTS.md` (Expo SDK 58 rules) is loaded as steering. It is useful, but will need moving with the app.

**Environment**
- Node v24.18.0, npm 12.2.0, OpenJDK 21.
- `adb` is not installed.
- The workspace root is not a git repo. `MyApp/` is its own repo with one commit.
- Expo SDK 58 / RN 0.88.1.

**Kiro features involved**
- Introspect sub-agent: docs reference.
- Web search and fetch: last year's winner.

---

## 2026-11-25 (afternoon): Repo, steering, protocol spec, protocol + hub packages

**What changed**
- **Repo reorganisation.**
  - `MyApp/` moved to `apps/phone`.
  - The Electron hello-world (`main.js`, `preload.js`, `index.html`, old `package.json`), `MyApp/.git` (1 template commit) and `MyApp/.claude` were moved to `%TEMP%\crossboard-backup-20261125` rather than deleted.
  - Added an MIT `LICENSE`, npm workspaces, strict TS config, vitest + fast-check.
- **Steering** (`.kiro/steering/`), 9 files:
  - Always included: `product`, `tech`, `structure`, `privacy-untrusted-input`, `lessons`.
  - fileMatch: `protocol-contract`, which embeds `messages.ts` through `#[[file:]]`; and `android-platform-truths`, with per-rule confidence [doc]/[device]/[verify].
  - auto: `latency-budget`.
  - manual: `lessons-proposed`.
- **Spec** `.kiro/specs/protocol-pairing/`: 7 EARS requirements, a design with 13 correctness properties (P1–P13), and 11 tasks.
- **Code.** `@crossboard/protocol` covers messages, framing, pairing URI, handshake, transport, chunking and `PhonePeer`. `@crossboard/hub` covers registry, tokens, slots, resolver and `Hub`/`HubPeer`. Neither package does IO.
- **Hooks:**
  - `guard-user-data` (PreToolUse, command): blocks agent access to real Crossboard data. Its self-test passes 6/6 (`node scripts/hooks/test-guard.mjs`).
  - `spec-task-gate` (PostTaskExec, command): runs `npm run verify`.
  - `propose-lesson` (PostTaskExec, agent).

**Why noble instead of libsodium:** see ADR-006b. In short, `react-native-libsodium` covers only part of the API and has open Expo SDK compatibility issues, while noble runs the same code everywhere.

**Measured**
- Tests: **54 passing**, across 9 files and 13 properties (P1–P13).
- Local run: 200 property runs, about 20 s. CI-level run (`FC_RUNS=2000`): 146 s, all passing.
- Node 24 crypto baseline (`scripts/bench-crypto.mjs`): handshake p50 **9.4 ms**; 2 MB screenshot plan + encrypt + decrypt + reassemble p50 **52 ms** (33 frames).

**What failed, and the fixes**
1. **Repo move.** `Move-Item MyApp\.git` failed with access denied because git objects are read-only. The `node_modules` move hit Windows' 260-character path limit. Fix: copy the git folder to the backup, then remove leftovers with `rd /s /q \\?\...`. `node_modules` is regenerable, so it was deleted.
2. **Test bug, not a code bug.** I wrote `'AB'` as the "canonical base64url for 1 byte". It isn't: its leftover bits are `0001`, which a lax decoder would silently accept as 0x00. The strict decoder was right and the test was wrong.
3. **Inflight-limit test.** The first version of the Req 5.6 test sent only 2 of an item's 3 frames, then sent the next item. The hub closed the connection on the counter gap, so the limit was never reached. The protocol behaved correctly; the test misused the API.
   - Fixes: documented on `sendItem` that all returned frames must be sent in order; added `PhonePeer.sealRaw()` for crafted messages (fake phones, rogue-device agents); added an explicit "skipped frame closes connection" test.
4. **Slow property test.** At 2000 runs, the HS2/HS3 bit-flip property timed out (> 60 s), because it ran a redundant second handshake on every run. Removed it, and the timeout now scales with `FC_RUNS`.

**Surprise**
A hook `matcher` containing `|` is treated as a regex against tool IDs only, so `read|shell|write|@mcp` would never have matched `execute_pwsh` or MCP tools (docs, "Pre Tool Use" section). I replaced it with an anchored list of real tool IDs.

**Kiro features involved:** Spec (requirements → design → tasks), steering (4 inclusion modes plus a `#[[file:]]` reference), hooks via `createHook`, property-based testing.
