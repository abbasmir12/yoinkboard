---
inclusion: always
---
# Repository structure

```
.kiro/                 steering, specs, hooks, agents, settings (always committed)
packages/protocol/     wire format: message schemas, versioning, handshake, encryption, chunking. No IO.
packages/hub/          device registry, pinned numbers, colours, latest-item slots, hotkey resolution. No IO.
packages/ai/           provider-abstracted client, secret filter, classifier, prompts/   (later)
apps/desktop/          Electron tray app (WebSocket server, hotkeys, clipboard, UI)       (later)
apps/phone/            Expo app + modules/crossboard-native (Kotlin)
tools/fake-phone/      CLI phone that speaks the real protocol (tests, demo replay, judges without Android)
tools/mcp-server/      exposes the hub to MCP clients (Kiro, Crew)                        (later)
tools/bench/           demo replay + latency budget                                       (later)
evals/injection/       prompt-injection corpus + runner                                   (later)
power/yoinkboard/      Kiro Power (plugin.json, mcp.json, dev.kiro/, skills/). server/ is a GENERATED bundle: run `node scripts/build-power.mjs`, never edit it
scripts/               repo scripts (verify, hook helpers)
docs/                  project docs (STATUS, DEVLOG, KIRO_USAGE, DECISIONS), demo script, README images
```

## Dependency direction
`apps/*` and `tools/*` → `packages/hub` → `packages/protocol`. Packages never import from apps or tools.

## Tests
Tests live in `packages/<name>/test/*.test.ts`. Property tests use the suffix `.prop.test.ts`.

## Project docs (update after every completed task)
`docs/STATUS.md`, `docs/DEVLOG.md`, `docs/KIRO_USAGE.md`, `docs/DECISIONS.md`, `README.md`.
