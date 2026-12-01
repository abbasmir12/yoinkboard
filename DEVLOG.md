# Yoinkboard: Dev Log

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

---

## 2026-11-26: Network layer, fake phones, headless hub, rogue-device agents

**What changed**
- **`@crossboard/hub-node`**
  - `HubServer` wraps the IO-free `Hub` in a `ws` WebSocket server. It uses `maxPayload` = `maxFrameBytes`, turns off per-message deflate, runs a handshake timeout sweep, and maps WebSocket close codes 4000+ one-to-one to protocol error codes.
  - `HubStore` saves the identity key and registry with atomic writes. A corrupt registry is moved aside rather than silently reset.
  - `lanIPv4Addresses()` lists private addresses and ranks virtual adapters (WSL, Hyper-V, VirtualBox, Docker) last, so the QR code doesn't advertise an address the phone can't reach.
- **`tools/hub-cli` (`npm run hub`)**: a headless hub that prints the QR in the terminal and logs events as metadata-only JSON lines. Commands: `p` new QR, `l` list devices, `uN` unpair device N.
- **`tools/fake-phone` (`npm run fake-phone`)**: the CLI commands are `pair`, `send-text`, `send-file`, `ping`, `unpair`, `info`, `run <scenario.json>` and `arena <scenario.json>`. Scenarios are zod-validated JSON, so agents can attack the hub without writing code.
- **Arena**:
  - Each run starts a throwaway hub and a victim phone holding one private item, then runs the attacker scenario.
  - It checks 8 invariants: no crash; victim still paired, still number 1, slot intact, still connected and still served; at most one new pairing; numbers unique.
- **Custom agent `.kiro/agents/rogue-device.md`**:
  - Shell is allowed only for `node tools/fake-phone/dist/cli.js arena *`. Writes are denied outside `evals/rogue/**`. Web, git and npm are denied, and so is reading real user data or `.env`.
- **Regression**: `tools/fake-phone/test/rogue-regression.test.ts` replays every `evals/rogue/*.json` through the arena inside `verify`.
- **Hook `protocol-change-checklist`** (PostFileSave on wire-contract files): checks the version bump, PBT arbitrary, both-sides handling and a rogue scenario.
- **CI** (`.github/workflows/ci.yml`): Linux, Windows and macOS with `FC_RUNS=2000`, plus the loopback benchmark uploaded as an artifact.

**Kiro evidence**
- **`guard-user-data` fired.** At the start of this session I asked for `read_file .crossboard/registry.json`. The PreToolUse hook blocked it with "Blocked by Crossboard privacy guard…" and the tool did not run. This is the first firing proof.
- **Custom agent as subagent works in the IDE.** `rogue-device` was dispatched three times, the last two in parallel (goals: pairing, transfer, session). It wrote 26 scenarios and 3 findings reports, and touched no files outside `evals/rogue/` (checked with `git status`).
- **Results.** 0 confirmed vulnerabilities in pairing (7 scenarios), transfer (10) and session (9).
- **Coverage gaps the agents found.** Both were reported honestly in their findings, and both are now fixed:
  1. Pairing agent: the arena exposed no bare token, so `connect-as` in `pair` mode could only send zeros. **Fix:** added `{{PAIR_TOKEN}}` / `{{STALE_TOKEN}}`.
  2. Session agent: every arena step completed a valid handshake first, so malformed HS1/HS3 frames and low-order ephemeral keys were unreachable. **Fix:** added a `raw-connect` step (socket without handshake) and wrote `regression-preauth.json`. The all-zero point and a known low-order X25519 point (`e0eb7a7c…`) are both rejected with `invalid phone ephemeral key`; truncated HS1, HS3-first and transport-first frames are rejected with `malformed HS1`.

**Measured**
- Loopback sync over a real WebSocket, Node 24 (`npm run bench:net` → `bench/latency.jsonl`):
  - text: p50 **1.3 ms**, p95 3.6 ms (n=50);
  - 2 MB image: p50 **133 ms**, p95 169 ms (n=10).

  This is a floor, not a Wi-Fi number.
