# Crossboard: Status

_Last updated: 2026-11-25 (evening)_

## Current phase
**Phase 1: Protocol and pairing.** The core is done and tested. Next: desktop hub (Electron) and fake-phone CLI, then a real phone.

## Time budget
- Deadline: Fri 2026-12-04, 2:00 PM PT.
- About 9 days left. The scope is the full plan (the user confirmed 9 days is enough). Voice stays in scope, scheduled after the core.

## Completed
- [x] Planning, research, tracking docs
- [x] Repo reorganised into a monorepo (backup of the old files in `%TEMP%\crossboard-backup-20261125`)
- [x] Steering: 9 files using all 4 inclusion modes
- [x] Spec `protocol-pairing`: all 11 tasks done
- [x] `@crossboard/protocol` + `@crossboard/hub`: 54 tests, 13 properties, passing at 2000 runs
- [x] Hooks: `guard-user-data` (self-tested), `spec-task-gate`, `propose-lesson`
- [x] AI provider decision: OpenAI-compatible client, OpenRouter, `google/gemini-2.5-flash-lite` (ADR-010)

## In progress
- Nothing. This is a clean checkpoint and a good place to commit.

## Next
1. **New Kiro session**, so the hooks load. Confirm that each hook fires and record the proof in KIRO_USAGE.md (see the "Hook verification" checklist there).
2. `tools/fake-phone` CLI (pair from a URI, send text and files, scripted scenarios).
3. Spec `desktop-hub`: Electron tray, WebSocket server, QR window, registry persistence, pull-mode hotkey + paste spike.
4. Custom agent `rogue-device` (needs the fake-phone CLI).
5. Phone: Expo dev build on a real device; spike the share-sheet target + QR scan + `PhonePeer` in Hermes.

## Known bugs
- None open.

## Blockers / needs from the user
- **Real Android phone(s):** model and Android version. Two phones are needed for the multi-phone demo.
- Android platform-tools (`adb`) are not installed.
- An OpenRouter API key in `.env`, needed by Day 5.
- To enable the human-commit gate, run once: `git config core.hooksPath .githooks`. I don't change git config myself.

## Decisions pending
- Hotkey layout risk (AltGr): which keyboard layout does the demo laptop use?
- Kiro IDE version ≥ 1.4.236? Needed for the `updatedInput` redaction hook (Day 6).
