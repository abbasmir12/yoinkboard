# Crossboard: Architecture Decision Records

Status values: **Proposed** (waiting on the user), **Accepted**, **Superseded**.

---

## ADR-001: Monorepo with npm workspaces
**Status:** Accepted (2026-11-25)

**Decision**
One public repo, organised as `packages/` (protocol, hub, ai), `apps/` (desktop, phone) and `tools/` (fake-phone, mcp-server, bench).

**Why**
- The protocol package must be shared by both apps, the fake phones and the MCP server.
- One repo also keeps a single `/.kiro` at the root, as the rules require.

## ADR-002: Phone app = existing Expo SDK 58 project + Expo Modules API (Kotlin)
**Status:** Accepted (2026-11-25). Moved to `apps/phone`.

**Decision**
Keep the `MyApp` scaffold, move it to `apps/phone`, write native code as a local Expo module in Kotlin, and build with a dev client (`npx expo run:android`).

**Why**
- The Expo Modules API is the least-friction way to write Kotlin.
- Continuous Native Generation (CNG) keeps `android/` generated.

**Rejected:** bare React Native. It means more native boilerplate and gives up the existing scaffold.

**Risk**
Expo SDK 58 APIs postdate model knowledge. AGENTS.md already enforces fetching the versioned docs.

## ADR-003: Android clipboard capture: share sheet + Quick Settings tile
**Status:** Proposed

**Decision**
1. **Share-sheet target (primary).**
   - "Share → Crossboard" receives text and images directly, so no clipboard read is needed.
   - It works on every Android version and needs no special permission.
2. **Quick Settings tile (second).**
   - After copying, the user taps the tile.
   - The tile launches a transparent, no-UI activity, which gains input focus.
   - The activity reads the primary clip, sends it and finishes.
   - Apps with focus may read the clipboard on Android 10+.
3. **In-app "Send clipboard" button (fallback).**

**Rejected**
- Background `OnPrimaryClipChangedListener`: silently blocked on Android 10+.
- Accessibility-service hacks: a privacy red flag and Play policy risk.
- A custom keyboard (IME): too heavy.
- `adb` permission grants: not usable by real users.

**To verify on a real device**
- Whether the tile → transparent activity read works on Android 14/15 (`startActivityAndCollapse` needs a PendingIntent on 14+).
- The clipboard-access toast shown on Android 12+.

## ADR-004: Screenshot capture: foreground service + MediaStore ContentObserver
**Status:** Proposed

**Decision**
A foreground service observes `MediaStore.Images`, filters on a `RELATIVE_PATH` containing `Screenshots`, waits until `IS_PENDING = 0`, and de-duplicates repeated callbacks.

**Permissions**
- `READ_MEDIA_IMAGES` on Android 13+. Android 14 "selected photos only" access breaks this, so the app must ask the user for full access.
- Foreground service type: likely `connectedDevice` together with `CHANGE_WIFI_MULTICAST_STATE`, which mDNS needs anyway. **Verify** this against the current FGS type rules.

**Risk**
OEM battery killers (Xiaomi, Samsung). Onboarding includes an "ignore battery optimisation" step.

## ADR-005: Transport: laptop is the WebSocket server on the LAN; QR carries the address
**Status:** Accepted (2026-11-25)

**Decision**
- The QR code encodes the laptop's IP:port, so mDNS is not needed for first pairing.
- `bonjour-service` mDNS is used only to find the laptop again after its IP changes.

**Why**
Campus and office Wi-Fi often isolates clients or blocks multicast. A direct IP in the QR is the most reliable first contact.

**Fallback:** phone hotspot.

## ADR-006b: Crypto library: noble instead of libsodium (supersedes the library part of ADR-006)
**Status:** Accepted (2026-11-25)

**Decision**
Use `@noble/curves` (X25519), `@noble/ciphers` (XChaCha20-Poly1305) and `@noble/hashes` (SHA-256, HKDF), all v2.4.0. The handshake is a simplified Noise XK built from these primitives. Transport uses per-direction keys with strict counters instead of libsodium `secretstream`.

**Why**
- `react-native-libsodium` implements only a subset of the libsodium API, and has open issues with recent Expo/RN versions (16 KB page sizes, Folly mismatches on SDK 53/54).
- noble is pure JS and audited, so one code path runs in Node, Electron and Hermes. The fake phones and property tests therefore exercise the exact crypto the phone uses.
- Measured in Node 24: handshake p50 9.4 ms; 2 MB screenshot plan + encrypt + decrypt + reassemble p50 52 ms. Hermes will be slower and still needs measuring on the device.

**Trade-offs**
- The handshake composition is ours and **not audited**. Mitigations: it follows the Noise XK message pattern exactly, and the property tests cover key agreement, MITM, forged identity, bit flips and replay.
- Hermes needs `crypto.getRandomValues`, which the phone app installs from `expo-crypto`.

**Rejected**
- `tweetnacl`: no XChaCha, and unmaintained.
- Native libsodium through a custom Kotlin module: it would duplicate the crypto in two languages and can't be tested with fake phones.

