# Design: Link actions

## Components
| Piece | File | Pure? |
|---|---|---|
| Detection, cleaning, question text | `packages/ai/src/link.ts` (`detectLink`, `linkQuestion`) | yes |
| Decision `open` + link-kind metadata, local fallback | `packages/ai/src/decision.ts` | yes |
| `openClicked` event | `packages/ai/src/assistant-machine.ts` | yes |
| Web search flag | `packages/ai/src/client.ts` (`chatStream({ webSearch })`, OpenRouter only) | IO |
| Orchestration: link popup, `openLink`, summarise gate | `apps/desktop/src/assistant.ts` | IO |
| Popup link mode | `apps/desktop/renderer/assistant.{html,js,css}` | UI |

## Flow
```
text item → detectLink (local) ─┬─ null → normal assistant flow
                                └─ link → link popup (even with the assistant off)
   Open click ─────────────────────────────→ re-validate → shell.openExternal → "Opened" → close
   Speak → STT → decision(kind=link, transcript) ─ open → same as click
                                                 ├ analyze → gate (privateParams? provider? secret filter) → stream with web search
                                                 └ skip / later → close
```

## Correctness properties
| ID | Property |
|---|---|
| L1 | Every YouTube form maps to one canonical URL; the start time survives; channels and playlists are plain websites |
| L2 | Any accepted link is http(s) with no credentials; random strings and URLs never produce anything else |
| L3 | Tracking parameters are removed; credential-like parameters and paths set `privateParams` |
| L4 | IDN hosts are shown as punycode and flagged as look-alike |
| L5 | The decision request contains the link kind but never the URL; voice fallback maps "yes" to open for links only; `openClicked` never leads to analysis |