- **LAN smoke test.** The hub CLI advertised `192.168.0.103`. Over that address the fake phone paired in 120 ms, sent text in 14 ms, sent the 800 KB `icon.png` in 161 ms and pinged in 6 ms.
- **Tests: 92 passing** (11 files).
  - Local: 18 s.
  - `FC_RUNS=2000`: 130 s.

**What failed, and the fixes**
1. **Normal disconnects were logged as errors.** The hub logged every normal socket close as `code: "timeout"`, which would mislead debugging and the future latency/MCP tools. It now emits `closed` with `code: "disconnected"`.
2. **Bench numbers vanished in vitest.** Console output of passing tests is swallowed, so the latency numbers never appeared. I moved them to a dedicated `scripts/bench-net.mjs` with p50/p95, as the latency steering requires.
3. **`FakePhone.connect` leaked listeners.** It cleaned up its one-shot listener by function name, which never matched. It now removes itself directly.

**Kiro features involved:** custom agent (tools + permissions + resources), subagents (sequential and parallel), PreToolUse hook firing, PostFileSave agent hook, CI as the place where human edits get the same gate.

---

## 2026-11-28: First real-device run (Infinix X670, Android 13)

**What worked**
- Paired the real phone by QR scan and synced a 1.98 MB JPEG and a 220-byte text to the hub, both stored byte-identical and both shown as metadata-only hub events. Reconnecting kept device number 1 (pinned-number promise).
- Transport for this test: USB, with `adb reverse tcp:47800`. The café Wi-Fi isolates clients, and the phone could not even ping the laptop (`Network is unreachable`).

**Measured on device** (Hermes, **debug** build, Metro-served JS)
| Metric | Value | Budget |
|---|---|---|
| Text send → ack | 56 ms | < 1000 ms |
| 1.9 MB image send → ack | 6441 ms | < 1500 ms (MISSED) |
| Handshake p50 | 255 ms | n/a (Node: 9 ms) |
| 2 MB plan + encrypt p50 | 6127 ms | < 300 ms (MISSED) |
| SHA-256 of 2 MB | 3410 ms | |
| XChaCha20-Poly1305 of 2 MB | 2762 ms | |

The image time is almost entirely crypto in JS: SHA-256 plus AEAD account for about 6.2 s of the 6.4 s. Debug Hermes runs without bytecode optimisation, so the next step is to measure a **release** build before deciding on a fix. Candidate fixes, if release is still slow: hash and encrypt in Kotlin through a small native module (the wire format stays the same), or pipeline the chunks so the send overlaps encryption.

**What failed, and the fixes**
1. **Windows path limit broke the native build twice.** CMake object paths reached 334 characters. A `subst X:` drive only moved the failure, then broke codegen with "different roots". Fix: `LongPathsEnabled=1` (the user ran it as admin) plus CMake 3.31.6 / ninja 1.12 via `cmake.dir`, building from the real path. Recorded as P-002.
2. **"Allow camera" did nothing.** `expo-image-picker` `cameraPermission: false` writes `tools:node="remove"` for CAMERA, which strips it app-wide. Recorded as P-001.
3. **Release build can't run offline.** `androidx.browser:1.6.0` is only on the release classpath, so it wasn't cached by the debug build. It's being fetched while still online.
4. **Dev-loop friction.** Pairing tokens expire in 2 minutes while the first JS bundle takes about 60 s to load. Restarting the hub left an orphaned process holding the port. Fix for next time: open the scanner **before** issuing the QR, and kill stray hub processes before restarting.

**Kiro features involved:** `android-platform-truths` steering (screenshot path rule promoted to [device]); the lessons pipeline (P-001, P-002 proposed for approval); the latency budget made the image miss visible instead of letting it pass as "works".

