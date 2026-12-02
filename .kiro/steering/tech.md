---
inclusion: always
---
# Tech stack and conventions

## Stack
| Area | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict), ESM, Node >= 22 | Shared packages compile with `tsc -b` |
| Crypto | `@noble/curves` (X25519), `@noble/ciphers` (XChaCha20-Poly1305), `@noble/hashes` (SHA-256, HKDF) | Pure JS, same code in Node, Electron and Hermes. Do NOT add libsodium (see docs/DECISIONS.md ADR-006). |
| Schemas | `zod` | Every message crossing a trust boundary is parsed with zod before use |
| Tests | `vitest` + `fast-check` | Property-based tests are mandatory for protocol, crypto, chunking, device numbering |
| Desktop | Electron + TypeScript, `ws`, `globalShortcut`, `clipboard`, `bonjour-service` | Tray app |
| Phone | Expo SDK 58 (React Native 0.88), Expo Modules API in Kotlin | Read `apps/phone/AGENTS.md` before touching phone code |
| AI | OpenAI-compatible Chat Completions client; default base URL OpenRouter | Model and base URL come from config/env, never hard-coded at call sites |

## Commands
- `npm test`: all unit and property tests.
- `npm run typecheck`
- `npm run verify`: typecheck + tests (+ latency replay once it exists). Run this before calling a task done.

## Conventions
- Do not trust remembered APIs for Expo, Electron, noble or OpenRouter. Check the current docs; versions here are newer than most training data.
- Prefer pure functions in `packages/*` and keep IO (sockets, clipboard, filesystem) in the apps. The hub logic must run headless so fake phones and the MCP server can use it.
- New dependency? Say why in the commit message, and in docs/DECISIONS.md if it is architectural.
- Small commits with meaningful messages. Never commit `.crossboard/` data or `.env`.
