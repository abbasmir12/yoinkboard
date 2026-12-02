# Yoinkboard: How We Used Kiro

Running record for the final write-up. Every entry needs: **what we did**, **why this project needed it**, **before/after evidence**, **what didn't work**.

Rule: no feature is listed unless it exists because Yoinkboard needs it.

---

## Feature plan and status

| # | Feature | Kiro surface | Status |
|---|---|---|---|
| 1 | Steering: 10 files, all four inclusion modes, including Android platform truths tagged [doc] / [device] / [verify] | IDE | **Done**. Rules promoted to [device] with evidence during device runs |
| 2 | Five specs with property-based tests: `protocol-pairing`, `desktop-hub`, `voice-assistant`, `agent-bridge`, `link-actions` | IDE | **Done**: all tasks checked, 124 tests |
| 3 | Fake-phone fleet + `rogue-device` custom agent as parallel subagents | IDE | **Done**: 27 scenarios, 0 vulnerabilities, 2 harness gaps found and fixed, all in regression |
| 4 | Hooks: privacy guard, spec-task gate, protocol-change checklist, lesson proposer, untrusted-result reminder | IDE | **Done**. Privacy guard **fired and blocked** a real read (2026-11-26) |
| 5 | Lessons pipeline: hook proposes a rule after a real failure, the user approves it into always-on steering | IDE | **Done**: 5 lessons approved (L-001 to L-005) |
| 6 | Yoinkboard MCP server + Kiro Power, with approval, privacy-guard and untrusted-result hooks around it | IDE | **Done**: verified with the real phone from Kiro (2026-12-01) |
| 7 | `ai-pipeline` fileMatch steering: fixed order transcript → decision model (metadata only) → secret filter → analysis; when a link may be opened | IDE | **Done**. S/V/A/L properties enforce it |
| – | Not done (dropped for time): steering on/off and spec-vs-vibe experiments, `red-team` prompt-injection agent, latency replay in the gate hook | | Listed so the record stays honest |

