<p align="center">
  <img src="docs/images/logo.png" width="112" alt="Yoinkboard logo" />
</p>

<h1 align="center">Yoinkboard</h1>

<p align="center">
  <b>Yoink it on your phone. Use it on your laptop.</b><br />
  Whatever you copy or screenshot on Android lands on your laptop in about a second, end-to-end encrypted over your own Wi-Fi,<br />
  and a voice assistant asks what you want to do with it.
</p>

<p align="center">
  <img alt="Kiroween 2026: Frankenstein" src="https://img.shields.io/badge/Kiroween%202026-Frankenstein-ff6b2c" />
  <img alt="Built with Kiro" src="https://img.shields.io/badge/built%20with-Kiro-7a5cff" />
  <img alt="124 tests" src="https://img.shields.io/badge/tests-124%20passing-7ad19a" />
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-lightgrey" />
</p>

---

## Why

Be honest: how often have you WhatsApped a screenshot to yourself just to get it onto your laptop? Or retyped an error message from your phone, letter by letter? Or searched YouTube again for the video you were just watching?

Your phone and your laptop sit twenty centimetres apart. Yoinkboard connects them.

## What it does

| | |
|---|---|
| 📸 **Screenshot → laptop** | Take a screenshot on your phone. About a second later a popup on the laptop asks, out loud, *"New screenshot from Infinix. Want me to look at it?"* |
| 🗣️ **Answer with your voice** | Say *"yes, what's wrong here?"* and the answer streams in. Speech is transcribed **on the laptop**. |
| ⌨️ **One shortcut to paste** | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> pastes the newest item. Nothing touches your clipboard until you press it. |
| 📋 **Copied text, too** | Copy anything on the phone and it's on the laptop: by Quick Settings tile, Share menu, or automatically in opt-in power mode. |
| ▶️ **Links that open themselves** | Copy a YouTube link and say *"yes, open it"*: the same video plays on your laptop, at the same timestamp. Long website links open, or get summarised first. |
| 📱📱 **Several phones** | Each phone keeps a pinned number: <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>9</kbd>. Reconnecting never renumbers. |
| 🔒 **Secrets stay home** | Anything that looks like a password, one-time code, card number, API key or private key **never reaches an AI**. |
| 🧠 **Your AI, your choice** | OpenRouter by default, any OpenAI-compatible API, or a **local model with Ollama**, so nothing leaves your computer. Change it in Settings, no restart. |
| 🤖 **Kiro reads your phone** | An MCP server and a Kiro Power let Kiro fetch the screenshot you just took: *"fix the error on my phone."* |

<p align="center">
  <img src="docs/images/popup-prompt.png" width="300" alt="A new screenshot arrives and the assistant asks whether to look at it" />
  <img src="docs/images/popup-answer.png" width="300" alt="The streamed answer in the assistant chat" />
</p>
<p align="center">
  <img src="docs/images/popup-youtube.png" width="300" alt="A copied YouTube link offers Open, Summarise or voice" />
  <img src="docs/images/popup-blocked.png" width="300" alt="An item that looks like a card number stays on the laptop" />
</p>
<p align="center">
  <img src="docs/images/desktop-phones.png" width="300" alt="Two phones with pinned numbers and their shortcuts" />
</p>
<p align="center"><sub>Screens rendered by the app's snapshot mode with synthetic data (no real clipboard content).</sub></p>

## The Frankenstein build 🧟

Kiroween's Frankenstein category asks for parts that shouldn't fit together, stitched into one creature that works. Yoinkboard is:

- an **Android app** (Expo + native Kotlin: a foreground service, a MediaStore observer, a Quick Settings tile, a share target),
- a **Windows tray app** (Electron: global hotkeys, a paste helper, a voice popup),
- a **Noise-style encrypted protocol** (X25519, XChaCha20-Poly1305) that runs the same pure-JS code on the phone (Hermes) and the laptop (Node),
- **on-device speech and OCR** (Whisper and Tesseract, both local),
- a **cloud vision model** behind a local privacy gate,
- and **Kiro itself**, which helped build it and now uses it through MCP.

## How the AI stays honest

```
your voice ──► local Whisper ──► decision model ──► local secret filter ──► analysis model
                                 (sees only "a        (passwords, codes,        (only if the filter
                                  screenshot" + your   cards, keys: stop)         passes it)
                                  words, never the item)
```

- The order is fixed and enforced by tests. The item never reaches a model before the filter passes it.
- Item content is wrapped as untrusted data, so text in a screenshot can't give the AI instructions.
- The AI never acts on its own. Links open only after your click or spoken "yes", and only the link that was actually in what you copied.

**What leaves your machine:** phone ↔ laptop traffic stays on your Wi-Fi, end-to-end encrypted. Your voice is transcribed locally. When you say yes, a short note of what you said goes to a small decision model, and the item goes to **the AI provider you chose**, only if it passes the secret filter. With Ollama, nothing leaves your computer. Item contents are never logged.

## Built with Kiro

Yoinkboard handles encryption, Android internals and your most private data, so it couldn't be vibe-coded. Kiro let us put the rules into the project itself.

