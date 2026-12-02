---
inclusion: auto
name: latency-budget
description: Crossboard latency budget and how to measure it. Use when working on performance, sync speed, screenshot transfer, AI suggestion timing, voice timing, the demo replay, or bench results.
---
# Latency budget

| Stage | Budget (p95, same Wi-Fi) | Measured from → to |
|---|---|---|
| Text sync | < 1000 ms | phone send start → hub `item.stored` |
| Screenshot sync (2 MB PNG) | < 1500 ms | file `IS_PENDING=0` → hub `item.stored` |
| Hotkey to paste | < 150 ms | hotkey event → paste keystroke sent |
| Suggestion chip | < 3000 ms | hub `item.stored` → chip rendered |
| First spoken word (stretch) | < 3500 ms | hub `item.stored` → TTS start |

## How we measure
- Every stage emits a timing event with a monotonic timestamp (`performance.now()` on one host). Cross-device stages use the hub's receive time plus the phone's send time, corrected by the offset measured in the handshake ping. Label these numbers as "cross-device".
- `npm run demo:replay` (tools/bench) replays the demo script with fake phones and writes `bench/latency.jsonl`. Real-device numbers are logged separately as `source: "device"`.
- Report p50 and p95, never a single run.
- Never put content in timing events, only ids, sizes and durations.

## When a budget is missed
Record it in docs/DEVLOG.md with the numbers. Do not silently raise the budget. Changing a budget is a decision for docs/DECISIONS.md.
