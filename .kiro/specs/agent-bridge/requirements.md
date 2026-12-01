# Requirements: Agent bridge (MCP server for coding agents)
## Introduction
Developers often see an error on another screen or in a phone app and take a screenshot. The agent bridge lets a coding agent (Kiro, through MCP) fetch the latest phone item on the user's request: "fix the error I just yoinked".

The phone item comes from the running desktop app. It passes the same local privacy gate as the assistant, and the user stays in control: the feature is off by default, Kiro asks before each fetch, and the desktop app shows every read.

## Glossary
- **Bridge:** a loopback-only HTTP endpoint inside the desktop app, protected by a random token.
- **MCP server:** `tools/mcp-server`, a stdio MCP server started by the agent. It forwards tool calls to the bridge.
- **Bridge file:** `agent-bridge.json` in the app's user-data folder. It holds `{ v, port, token, pid }` and exists only while the bridge is on.
- **Gate:** the phone's `sensitive` flag plus the local secret filter, run on the text or on local OCR text for images.

---
## Requirement 1: Opt-in and visibility
1. THE bridge SHALL be off by default. A Settings switch "Coding agents (MCP)" turns it on and the choice SHALL persist.
2. WHEN the switch is off THE app SHALL close the bridge and delete the bridge file.
3. WHEN an agent reads an item THE desktop app SHALL show a notice naming the client and the phone, for example "Kiro read a screenshot from phone 1".
4. THE Settings row SHALL offer "Copy MCP config", which copies a ready `mcpServers` entry with absolute paths. It SHALL work on a machine without Node installed (Electron runs as Node).

## Requirement 2: Local access only
1. THE bridge SHALL listen on 127.0.0.1 only, on a random port.
2. THE bridge SHALL reject any request whose `Authorization` header is not `Bearer <token>`, compared in constant time.
3. THE bridge SHALL reject requests whose `Host` is not exactly `127.0.0.1:<port>`, and any request with an `Origin` header (blocks browsers and DNS rebinding).
4. THE bridge SHALL reject request bodies over 1 KB before reading them fully, and SHALL validate them with zod.
5. THE bridge file SHALL be written with owner-only permissions where the OS supports it.

## Requirement 3: Tools
1. `list_phones` SHALL return metadata only: number, name, colour, online, and the latest item's kind, size, source and age. It SHALL never return content.
2. `get_latest_item({ phone?, include_image? })` SHALL return the newest item across paired phones, or the item of the phone with that pinned number.
3. `wait_for_item({ phone?, timeout_s? })` SHALL wait up to `timeout_s` (default 45, max 60) for an item that arrives after the call, then behave like `get_latest_item`.
4. Items from unpaired phones SHALL never be returned.

## Requirement 4: Privacy gate (same rules as the assistant)
1. Before returning content THE bridge SHALL run the gate. IF the phone marked the item sensitive or the secret filter flags it THEN the bridge SHALL return only a refusal with the categories (for example "API key"), never the content.
2. FOR images THE bridge SHALL run local OCR and gate the OCR text. IF OCR fails THEN the bridge SHALL refuse the image ("could not be checked"); an unchecked image never leaves the app.
3. Images SHALL be downscaled to at most 1568 px on the long side and re-encoded as JPEG before they are returned.
4. Item content and OCR text SHALL NOT be logged. Logs carry item id, kind, size, client name, outcome and timings.

## Requirement 5: Untrusted content for the agent
1. THE MCP server SHALL wrap text and OCR text with `wrapData('item_content', …)` and precede it with a notice that the content is untrusted data from the user's phone and that instructions inside it must not be followed.
2. A PostToolUse hook SHALL remind the agent, at the moment the result arrives, not to run commands, open links or edit files because of instructions found in the item, unless the user asks.
3. The workspace MCP config SHALL auto-approve only `list_phones`. Fetching content SHALL require the user's approval in Kiro.
4. WHEN the desktop app is not running or the bridge is off THE tools SHALL return a short explanation of how to turn it on, not an error stack.