**Release build numbers** (Hermes release, `app-release.apk` 39.3 MB, same phone)
| Metric | Debug | Release | Budget |
|---|---|---|---|
| Handshake p50 | 255 ms | 268 ms | n/a |
| 2 MB plan + encrypt p50 | 6127 ms | **3410 ms** | < 300 ms |
| SHA-256 of 2 MB | 3410 ms | 1762 ms | |
| XChaCha20-Poly1305 of 2 MB | 2762 ms | 1784 ms | |

The release build is only about 1.8x faster, and pure-JS crypto in Hermes is still about 11x over budget. **Decision needed (ADR-013 proposed):** run SHA-256 (`MessageDigest`) and ChaCha20-Poly1305 (Conscrypt, API 28+) in Kotlin, keeping HChaCha20 in JS. XChaCha20-Poly1305 is exactly HChaCha20(key, nonce[0..16]) followed by IETF ChaCha20-Poly1305 with nonce `0000 || nonce[16..24]`, so the wire format and the hub side don't change. A property test on Node can prove that composition equals noble's `xchacha20poly1305` byte for byte.

---

## 2026-11-28 (home): Desktop tray app, Wi-Fi pairing, Ctrl+Alt+V paste on the real phone

**What changed** (spec `.kiro/specs/desktop-hub/`, tasks 1–7 done)
- `apps/desktop` is an Electron 45 tray app. It runs `HubServer` on ports 47800–47809, uses a single-instance lock, and hides to the tray on close.
- Windows: main window (Phones / Pair a phone / Settings) and a picker popup at the cursor. Renderers use `contextIsolation`, `sandbox`, `nodeIntegration: false` and a CSP with no remote sources.
- Pure core (`src/core/`): `decidePaste`, `buildViewState`, settings. Properties D1–D4 pass. D3 checks that a sentinel secret placed in slot bytes never appears in any paste action or renderer payload.
- Paste helper (ADR-012): one long-lived PowerShell process. It waits up to 600 ms for the user to release Ctrl/Alt from the hotkey, then sends Ctrl+V with `keybd_event`.
- Hotkeys: Ctrl+Alt+V plus Ctrl+Alt+1..9; failed registrations are shown in the window. Push mode is persisted.

**Measured on this laptop** (Windows, real phone over home Wi-Fi, text items)
| Paste | Hotkey → clipboard written | Waiting for user to release keys | Hotkey → Ctrl+V sent (machine time) | Total |
|---|---|---|---|---|
| 1st | 2.2 ms | 570 ms | 354 ms | 924 ms |
| 2nd | 0.7 ms | 190 ms | 114 ms | 304 ms |

The machine part met the 150 ms budget on the second paste, but not on the first (cold PowerShell JIT). Fix later: warm up the helper with a no-op request at start. The release wait is human time and is excluded from the budget by design.

**Surprises**
1. **Electron 45 clipboard is async and W3C-shaped.** `clipboard.writeImage` no longer exists; `write([new ClipboardItem({'image/png': Blob})])` replaces it. Caught by `tsc`, not at runtime, because we typecheck against the installed `electron.d.ts` (tech steering: "don't trust remembered APIs").
2. **Phone unpair over a dead link is lost.** The phone's "Unpair" ran while it still pointed at 127.0.0.1 (USB forwarding removed), so the hub never heard it. Re-pairing by QR therefore reported `isNew: false` and **kept number 1**. That's the pinned-number promise working, but the phone UI should warn when an unpair can't reach the laptop.
3. **The fast-check arrow-return pitfall bit a second time.** Recorded as P-003.

---

## 2026-11-29: Automatic sending works on the real phone (screenshots + copied text)

**Verified on the Infinix X670 over home Wi-Fi**
- Screenshot (power + volume down, three-finger swipe) → laptop: 302 KB and 329 KB JPEGs stored with `source: screenshot`. Ctrl+Alt+V pasted them: 97–119 ms to write the image to the clipboard, 290–298 ms total.
- Power mode: text copied in another app → laptop with no tap, `source: auto`, 84 B and 845 B.

