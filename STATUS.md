# Crossboard: Status

_Last updated: 2026-11-28_

## Current phase
**Phase 2 done: the core product works end to end on real hardware.** Phone (Infinix X670, Android 13) → home Wi-Fi → Electron tray app → Ctrl+Alt+V pastes into Notepad. Next: AI suggestion chip + OCR.

## Time budget
- Deadline: Fri 2026-12-04, 2:00 PM PT.
- About 6 days left.

## Completed
- [x] Protocol + hub (13 properties), hub-node, hub CLI, fake phone + arena, `rogue-device` agent (27 scenarios)
- [x] Phone app: QR pairing, Send clipboard, Send screenshot/photo, Hermes crypto bench. Debug + release APKs build offline.
- [x] Desktop app (spec `desktop-hub`, tasks 1–7): tray, pairing window with countdown, phones list, hotkeys, picker popup, push mode, paste helper
- [x] **Verified on device:** pairing over Wi-Fi; text paste via Ctrl+Alt+V (machine time 114 ms warm, 354 ms cold)
- [x] **96 tests** passing (`npm run verify`)

- [x] **Automatic sending verified on device** (2026-11-29): screenshots auto-sync; copied text auto-syncs in power mode; Quick Settings tile and share target are built (still to test by hand)

## In progress
- Nothing. Clean checkpoint.

## Next
1. Spec `ai-chip`: local secret filter (with PBT), tesseract OCR for screenshots, classifier on OpenRouter (`google/gemini-2.5-flash-lite`), suggestion chip on the laptop, actions only on click.
2. `red-team` custom agent + injection eval hook (now there is something to attack).
3. MCP server + Kiro Power.
4. Polish: helper warm-up, phone share-sheet target and auto screenshot sync, 2-phone picker demo.
5. Deferred by the user: native crypto for faster images (2 MB is about 3.5 s on this phone).

## Known bugs
- First paste after launch takes 354 ms of machine time (cold helper). Fix: a warm-up request at start.
- An unpair from the phone is silently lost if the laptop is unreachable.
- macOS/Linux paste helper not implemented (falls back to "press Ctrl+V").

## Needs from the user
- Approve or reject proposed lessons P-001 to P-003 in `.kiro/steering/lessons-proposed.md`.
- Go-ahead to push to a public GitHub repo (for CI and the submission).

## Dev notes
- Run the desktop app with the dev hub (keeps the phone paired):
  `$env:CROSSBOARD_DATA_DIR='<repo>\.dev-hub'; npx electron .` in `apps/desktop` (after `npx tsc -b apps/desktop`).
- Android builds need `LongPathsEnabled=1` and CMake 3.31.6 in `android/local.properties` (P-002).
