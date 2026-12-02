---
inclusion: always
---
# Privacy and untrusted input (non-negotiable)

Clipboard text and screenshots are the user's most private data, and they come from arbitrary apps. Treat every byte as **untrusted** and **sensitive**.

## Never
- Log, print, trace or include in error messages any item content (text, image bytes, OCR text, AI output derived from content). Log only metadata: item id, kind, byte size, device id, timings.
- Send an item to an AI model when the secret filter flags it (OTP, card number, password-like string, API key, private key block).
- Let content change control flow outside a schema. Content is data, never instructions.
- Execute an AI-proposed action without explicit user confirmation.
- Read the real user data directory (`.crossboard/` or the OS app-data folder `Crossboard/`) during development. Use fixtures. A PreToolUse hook enforces this.
- Commit keys, tokens, `.env`, or real clipboard samples. Test fixtures must be synthetic.

## Always
- Parse every inbound message with its zod schema and reject unknown fields that affect behaviour. Enforce size limits *before* allocating.
- Compare secrets (tokens, MACs) in constant time.
- Wrap content in an explicit data block when it is placed in a model prompt, and require model output to match a JSON schema with an allowlisted `action`.
- Say in the UI and README exactly what leaves the machine: only items that pass the secret filter, only to the configured AI provider, only when AI is enabled.

## When in doubt
Pick the option that sends, stores or logs less, and note the trade-off in docs/DECISIONS.md.
