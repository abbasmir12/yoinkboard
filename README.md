<p align="center">
  <img src="docs/images/logo.png" width="120" alt="Yoinkboard" />
</p>

<h1 align="center">Yoinkboard</h1>

<h3 align="center">Your phone's clipboard, on your laptop, in about a second.</h3>

<p align="center">
  Screenshot or copy anything on Android. It lands on your laptop, end-to-end encrypted over your own Wi-Fi,<br />
  and a voice assistant asks what you want to do with it.
</p>

<p align="center">
  <img alt="Kiroween 2026" src="https://img.shields.io/badge/Kiroween_2026-Frankenstein-ff6b2c?style=for-the-badge" />
  <img alt="Built with Kiro" src="https://img.shields.io/badge/Built_with-Kiro-0b0b0f?style=for-the-badge" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-124_passing-1f1f28?style=for-the-badge" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-1f1f28?style=for-the-badge" />
</p>

<p align="center">
  <a href="#the-moment">The moment</a> ·
  <a href="#features">Features</a> ·
  <a href="#private-by-construction">Privacy</a> ·
  <a href="#built-with-kiro">Built with Kiro</a> ·
  <a href="#get-started">Get started</a>
</p>

<br />

## The moment

You're looking at something on your phone. An error. A link. A paragraph you need. A video.

Then you need it on your laptop, and the ritual begins: send it to yourself on WhatsApp, open the web app, download it, find it. Or squint at the phone and retype it, letter by letter.

**Yoinkboard ends the ritual.**

```
  screenshot on your phone
        │
        ▼   ~1 s, encrypted, over your Wi-Fi
  "New screenshot from Infinix. Want me to look at it?"
        │
        ├── say  "yes, what's wrong here?"   →  the answer streams in
        └── press Ctrl+Alt+V                 →  it's pasted where you're typing
```

<br />

## Features

### Yoink anything
| | |
|---|---|
| **Screenshots** | Sent the moment you take them. No button, no share sheet. |
| **Copied text** | From the Quick Settings tile, the Share menu, or fully automatic in power mode. |
| **One shortcut** | <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>V</kbd> pastes the newest item into whatever app you're in. Nothing touches your clipboard until you press it. |
| **Every phone you own** | Each phone keeps a pinned number for life: <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>1</kbd> to <kbd>9</kbd>. Reconnecting never shuffles them. |

### Talk to it
| | |
|---|---|
| **It asks out loud** | A popup slides in and asks whether you want the AI to look. You answer with your voice, in your own words. |
| **It understands you** | "Yes, summarise it." "What does this error mean?" "Not now." A small decision model routes what you said, without ever seeing the item. |
| **It follows up** | Keep chatting by voice or keyboard. A new screenshot mid-conversation can join the chat or start its own. |

### Links that open themselves
| | |
|---|---|
| **This exact video** | Copy a YouTube link on your phone and say "open it". The same video plays on your laptop, at the same timestamp. |
| **That long URL** | Copy any link and open it, or have the AI read the page and summarise it first. |

### Kiro reads your phone
Screenshot an error on your phone and tell Kiro *"fix the error I just took a picture of."* The Yoinkboard MCP server and Kiro Power hand Kiro the screenshot and its text, after your approval and the same secret filter. From photo to passing test without typing the error once.

<br />

## Private by construction

Clipboards hold the most private things people have: passwords, codes, messages, keys. Yoinkboard treats every byte as sensitive and untrusted.

| Layer | What happens |
|---|---|
| **Transport** | Phone and laptop pair with a QR code and talk over a Noise-style handshake: X25519 keys, XChaCha20-Poly1305, strict replay protection. Traffic never leaves your Wi-Fi. |
| **Speech and OCR** | Whisper and Tesseract run **on your laptop**. Your voice is never uploaded. |
| **Secret filter** | Before anything reaches an AI, a local filter stops passwords, one-time codes, card numbers, API keys, tokens and private keys. No override. |
| **Decision model** | Hears what you said and the kind of item, never the item itself. |
| **Untrusted content** | Text inside a screenshot is wrapped as data, so it can't give the AI instructions. |
| **You decide** | The AI only suggests. A link opens only after your click or your spoken yes, and only the link you actually copied. |
| **Your AI, your call** | OpenRouter by default, any OpenAI-compatible API, or a local model through Ollama so nothing leaves your machine at all. Switch in Settings, no restart. The key is encrypted by the OS. |

Item contents are never logged.

<br />

## Built with Kiro

This project touches encryption, Android internals and private data, so it couldn't be vibe-coded. Kiro let us write the rules into the project itself, and then hold the AI to them.