| Kiro feature | What it does here |
|---|---|
| **Specs** (5) | Pairing protocol, desktop hub, voice assistant, agent bridge, link actions: each one went from EARS requirements to a design with correctness properties to tasks. |
| **Property-based tests** | 124 tests, most of them properties run thousands of times in CI: tampered frames, replays, wrong keys, fake links, planted secrets. |
| **Steering** (10, all four inclusion modes) | Rules Kiro reads before it writes code. Android facts load only when Kiro touches Android code, each tagged as verified on a real phone or not. |
| **Hooks** (5) | A privacy guard that **blocks Kiro from reading real pairing keys** (it fired in a real session), a test gate after every spec task, a protocol-change checklist, a lesson proposer, and a reminder that phone content is untrusted. |
| **Lessons** (5 approved) | When a wrong assumption broke something, a hook proposed a rule; once approved, Kiro follows it in every session. |
| **Custom agent** | `rogue-device` plays a hostile phone. It may attack but not change code: 27 attacks, 0 vulnerabilities, 2 test gaps found and fixed. |
| **MCP + Kiro Power** | Kiro can fetch your latest phone item, with your approval each time, after the same secret filter. |

The full story, with evidence and what didn't work: **[docs/KIRO_USAGE.md](docs/KIRO_USAGE.md)**.

## Try it

### What you need
- Windows 10/11 (the laptop app; macOS and Linux run but paste with <kbd>Ctrl</kbd>+<kbd>V</kbd> yourself)
- Node.js 22 or newer
- An Android 10+ phone on the same Wi-Fi (or none: see below)
- Optional: an [OpenRouter](https://openrouter.ai) key, or [Ollama](https://ollama.com) for fully local AI

### 1. Laptop app
```bash
git clone https://github.com/<you>/yoinkboard
cd yoinkboard
npm ci
npm run verify                         # typecheck + 124 tests
node scripts/prefetch-models.mjs       # local Whisper + Tesseract, about 200 MB, once
npm run desktop
```
Open **Settings → AI provider**, pick OpenRouter, Ollama or Custom, press **Test**, then **Save**. (A `.env` file works too: copy `.env.example`.)

### 2. Phone app
Install the APK from the latest GitHub Release, open it and tap **Scan QR** on the laptop's **Pair** tab. To build it yourself, see [apps/phone/AGENTS.md](apps/phone/AGENTS.md) (Android SDK, NDK 27, CMake 3.31; on Windows also enable long paths).

Automatic sending of screenshots works out of the box. Automatic sending of **copied text** needs power mode, because Android 10+ doesn't let background apps read the clipboard. The app walks you through the one-time `adb` command.

### 3. No Android phone? Use a fake one
The fake phone speaks the real protocol, so you can try pairing and sending from a terminal:
```bash
npm run hub                                  # terminal 1: headless hub, prints a pairing QR and link
npm run fake-phone -- pair "<crossboard://pair?...>"
npm run fake-phone -- send-text "hello from a fake phone"
npm run fake-phone -- send-file ./docs/images/logo.png
```

### 4. Let Kiro read your phone
1. In the laptop app, turn on **Settings → Let coding agents read items (MCP)**.
2. In Kiro: **Powers → Add Custom Power → Import power from a folder → `power/yoinkboard`** (or from this repo's URL).
3. Screenshot an error on your phone and ask Kiro: *"fix the error I just screenshotted."* Kiro asks before each read, and every read shows a notice on the laptop.

## Repository

```
apps/phone          Expo app + native Kotlin module (capture, tile, share, power mode)
apps/desktop        Electron tray app: hub, hotkeys, assistant popup, agent bridge
packages/protocol   wire format, handshake, encryption, chunking (no IO)
packages/hub        pinned device numbers, item slots, paste targets (no IO)
packages/hub-node   WebSocket hub server
packages/ai         secret filter, decision model, provider profiles, link detection
tools/fake-phone    a phone in your terminal; also the attack arena
tools/mcp-server    MCP server for Kiro and other agents
power/yoinkboard    the Kiro Power
.kiro/              specs, steering, hooks, custom agent (committed on purpose)
docs/               status, dev log, Kiro usage, decisions, demo script
```

## Docs

| | |
|---|---|
| [docs/KIRO_USAGE.md](docs/KIRO_USAGE.md) | How every Kiro feature was used, with evidence |
| [docs/DEVLOG.md](docs/DEVLOG.md) | Day-by-day log: what changed, measured numbers, what failed |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture decisions (ADR-001 to ADR-016) |
| [docs/STATUS.md](docs/STATUS.md) | Current status and known bugs |
| [docs/demo/script.md](docs/demo/script.md) | The demo video script |

## Known limits
- Screenshots of about 2 MB take around 3.5 s to encrypt on a mid-range phone, because the crypto is pure JS in Hermes.
- Android 13 asks again for log access after every app restart in power mode.
- Automatic paste is Windows-only for now.

## License
[MIT](LICENSE). Made for Kiroween 2026.