**Three bugs before it worked, all found with metadata-only logging (`adb logcat -s Crossboard`)**
1. **Image path format.** Native passed a bare path; `expo-file-system` `File` needs a `file://` URI. The read failed and the item was dropped silently. Fix: prefix the path, and failures now show in the phone's Recent list.
2. **Observer never fired.** It was registered on `EXTERNAL_CONTENT_URI` (confirmed in `dumpsys content`) but got zero callbacks. Fix: also register on `getContentUri(VOLUME_EXTERNAL_PRIMARY)` and add a 3 s poll. Afterwards: 6 callbacks per screenshot.
3. **Seen-before-validate.** The first callbacks arrived while `SIZE = 0`. The `_ID` was already in the seen-set, so it was skipped forever. Fix: mark as seen only after validation (P-004).

**Also:** the desktop app had to be restarted to accept the new `auto` source. Before the restart it answered `item.rejected bad_message`, which is the strict schema doing its job.

**Kiro features involved:** `android-platform-truths` steering. Three rules were promoted to [device] with evidence, and the screenshot-path rule from 2026-11-27 was right. The lessons pipeline produced P-004.

---

## 2026-11-29: Voice-first AI assistant (spec `voice-assistant`)

**What changed**
- When an item arrives, a popup at the screen corner asks out loud: "A new screenshot arrived. Do you want me to analyse it?" The user answers by voice.
- The pipeline order is fixed by `ai-pipeline.md` steering (fileMatch on `packages/ai/**` and the assistant files): transcript, then a cheap **decision model** that sees only metadata (kind, size, source) plus the user's words, then the **local secret filter** (and local OCR for images), then the analysis model. The item never reaches a model before the filter passes it.
- Local speech: Whisper base.en (q8) in a worker, energy VAD, `speechSynthesis` for the spoken question. No audio leaves the laptop.
- `packages/ai`: OpenAI-compatible client (OpenRouter default, `google/gemini-2.5-flash-lite`), secret filter, prompts with content wrapped in a data block, allowlisted `action` schema. Properties S1–S4 (filter), V1–V2 (decision schema), A1–A2 (analysis output).
- Streaming answer in a chat window.

**Surprises**
1. Electron's CSP blocked inline `style` attributes, so phone colours vanished. Fixed with CSSOM (b33527a).

## 2026-11-30: Incoming tray, design pass on both apps, encoding guard

- **Item arrives mid-chat:** a tray slides in with "Add to chat" and "Ask separately". Each conversation keeps its own item copies, because hub slots hold only the latest item per phone.
- **Design:** neutral dark tokens, accent `#ff6b2c`, one SVG line-icon set shared by desktop and phone, no emoji, gradients or glows. The phone bundles Inter, because the Infinix system font is decorative. UI snapshot mode (`CROSSBOARD_UI_SNAPSHOT`) renders every window state to PNG for review.
- **Encoding bug:** files edited through PowerShell were written as cp1252, so arrows and dashes turned into `?`. `scripts/check-encoding.mjs` now runs first in `verify`. Proposed lesson P-005: never edit files with PowerShell string replace. Six arrows in the tables above were restored.

## 2026-11-30: Rename to Yoinkboard

- Display name only (ADR-015). Package ids, URL scheme, env vars, the protocol label and the user-data folder keep "crossboard", so existing pairings survive.
- Icon: the user's AI-generated source, redrawn as vector by `assets/brand/brand.mjs` (adaptive, monochrome, tray, ico).
- The phone launcher label is set by a config plugin (`plugins/with-display-name.js`, `withStringsXml`), so the Gradle project name does not change.
- **What failed:** `expo prebuild` hit EBUSY on `apps/phone/android`. Sysinternals `handle64` showed that the lock was the agent's own PowerShell, whose current directory was inside that folder. Fix: move the shell out before prebuild.
- Phone app: a note under "Copied text" now explains the Android 13 "Allow access to all device logs?" dialog that appears after each restart.