| | |
|---|---|
| **5 specs** | Pairing protocol, desktop hub, voice assistant, agent bridge, link actions. Each went from EARS requirements to a design with correctness properties to tracked tasks. |
| **124 tests** | Most of them property-based, run thousands of times in CI: tampered frames, replayed messages, wrong keys, look-alike domains, planted secrets. |
| **10 steering files** | Rules Kiro reads before writing code, across all four inclusion modes. The Android rules load only when Kiro touches Android code, each one tagged by how it was verified. |
| **5 hooks** | A privacy guard that blocks Kiro from reading real pairing keys, a test gate after every spec task, a protocol checklist on wire changes, a lesson proposer, and an untrusted-content reminder for phone data. |
| **5 learned lessons** | When a wrong assumption broke something, a hook proposed a rule. Approved rules apply in every session from then on. |
| **A hostile custom agent** | `rogue-device` plays an attacker's phone. It can attack but can't touch the code. Its 27 attacks now run on every build. |
| **MCP + a Kiro Power** | The finale of the Frankenstein build: the tool that built Yoinkboard now uses it. |

The full story, with the evidence and the failures along the way: **[docs/KIRO_USAGE.md](docs/KIRO_USAGE.md)**

<br />

## The Frankenstein build

Kiroween's Frankenstein category asks for parts that shouldn't fit together, stitched into something alive.

```
  Android app ─── Expo + native Kotlin: foreground service, MediaStore observer, QS tile, share target
       │
  encrypted protocol ─── one pure-JS implementation, running in Hermes on the phone and Node on the laptop
       │
  Windows tray app ─── Electron: global hotkeys, paste helper, voice popup
       │
  on-device ML ─── Whisper speech-to-text, Tesseract OCR
       │
  cloud or local AI ─── behind a local privacy gate
       │
  Kiro ─── built it, and now reads your phone through MCP
```

<br />

## Get started

**You need:** Windows 10 or 11, Node.js 22+, an Android 10+ phone on the same Wi-Fi.

```bash
git clone https://github.com/<you>/yoinkboard
cd yoinkboard
npm ci
node scripts/prefetch-models.mjs     # local speech + OCR models, once
npm run desktop
```

1. **Pick your AI.** Settings → AI provider: OpenRouter, Ollama or any OpenAI-compatible API. Press Test, then Save.
2. **Pair your phone.** Install the Yoinkboard APK from the latest release, open it and scan the QR on the laptop's Pair tab.
3. **Yoink.** Take a screenshot.

<details>
<summary><b>No Android phone? Use a fake one.</b></summary>

<br />

The fake phone speaks the real protocol from your terminal.

```bash
npm run hub                                          # prints a pairing QR and link
npm run fake-phone -- pair "<crossboard://pair?...>"
npm run fake-phone -- send-text "hello from a fake phone"
npm run fake-phone -- send-file ./docs/images/logo.png
```
</details>

<details>
<summary><b>Let Kiro read your phone</b></summary>

<br />

1. In Yoinkboard, turn on **Settings → Let coding agents read items (MCP)**.
2. In Kiro: **Powers → Add Custom Power → Import power from a folder → `power/yoinkboard`**, or import it from this repository's URL.
3. Screenshot something on your phone and ask Kiro about it. Kiro asks before every read, and every read shows a notice on the laptop.
</details>

<details>
<summary><b>Build the phone app yourself</b></summary>

<br />

See [apps/phone/AGENTS.md](apps/phone/AGENTS.md). You need the Android SDK with NDK 27 and CMake 3.31, and on Windows, long paths enabled.
</details>

<details>
<summary><b>Run the tests</b></summary>

<br />

```bash
npm run verify     # encoding check, typecheck, 124 tests, Power bundle check
```
</details>

<br />

## Inside the repo

```
apps/phone          Expo app + native Kotlin capture module
apps/desktop        Electron tray app: hub, hotkeys, assistant, agent bridge
packages/protocol   wire format, handshake, encryption, chunking
packages/hub        pinned device numbers, item slots, paste targets
packages/hub-node   WebSocket hub server
packages/ai         secret filter, decision model, providers, link detection
tools/fake-phone    a phone in your terminal, and the attack arena
tools/mcp-server    MCP server for Kiro and other agents
power/yoinkboard    the Kiro Power
.kiro/              specs, steering, hooks, custom agent
docs/               Kiro usage, dev log, decisions, status, demo script
```

| Doc | |
|---|---|
| [docs/KIRO_USAGE.md](docs/KIRO_USAGE.md) | How each Kiro feature was used, with evidence |
| [docs/DEVLOG.md](docs/DEVLOG.md) | Day-by-day build log with measured numbers |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture decisions and their trade-offs |
| [docs/STATUS.md](docs/STATUS.md) | Where the project stands |

<br />

<p align="center">
  <img src="docs/images/logo.png" width="40" alt="" /><br />
  <sub>Made for Kiroween 2026 · MIT licensed</sub>
</p>