## ADR-010: AI provider: any OpenAI-compatible endpoint, OpenRouter by default
**Status:** Accepted (2026-11-25)

**Decision**
- The client speaks the OpenAI Chat Completions API. Base URL, API key and model come from config/env (`.env.example`).
- Default base URL: `https://openrouter.ai/api/v1`.
- Default model: **`google/gemini-2.5-flash-lite`** ($0.10 / $0.40 per M tokens in/out, image input, structured outputs).
- Fallbacks, sent as an OpenRouter `models` list: `openai/gpt-6-luna` ($0.10 / $0.50) and `anthropic/claude-haiku-5.5` ($0.10 / $0.50).

**Why**
- The Flash-Lite family is built for low latency, which our 3 s chip budget needs, and it is good at OCR and screenshots.
- The newer candidates cost the same, but I have no latency or accuracy data on them yet.
- Before the demo, `tools/bench` will run a bake-off on our fixture set (classification accuracy, p50/p95 latency, cost per 100 items), and the default will be chosen from that data.

**Source:** OpenRouter `/api/v1/models?input_modalities=image`, fetched 2026-11-25. Prices change, so re-check before submission.

## ADR-011: Phone app is not an npm workspace (yet)
**Status:** Accepted (2026-11-25)

**Decision**
For now, `apps/phone` keeps its own `package.json` and `node_modules` and is excluded from the root workspaces. When the phone starts using `@crossboard/protocol`, decide between npm workspaces with Expo's monorepo support (SDK 52+) and a `file:` dependency, based on a spike.

**Why**
Hoisting React Native dependencies is a known source of Metro problems, and the phone app doesn't need the shared packages until Day 2.

---

## ADR-006: Encryption: libsodium, QR-delivered laptop key, per-connection session keys
**Status:** Accepted for the protocol design. The library choice is superseded by ADR-006b. Final design: `.kiro/specs/protocol-pairing/design.md`.

**Pairing**
1. The QR code contains the laptop's long-term X25519 public key and a one-time 128-bit token, valid for 2 minutes.
2. The phone sends `crypto_box_seal({token, phonePk, name})` to the laptop's key.
3. The laptop checks the token is unused and unexpired, then stores `phonePk` and assigns a pinned device number and a colour.

**Sessions**
- Each connection runs an ephemeral X25519 exchange authenticated by both static keys.
- Traffic then uses `crypto_secretstream_xchacha20poly1305`, which provides ordering, tamper detection and replay rejection.

**Why**
The QR is an out-of-band channel, which defeats man-in-the-middle at pairing. Ephemeral keys give forward secrecy.

**Libraries**
- Desktop: `libsodium-wrappers-sumo`.
- Phone: `react-native-libsodium`. **Verify** that it works with Expo SDK 58.
- Fallback: `tweetnacl`, which offers the same box primitives but no secretstream, so the framing would be adapted.

## ADR-007: Paste on hotkey
**Status:** Proposed

**Decision**
1. `globalShortcut` (Ctrl+Alt+V, Ctrl+Alt+1..9) writes the item to the clipboard.
2. A native library synthesises Ctrl/Cmd+V. Candidates: `@nut-tree-fork/nut-js` and `@jitsi/robotjs`, to be decided by a day-1 spike.
3. Fallback: show a toast saying "Ready, press Ctrl+V".

**Risks**
- Ctrl+Alt is AltGr on many European Windows layouts, so Ctrl+Alt+digit can collide with `{ [ ] }`. Hotkeys must be configurable.
- Ctrl+Alt+V is Paste Special in Microsoft Office.
- macOS needs the Accessibility permission to synthesise keystrokes.

## ADR-008: Privacy-first AI pipeline order
**Status:** Proposed

**Decision**
For each item, in this order:
1. Local OCR for images (`tesseract.js`).
2. Local secret filter: OTP patterns, Luhn-valid card numbers, password-like strings and API-key formats.
3. **If flagged:** nothing leaves the machine. Show a "sensitive" chip.
4. **Otherwise:** send to the provider-abstracted model, with the content wrapped as untrusted data.
5. The model must return JSON matching a schema, with actions limited to an allowlist.
6. Actions run only after user confirmation.

**Why**
This gives a clear story about what leaves the machine, and it structurally limits the damage a prompt injection can do.

## ADR-009: Voice stack (only if voice survives the scope cut)
**Status:** Proposed

**Decision**
- Speech-to-text: `transformers.js` Whisper (tiny/base.en) running in the renderer. This avoids native compilation of whisper.cpp.
- Voice activity detection: `@ricky0123/vad-web` (Silero).
- Text-to-speech: Chromium `speechSynthesis`, which uses OS voices.

**Verify**
- Electron renderer mic permissions.
- Model cold-start time.

## ADR-012: Paste keystroke via one long-lived PowerShell helper (not a native addon)
**Status:** Accepted (2026-11-28)

**Decision**
On Windows, the app starts `powershell -File crossboard-paste.ps1` once. The script `Add-Type`s a small C# class that waits for the hotkey modifiers to be released (max 600 ms), force-releases any still down, then sends Ctrl+V through `keybd_event`. The app sends one `paste <id>` line per request.

