# Yoinkboard

A clipboard that moves between **Android phones** and your **laptop** in about a second, end-to-end encrypted over your local network, and understands what you copied.

> Kiroween 2026 · Frankenstein category · built with Kiro. Work in progress. See [STATUS.md](STATUS.md).

## What works today
- `@crossboard/protocol`: QR pairing URI, a Noise-XK-style authenticated and forward-secret handshake (X25519, XChaCha20-Poly1305, SHA-256), encrypted transport with replay protection, chunked transfer with SHA-256 verification, and versioned zod-validated messages.
- `@crossboard/hub`: registry of paired devices with pinned numbers 1–9 and colours, single-use pairing tokens, latest-item slots, and paste-target resolution (Ctrl+Alt+V / Ctrl+Alt+N).
- 54 tests, including 13 property-based properties (fast-check).

- `@crossboard/hub-node` + `npm run hub`: a headless hub over WebSocket on your LAN, with a pairing QR in the terminal.
- `npm run fake-phone`: a scriptable phone that speaks the real protocol. You can try Yoinkboard without an Android device.
- 92 tests, including 27 adversarial scenarios written by our `rogue-device` Kiro agent.

Coming next: the Electron tray app, the Android app, the AI suggestion chip, voice, and the MCP server / Kiro Power.

## Try it without a phone
```bash
npm install && npm run typecheck   # builds the CLIs
npm run hub -- --uri-file pair.txt # terminal 1: shows a QR and writes the pairing URI
# terminal 2:
npm run fake-phone -- pair "$(cat pair.txt)" --name my-fake
npm run fake-phone -- send-text "hello from a fake phone" --name my-fake
npm run fake-phone -- send-file path/to/screenshot.png --name my-fake
```
The hub logs `item.stored` events with metadata only (never the content).

## Requirements
- Node.js ≥ 22 (developed on 24)
- Windows, macOS or Linux

## Setup
```bash
git clone <repo-url> crossboard
cd crossboard
npm install
npm run verify          # typecheck + all tests
# optional: block commits that fail verify
git config core.hooksPath .githooks
```

Copy `.env.example` to `.env` and add an API key for any OpenAI-compatible provider (OpenRouter by default). AI features stay off without a key.

## Repository layout
See [.kiro/steering/structure.md](.kiro/steering/structure.md).

## What leaves your machine
- **Phone ↔ laptop:** traffic stays on your local network and is end-to-end encrypted.
- **AI (when enabled):** only items that pass the local secret filter (OTPs, card numbers, passwords and keys are never sent), and only to the provider you configure.
- **Logs:** never contain clipboard or screenshot content.

## How Kiro was used
See [KIRO_USAGE.md](KIRO_USAGE.md) and the [`.kiro/`](.kiro) directory (specs, steering, hooks).

## License
[MIT](LICENSE)
