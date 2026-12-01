# Implementation Plan: Agent bridge

- [x] 1. `privacyGate` in `packages/ai`; the assistant uses it
- [x] 2. Pure core `apps/desktop/src/core/agent-bridge.ts` + M1–M3
- [x] 3. Desktop `AgentBridge` (HTTP, bridge file, OCR, downscale, notice, wait) + Settings switch + "Copy MCP config"
- [x] 4. `tools/mcp-server`: bridge client, formatting, three tools + M4, M5
- [x] 5. `.kiro/settings/mcp.json`, PostToolUse hook for untrusted results
- [x] 6. Try it in Kiro with the real phone: screenshot an error, ask Kiro to fix it; record in DEVLOG
- [x] 7. Checkpoint: verify, docs, commit