**Why**
- `@nut-tree-fork/nut-js` was last published 2025-03, and `@jitsi/robotjs` is a native N-API addon. Both need rebuilding against Electron's ABI on every platform.
- PowerShell ships with Windows, and the ~1 s startup is paid once at launch.
- `keybd_event` instead of `SendInput`: SendInput's `INPUT` struct must be 40 bytes on x64, and a wrong P/Invoke layout fails silently.

**Measured:** 114 ms warm, 354 ms on the first paste, excluding the human key-release wait.

**macOS/Linux:** not implemented yet. The app falls back to "Copied. Press Ctrl+V".

## ADR-013: Automatic capture on Android (tile, share sheet, screenshots, power mode)
**Status:** Accepted (2026-11-28). This supersedes the "rejected" list in ADR-003 for the opt-in power mode only.

**Decision.** A local Expo module (`apps/phone/modules/crossboard-native`, Kotlin) provides four capture paths. All of them hand items to JS through `Bridge`, which queues up to 10 items while JS isn't listening. JS owns the encrypted link.

| Path | Mechanism | Default |
|---|---|---|
| A. Screenshots | `SyncService` (foreground, type `connectedDevice`) plus a MediaStore `ContentObserver`: `RELATIVE_PATH` like `%screenshot%`, `IS_PENDING=0`, added after service start, de-duplicated by `_ID` | On, once photo access is granted |
| B. Quick Settings tile | `SendTileService` opens the invisible `ClipReaderActivity`, which reads the clip in `onWindowFocusChanged(true)` (PendingIntent on API 34+) | Available |
| C. Share sheet | `ShareActivity` handles `ACTION_SEND` for `text/plain` and `image/*`, labelled "Send to laptop" | Available |
| D. Power mode | A registered no-op clip listener makes ClipboardService log `Denying clipboard access to dev.crossboard.phone` on every copy. A logcat reader (needs `READ_LOGS`, granted via adb) matches that one line and starts `ClipReaderActivity` (needs "Display over other apps" to start from the background) | **Off**. Opt-in, with setup steps in the app |

**Why D despite the privacy cost.** The user asked for fully automatic text sync. Android 10+ offers no supported way to get it. KDE Connect ships the same technique, so there is precedent.

**Privacy constraints on D**
- The logcat filter is `ClipboardService:*` only, read from "now" (`-T 1`).
- The code compares each line to one fixed string, then discards it. Lines are never stored, forwarded or logged.
- D is off by default, the in-app text explains what it reads, and the persistent notification says "Auto-sending copied text" while it runs.
- Clips marked sensitive (`EXTRA_IS_SENSITIVE`) are sent with `sensitive: true`, so the hub never offers them to AI.

**Risks**
- OEM logcat formats differ, and the Infinix X670 is still untested. If no line matches, D does nothing and B and C still work.
- Android shows its "Crossboard pasted from your clipboard" toast on every read.
- `READ_LOGS` grants are lost on uninstall.

## ADR-015: Public name Yoinkboard; internal codename crossboard
**Status:** Accepted (2026-11-29)

**Decision**
Everything a user sees says **Yoinkboard**: app names, window and tray, notifications, spoken lines, README and docs. Identifiers keep **crossboard**:
- Android package dev.crossboard.phone
- the crossboard://pair URI
- the @crossboard/* workspace packages
- CROSSBOARD_* env vars
- the Noise protocol label Crossboard_XK_...
- the Electron userData folder Crossboard, pinned with pp.setPath

**Why**
- Renaming identifiers would force a reinstall, re-pairing and re-granting READ_LOGS on the phone.
- It would break the handshake fixed-vector test.
- It would move the data folder that the privacy-guard hook protects.
- Users never see any of these.

**Name check (2026-11-29)**
- No app or project named Yoinkboard was found.
- Related: the Yoink drag-and-drop shelf app for Mac/iOS (Eternal Storms Software) shares the root word. That is acceptable for the hackathon; revisit before any commercial launch.
- Rejected because already taken in the clipboard space: AirPaste, AirClip, ClipAir, YoinkIt.

## ADR-016: AI provider chosen in Settings (2026-12-01)
**Context:** the AI provider, key and model came only from `.env`, so changing them meant editing a file and restarting. Users also want local models (Ollama) so nothing leaves the computer.
**Decision:** Settings → AI provider offers OpenRouter (default), Ollama (local) and Custom (any OpenAI-compatible base URL). Base URL, model and optional decision model live in `settings.json`. The key is stored separately, encrypted with Electron `safeStorage` (DPAPI on Windows), and never sent to a renderer or logged. Changes apply immediately, with no restart.
- https is required except for this machine and private networks (local LLM servers).
- A saved key is reused only for the same host, so editing the URL can never send an OpenRouter key to another server (property P2).
- "Test" sends one tiny request with no user content. "Show available models" uses `GET /models`.
- `.env` still works when nothing is saved in Settings.
**Rejected:** storing the key in `settings.json` in plain text, or showing it back in the form.
