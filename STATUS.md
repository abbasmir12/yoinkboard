# Yoinkboard: Status

_Last updated: 2026-11-30_

## Current phase
**Phase 3 done: the full product works on real hardware.** Copy or screenshot on the phone (Infinix X670, Android 13), and it reaches the laptop automatically. Ctrl+Alt+V pastes it, and a voice-first assistant offers to analyse it. Next: submission packaging (public repo, releases, README for judges, demo video).

## Time budget
- Deadline: Fri 2026-12-04, 2:00 PM PT.
- About 4 days left.

## Completed
- [x] Protocol + hub (13 properties), hub-node, hub CLI, fake phone + arena, `rogue-device` agent (27 scenarios)
- [x] Phone app: QR pairing, send clipboard / screenshot, Hermes crypto bench; offline release builds
- [x] Desktop tray app (spec `desktop-hub`): pairing window, phones list, Ctrl+Alt+V / Ctrl+Alt+1..9, picker, push mode, paste helper
- [x] Automatic sending verified on device: screenshots (MediaStore observer + poll), copied text (opt-in power mode), Quick Settings tile, share target
- [x] Voice assistant (spec `voice-assistant`): arrival popup, local Whisper STT, metadata-only decision model, local secret filter + OCR gate, streamed chat, incoming tray for items that arrive mid-chat
- [x] Design pass on both apps: shared tokens and SVG icon set, Inter font on the phone, onboarding, viewfinder
- [x] Rename to **Yoinkboard** (display only, ADR-015) with new vector icons; phone launcher label via config plugin
- [x] **105 tests** passing (`node scripts/verify.mjs`, includes the UTF-8 encoding check)

- [x] Phone release build with the Yoinkboard label and Android 13 log-dialog note, installed on device
- [x] MCP server + agent bridge (spec `agent-bridge`), verified from Kiro with the real phone; Kiro Power in `power/yoinkboard/`

## In progress
- Kiro Power: import test from the local folder (user, Powers panel).

## Next
1. Public GitHub repo `yoinkboard` (user creates it; then add homepage/repository to `power/yoinkboard/plugin.json`), CI green.
2. GitHub Release: phone APK + Windows installer (electron-builder).
3. README for judges (run without Android via `fake-phone`), demo video script (< 3 min), KIRO_USAGE write-up.
4. Optional: MCP server + Kiro Power, `red-team` agent + injection eval, paste-helper warm-up, offline-unpair warning, mDNS rediscovery, native crypto for faster images.

## Known bugs
- First paste after launch takes 354 ms of machine time (cold helper). Fix: a warm-up request at start.
- An unpair from the phone is silently lost if the laptop is unreachable.
- macOS/Linux paste helper not implemented (falls back to "press Ctrl+V").
- 2 MB images take about 3.5 s to encrypt on this phone (pure-JS crypto in Hermes). Deferred by the user.
- Android 13 asks to allow log access after every app restart in power mode (OS behaviour; the app now explains it).

## Needs from the user
- Approve or reject proposed lessons P-001 to P-005 in `.kiro/steering/lessons-proposed.md`.
- Go-ahead and repo name to push to a public GitHub repo.

## Dev notes
- Run the desktop app with the dev hub (keeps the phone paired):
  `$env:CROSSBOARD_DATA_DIR='<repo>\.dev-hub'; npx electron .` in `apps/desktop` (after `npx tsc -b apps/desktop`).
- Android builds need `LongPathsEnabled=1` and CMake 3.31.6 in `android/local.properties` (P-002). Rewrite `local.properties` after every prebuild.
- Before `expo prebuild`, make sure no shell has its current directory inside `apps/phone/android` (EBUSY).
