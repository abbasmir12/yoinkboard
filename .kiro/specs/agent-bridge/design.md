# Design: Agent bridge

## Components
```
Kiro ──stdio MCP──▶ tools/mcp-server ──HTTP 127.0.0.1 + Bearer──▶ desktop app: AgentBridge
                     (format + wrap)                                (select → gate → OCR → downscale)
```
| Piece | File | Pure? |
|---|---|---|
| Privacy gate | `packages/ai/src/gate.ts` (`privacyGate`) | yes. Shared with the assistant |
| Request check, item selection, result shape | `apps/desktop/src/core/agent-bridge.ts` | yes |
| HTTP server, bridge file, OCR, notice | `apps/desktop/src/agent-bridge.ts` | IO |
| MCP tools and result formatting | `tools/mcp-server/src/{tools,format,bridge-client}.ts` | format is pure |
| Hook | `.kiro/hooks/yoinkboard-untrusted-result.json` (PostToolUse, agent prompt) | n/a |
| Workspace config | `.kiro/settings/mcp.json` | n/a |

The MCP server has no access to the hub, the keys or the slots. It only knows the bridge file. The privacy-guard hook already blocks the agent from reading the user-data folder, so the agent cannot take the token and bypass Kiro's approval prompt with `curl`.

## HTTP API (v1)
| Route | Body | Response |
|---|---|---|
| `GET /v1/phones` | none | `{ hubName, phones: PhoneMeta[] }` |
| `POST /v1/item` | `{ phone?: 1..9, includeImage?: boolean, waitMs?: 0..60000 }` | `AgentItemResult` |

Header `X-Yoinkboard-Client` (sanitised, at most 40 characters) names the client for the notice.

```ts
type AgentItemResult =
  | { ok: true; phone: { number; name }; item: { kind; source; size; ageSec }; text?: string; ocrText?: string; image?: { mime: 'image/jpeg'; base64: string } }
  | { ok: false; reason: 'no_item' | 'no_phone' | 'blocked' | 'unchecked' | 'timeout'; message: string; categories?: string[] };
```

## Selection
- With `phone = n`: the slot of the paired device with number n, if any.
- Without `phone`: the newest slot among **paired** devices (ties go to the lower number). Unlike the paste hotkey there is no picker: the agent is told which phone the item came from.
- With `waitMs`: the bridge remembers the call time and resolves on the first `item.stored` with `receivedAt` after it (matching `phone` if given), or returns `timeout`.

## Gate
`privacyGate({ sensitive, text })` gives `{ ok, categories, what }`. For images, the text is the OCR text. An OCR failure means `unchecked` and a refusal (stricter than the assistant, because the agent has tools).

## Correctness properties
| ID | Property |
|---|---|
| M1 | For any item containing a planted secret (card, API key, private key, JWT, OTP), or marked sensitive by the phone, the result is `ok: false` and its JSON contains no byte of the content |
| M2 | Selection never returns a slot of an unpaired device; with a number it returns exactly that device's slot; without one it returns the newest |
| M3 | `checkRequest` accepts only the exact Host, the exact token and no Origin; any other random header set is rejected |
| M4 | Formatted MCP text always holds the content inside one `<item_content>` block, whatever the content contains (closing tags are neutralised), and starts with the untrusted-data notice |
| M5 | MCP server end to end (in-memory transport, fake bridge): tools are listed, `list_phones` returns metadata, a blocked item returns no content, and a missing bridge returns the "turn it on" message |
