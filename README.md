<p align="center">
  <img src="docs/images/logo.png" width="120" alt="Yoinkboard" />
</p>

<h1 align="center">Yoinkboard</h1>

<h3 align="center">Yoink it on your phone. Use it on your laptop.</h3>

<p align="center">
  Screenshot or copy anything on Android. About a second later it's on your laptop,<br />
  encrypted over your own Wi-Fi, and a voice assistant asks what you want to do with it.
</p>

<p align="center">
  <img alt="Kiroween 2026" src="https://img.shields.io/badge/Kiroween_2026-Frankenstein-ff6b2c?style=for-the-badge" />
  <img alt="Built with Kiro" src="https://img.shields.io/badge/Built_with-Kiro-0b0b0f?style=for-the-badge" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-124_passing-1f1f28?style=for-the-badge" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-1f1f28?style=for-the-badge" />
</p>

<br />

<table>
  <tr>
    <td width="33%" align="center">
      <h1>1</h1>
      <b>Screenshot on your phone</b><br />
      <sub>No button, no share sheet. Just take it.</sub>
    </td>
    <td width="33%" align="center">
      <h1>2</h1>
      <b>Your laptop asks out loud</b><br />
      <sub>"New screenshot from Infinix. Want me to look at it?"</sub>
    </td>
    <td width="33%" align="center">
      <h1>3</h1>
      <b>Answer, or paste</b><br />
      <sub>Say "what's wrong here?" or press <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>V</kbd></sub>
    </td>
  </tr>
</table>

<br />

## No more sending things to yourself

You know the ritual. Something is on your phone: an error, a link, a paragraph, a video. You need it on your laptop. So you WhatsApp it to yourself, open the web app, download it, find it. Or you squint at the phone and retype it, letter by letter.

Your phone and your laptop sit twenty centimetres apart. **Yoinkboard connects them.**

<br />

## What it can do

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Screenshots, instantly</h3>
      Take a screenshot and it's already on its way. Paste it anywhere with one shortcut, or let the AI explain it.
    </td>
    <td width="50%" valign="top">
      <h3>Copied text, too</h3>
      Copy on the phone, paste on the laptop. From the Quick Settings tile, the Share menu, or fully automatic.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Just talk to it</h3>
      "Yes, summarise it." "What does this error mean?" "Not now." Answer in your own words and keep the conversation going.
    </td>
    <td valign="top">
      <h3>This exact video</h3>
      Copy a YouTube link and say "open it". The same video starts on your laptop, at the same second.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>That long URL</h3>
      Nobody types links from a phone screen. Copy it, then open it, or have the AI read the page for you first.
    </td>
    <td valign="top">
      <h3>All your phones</h3>
      Each phone gets a number for life. <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>1</kbd> to <kbd>9</kbd> picks one, <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>V</kbd> grabs the newest.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Your AI, your call</h3>
      OpenRouter, any OpenAI-compatible API, or a local model through Ollama. Switch in Settings, no restart.
    </td>
    <td valign="top">
      <h3>Kiro reads your phone</h3>
      Screenshot an error and tell Kiro "fix the error on my phone". It gets the screenshot, after your OK.
    </td>
  </tr>
</table>

<br />

## Private by construction

Your clipboard holds the most private things you have: passwords, codes, messages, keys. Yoinkboard treats every byte that way.

> **Encrypted end to end.** Phone and laptop pair with a QR code and talk over a Noise-style handshake with X25519 and XChaCha20-Poly1305. Nothing goes through a cloud.
>
> **Your voice stays home.** Speech-to-text and OCR run on your laptop.
>
> **Secrets never reach the AI.** A local filter stops passwords, one-time codes, card numbers, API keys, tokens and private keys before any model sees them.
>
> **The AI only suggests.** Nothing opens, sends or pastes until you click or say yes.
>
> **Fully local, if you want.** Point it at Ollama and nothing leaves your computer at all.

<br />

## Built with Kiro

<table>
  <tr>
    <td align="center"><h1>5</h1><sub>specs</sub></td>
    <td align="center"><h1>124</h1><sub>tests</sub></td>
    <td align="center"><h1>10</h1><sub>steering files</sub></td>
    <td align="center"><h1>5</h1><sub>hooks</sub></td>
    <td align="center"><h1>27</h1><sub>attacks by a hostile agent</sub></td>
  </tr>
</table>

This app touches encryption, Android internals and your private data, so it couldn't be vibe-coded. Kiro let us write the rules into the project and hold the AI to them.

- **Specs.** Every feature started as requirements, then a design with correctness properties, then tasks. Most of the tests are property-based and run thousands of times: tampered messages, replays, wrong keys, look-alike domains, planted secrets.
- **Steering.** Rules Kiro reads before it writes code. The Android rules load only when Kiro touches Android code, and each one says how it was verified.
- **Hooks.** One blocks Kiro from reading real pairing keys, and it fired. Others run every test after each task, check protocol changes, and remind Kiro that phone content is untrusted.
- **Lessons.** When a wrong assumption broke something, a hook proposed a rule. Five are approved, and Kiro follows them in every session.
- **A hostile custom agent.** `rogue-device` plays an attacker's phone. It may attack, but never edit code. Its attacks now run on every build.
- **MCP and a Kiro Power.** The last piece of the Frankenstein build: the tool that built Yoinkboard now uses it.

Read the whole story in **[docs/KIRO_USAGE.md](docs/KIRO_USAGE.md)**.

<br />

## The Frankenstein build

Parts that were never meant to fit together, stitched into one creature that works.

