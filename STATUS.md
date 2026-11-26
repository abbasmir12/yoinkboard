# Crossboard: Status

_Last updated: 2026-11-26_

## Current phase
**Phase 1 done. Phase 2 starts next:** desktop app (Electron) and the real phone.

## Time budget
- Deadline: Fri 2026-12-04, 2:00 PM PT.
- About 8 days left.

## Completed
- [x] Planning, research, tracking docs, monorepo, MIT license
- [x] Steering: 9 files, all 4 inclusion modes
- [x] Spec `protocol-pairing`: 11/11 tasks
- [x] `@crossboard/protocol`, `@crossboard/hub`: 13 properties
- [x] `@crossboard/hub-node`: WebSocket `HubServer`, `HubStore`, LAN address picking
- [x] `tools/hub-cli` (`npm run hub`): headless hub with a terminal QR
- [x] `tools/fake-phone` (`npm run fake-phone`): CLI, JSON scenarios, `arena`
- [x] Custom agent `rogue-device`: 3 subagent runs (2 parallel), 26 scenarios, 0 vulnerabilities, 2 harness gaps fixed
- [x] Hooks: `guard-user-data` (**fired**), `spec-task-gate`, `propose-lesson`, `protocol-change-checklist`
- [x] CI workflow (3 OSes, FC_RUNS=2000, latency artifact). It runs once the repo is pushed to GitHub.
- [x] **92 tests passing**: local 18 s, CI level 130 s

## In progress
- Nothing. Clean checkpoint.

## Next
1. Spec `desktop-hub`: Electron tray app, QR pairing window, device list with colours and numbers, pull-mode hotkeys, clipboard write and paste keystroke, push-mode toggle. It reuses `HubServer`.
2. Phone spike (needs the device): Expo dev build, QR scan, `PhonePeer` running in Hermes, share-sheet target. Measure Hermes crypto time.
3. Demo replay (`tools/bench`) wired into `spec-task-gate`.

## Known bugs
- None open.

## Blockers / needs from the user
- **Android phone(s):** model and Android version (2 phones for the multi-phone demo) and `adb` (platform-tools). This is now the critical path.
- An OpenRouter API key in `.env` by Day 5.
- Push the repo to a public GitHub repo so CI runs. I won't create remotes or push without your go-ahead.
- Optional: `git config core.hooksPath .githooks`.

## Decisions pending
- Demo keyboard layout (AltGr risk for Ctrl+Alt+digit).
- Kiro IDE version ≥ 1.4.236 (needed for the `updatedInput` redaction hook).