## 2026-12-01: Kiro reads phone items over MCP (spec `agent-bridge`)

**What changed**
- `tools/mcp-server` (stdio) with `list_phones`, `get_latest_item`, `wait_for_item`. It talks to an opt-in loopback bridge in the desktop app: random port, 32-byte bearer token in `agent-bridge.json` (user-data folder), exact `Host` check, any `Origin` rejected, bodies capped at 1 KB.
- Content leaves the app only after `privacyGate` (now shared by the assistant and the bridge). Screenshots are OCR'd locally first. An image whose OCR fails is refused, which is stricter than the assistant because the agent has tools.
- Results reach the agent wrapped in `<item_content>` after an untrusted-data notice. The PostToolUse hook `yoinkboard-untrusted-result` repeats the rule at the moment the result arrives.
- `.kiro/settings/mcp.json` auto-approves only `list_phones`. Every read shows a notice on the laptop ("Kiro read a screenshot from phone 1").
- Properties M1–M5 (114 tests).

**Verified with the real phone, from this Kiro session**
| Step | Result |
|---|---|
| `list_phones` | Phone 1 online, metadata only, no approval prompt (auto-approved) |
| Screenshot (573 KB JPEG) → `get_latest_item` | OCR 1529 ms, whole call 1570 ms; OCR text + downscaled image returned; the hook fired |
| SSH public key copied as text | Returned. Correct: public keys are meant to be shared |
| Synthetic `sk-or-…` key copied as text | Refused: "looks like it contains an API key, so Yoinkboard kept it on the laptop", no content |
| Desktop app restarted | Bridge came back on a new port and token; the MCP server re-reads the file, so Kiro needed no restart |

**Surprises**
1. Kiro's hook event names the tool `mcp_yoinkboard_get_latest_item`. The docs show the `mcp_<server>_<tool>` form without the exact rules, so the hook matcher was a guess until it fired.
2. A Kiro permission rule blocks the agent from writing `.kiro/settings/`. The user created `mcp.json` by hand. That is a sensible guard: an agent shouldn't be able to add MCP servers to its own config.
3. The refusal said "a API key". Articles now come from a fixed table per category (a vowel rule would give "an one-time code").
4. OCR reads article text cleanly but turns the phone's status bar into junk. That's acceptable, because the agent also gets the image.

## 2026-12-01: AI provider settings and link actions

**AI provider in Settings (ADR-016).** OpenRouter (default), Ollama (local) or any OpenAI-compatible endpoint: base URL, key, model and decision model, with Test and a model list. Changes apply without a restart. The key is encrypted with `safeStorage`, never sent to the renderer, and reused only for the same host (P2). Properties P1–P5.

**Link actions (spec `link-actions`).** A copied YouTube or website link is detected locally and gets its own popup: Open (default browser), Summarise (OpenRouter `openrouter:web_search` server tool), mic, Not now. The decision model learns only "YouTube link" or "website link", never the URL. Properties L1–L5.

**Verified with the real phone** (copied in the phone's apps, sent by power mode, answered by voice)
| Item | Popup | Decision model | Result |
|---|---|---|---|
| YouTube link | 10 ms | `open`, 3157 ms | Opened in the browser |
| Website link | 4.7 ms | `open`, 1084 ms | Opened in the browser |

Web search answer for a public page: first token 3.9 s, total 4.3 s (gemini-2.5-flash-lite).

**What failed**
- The first link popup squeezed four buttons into one row ("Open in browser" and "Not now" wrapped). Fixed with shorter labels and an icon-only mic when Summarise is shown, found through UI snapshot mode.
- Marking spec tasks with a `node -e` one-liner inside a double-quoted PowerShell string: PowerShell expanded `$1` in the replacement, so the text was silently dropped. Reverted with git and redone from a script file (same family as L-005).