<table>
  <tr>
    <td width="33%" valign="top"><b>Android app</b><br /><sub>Expo with native Kotlin: a background service, a screenshot watcher, a Quick Settings tile, a share target</sub></td>
    <td width="33%" valign="top"><b>Encrypted protocol</b><br /><sub>One pure-JS implementation, running on the phone and on the laptop</sub></td>
    <td width="33%" valign="top"><b>Windows tray app</b><br /><sub>Electron with global hotkeys, auto-paste and a voice popup</sub></td>
  </tr>
  <tr>
    <td valign="top"><b>On-device ML</b><br /><sub>Whisper for speech, Tesseract for text in screenshots</sub></td>
    <td valign="top"><b>Cloud or local AI</b><br /><sub>Behind a privacy gate that runs first, every time</sub></td>
    <td valign="top"><b>Kiro</b><br /><sub>Built it, and now reads your phone through MCP</sub></td>
  </tr>
</table>

<br />

## Get started

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>1 &nbsp;Laptop</h3>
      Windows 10 or 11 and Node.js 22+.<br /><br />
      Install, fetch the local speech and OCR models once, and start the tray app.
    </td>
    <td width="33%" valign="top">
      <h3>2 &nbsp;Your AI</h3>
      Settings → AI provider.<br /><br />
      Pick OpenRouter, Ollama or any OpenAI-compatible API, press <b>Test</b>, then <b>Save</b>.
    </td>
    <td width="33%" valign="top">
      <h3>3 &nbsp;Your phone</h3>
      Android 10+ on the same Wi-Fi.<br /><br />
      Install the app from the <a href="https://github.com/abbasmir12/yoinkboard/releases/latest">latest release</a>, scan the QR on the <b>Pair</b> tab, take a screenshot.
    </td>
  </tr>
</table>

```bash
git clone https://github.com/abbasmir12/yoinkboard
cd yoinkboard
npm ci
node scripts/prefetch-models.mjs   # local Whisper + Tesseract, once
npm run desktop
```

<br />

## No Android phone? Bring a fake one

Yoinkboard ships with a phone that lives in your terminal. It speaks the exact same encrypted protocol as the real app, so you can pair, send and watch the hub react without touching a device.

```bash
npm run hub                                            # starts a hub and prints a pairing QR + link
npm run fake-phone -- pair "<crossboard://pair?...>"   # pair using that link
npm run fake-phone -- send-text "hello from a fake phone"
npm run fake-phone -- send-file ./docs/images/logo.png
```

The same fake phone powers the attack arena: the `rogue-device` agent uses it to throw malformed handshakes, replays and forged chunks at a throwaway hub.

<br />

## Let Kiro read your phone

The most fun part. Screenshot an error on your phone, and Kiro fixes it.

<table>
  <tr>
    <td width="33%" valign="top">
      <b>Turn on the bridge</b><br />
      <sub>In Yoinkboard: Settings → <i>Let coding agents read items (MCP)</i>. It only listens on this laptop.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Install the Power</b><br />
      <sub>In Kiro: Powers → Add Custom Power → Import from a folder → <code>power/yoinkboard</code>, or from this repo's URL.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Ask</b><br />
      <sub>"Fix the error I'm about to screenshot on my phone." Kiro waits, you snap it, Kiro gets to work.</sub>
    </td>
  </tr>
</table>

Kiro asks before every read, secrets are filtered first, and the laptop shows a notice each time ("Kiro read a screenshot from phone 1").

<br />

## Build the phone app yourself

The Android app is an Expo project with a native Kotlin module for the parts JavaScript can't do: a foreground service that watches for screenshots, a Quick Settings tile, a share target, and power mode for automatic copied text.

You need the Android SDK with **NDK 27** and **CMake 3.31**. On Windows, turn on long paths too. The full walkthrough is in [apps/phone/AGENTS.md](apps/phone/AGENTS.md).

<br />

## Run the tests

```bash
npm run verify
```

One command runs everything the hooks and CI run: an encoding check, the TypeScript build, all 124 tests (most of them property-based), and a check that the Kiro Power bundle is up to date.

<br />

## What's in the repo

<table>
  <tr>
    <td width="50%" valign="top">
      <b>Apps</b><br />
      <code>apps/phone</code> &nbsp;<sub>Android app + native Kotlin module</sub><br />
      <code>apps/desktop</code> &nbsp;<sub>tray app, hotkeys, assistant, agent bridge</sub>
    </td>
    <td width="50%" valign="top">
      <b>Core</b><br />
      <code>packages/protocol</code> &nbsp;<sub>handshake, encryption, chunking</sub><br />
      <code>packages/hub</code> &nbsp;<sub>phone numbers, items, paste targets</sub><br />
      <code>packages/ai</code> &nbsp;<sub>secret filter, decisions, providers, links</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>Tools</b><br />
      <code>tools/fake-phone</code> &nbsp;<sub>a phone in your terminal + attack arena</sub><br />
      <code>tools/mcp-server</code> &nbsp;<sub>MCP server for Kiro and other agents</sub><br />
      <code>power/yoinkboard</code> &nbsp;<sub>the Kiro Power</sub>
    </td>
    <td valign="top">
      <b>Kiro and docs</b><br />
      <code>.kiro</code> &nbsp;<sub>specs, steering, hooks, custom agent</sub><br />
      <code>docs</code> &nbsp;<sub><a href="docs/KIRO_USAGE.md">Kiro usage</a> · <a href="docs/DEVLOG.md">dev log</a> · <a href="docs/DECISIONS.md">decisions</a> · <a href="docs/STATUS.md">status</a></sub>
    </td>
  </tr>
</table>

<br />

<p align="center">
  <img src="docs/images/logo.png" width="36" alt="" /><br />
  <sub>Made for Kiroween 2026 · MIT licensed</sub>
</p>
