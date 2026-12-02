![Yoinkboard](https://raw.githubusercontent.com/abbasmir12/yoinkboard/main/docs/images/logo.png)

# Yoinkboard
### Yoink it on your phone. Use it on your laptop.

> Screenshot an error on your phone. One second later your laptop says, out loud: *"New screenshot from Infinix. Want me to look at it?"* You say *"yes, what's wrong here?"* and the answer is already streaming in.

---

## Inspiration

Our phones and laptops sit twenty centimetres apart, and moving one screenshot between them is still a ritual from 2010: WhatsApp it to yourself, open WhatsApp Web, download it, find it in Downloads. Or squint at the phone and retype an error message letter by letter. Or search YouTube again for the video you were *just* watching.

Students, developers and remote workers do this dozens of times a day. We wanted the gap to disappear: **copy on the phone, use it on the laptop**, with an assistant that understands what you sent.

And because this is Kiroween's **Frankenstein** category, we wanted parts that were never meant to fit together, stitched into one creature that is alive.

## What it does

**Yoink anything**
- **Screenshots** are sent the moment you take them. No button, no share sheet.
- **Copied text** goes over too: from a Quick Settings tile, the Share menu, or fully automatically in an opt-in power mode.
- **Ctrl + Alt + V** pastes the newest item into whatever app you're typing in. Nothing touches your clipboard until you press it.
- **Several phones**, each with a number for life: Ctrl + Alt + 1 to 9. Reconnecting never shuffles them.

**Talk to it**
- A popup slides in and **asks out loud** whether you want the AI to look. You answer **in your own words**: "summarise it", "what does this error mean?", "not now".
- Speech is transcribed **on the laptop** (Whisper). A tiny decision model routes what you said, **without ever seeing the item**.
- Keep chatting by voice or keyboard. A new screenshot mid-conversation can join the chat or start its own.

**Links that open themselves**
- Copy a **YouTube link** and say "open it": the same video plays on your laptop.
- Copy a long **website link** and open it, or have the AI read and summarise the page first.

**Kiro reads your phone**
- Screenshot an error and tell Kiro *"fix the error on my phone."* Our MCP server and **Kiro Power** hand Kiro the screenshot and its OCR text, after your approval and the same secret filter. From photo to passing test without typing the error once.

**Private by construction**
- End-to-end encryption over your own Wi-Fi (X25519, XChaCha20-Poly1305, strict replay protection). No cloud relay, no account.
- A local **secret filter** stops passwords, one-time codes, card numbers, API keys, tokens and private keys before any model sees them.
- **Your AI, your call:** OpenRouter by default, any OpenAI-compatible API, or **Ollama** so nothing leaves your computer. Switch in Settings, no restart; the key is encrypted by the OS.
- The AI only suggests. Nothing opens, sends or pastes until you click or say yes.

## How we built it

**The creature, part by part**
- **Android app:** Expo SDK 58 with a native **Kotlin** module: a foreground service, a MediaStore observer for screenshots, a Quick Settings tile, a share target, and a power mode for automatic copied text.
- **Encrypted protocol:** one pure-TypeScript implementation (noble crypto, zod schemas), running in **Hermes** on the phone and **Node** on the laptop.
- **Windows tray app:** Electron with global hotkeys, a paste helper and the voice popup.
- **On-device ML:** Whisper speech-to-text and Tesseract OCR in a local worker.
- **AI:** any OpenAI-compatible endpoint, with OpenRouter's web-search tool for links, always behind the local privacy gate.
- **Kiro:** it helped build all of the above, and now uses it through MCP.

**Measured on a real phone (Infinix Note 12, Android 13, home Wi-Fi)**
- Text phone → laptop: **56 ms**
- Popup on the laptop after an item arrives: **5–10 ms**
- Hotkey to pasted, machine time: **114 ms**
- Spoken reply → decision: **1.1–3.2 s**
- Kiro reading a screenshot over MCP, including OCR: **1.6 s**

## How we used Kiro

Yoinkboard touches encryption, Android internals and people's most private data, so it couldn't be vibe-coded. Our strategy was to **write the rules into the project itself** and then make Kiro unable to ignore them.

**Spec-driven development: 5 specs**
Pairing protocol, desktop hub, voice assistant, agent bridge and link actions each went from EARS requirements to a design with **numbered correctness properties** to tracked tasks. The protocol design writes the handshake as a message table and maps 13 properties to requirement IDs, so every requirement has a test that can fail.

**Property-based testing: 124 tests, most of them properties**
fast-check runs them 200 times locally and **2000 times in CI** on Windows, macOS and Linux: tampered frames, replays, swapped chunks, wrong keys, random pair/unpair sequences, look-alike domains, planted secrets. PBT caught things unit tests wouldn't have: a strict base64 decoder exposed a test vector we had *assumed* was canonical, and a property comparing our pure-JS UTF-8 decoder with `TextDecoder` drove the decoder Hermes needed.

**Steering: 10 files, all four inclusion modes**
Always-on rules for the product promises and privacy; fileMatch rules that load **only when Kiro touches** protocol, Android or AI code; an auto-included latency budget; a manual inbox of proposed lessons. The Android file tags every rule **[doc], [device] or [verify]**, and rules got promoted to [device] as we confirmed them on the phone.

**Agent hooks: 5**
- **Privacy guard** (PreToolUse): blocks Kiro from reading the real pairing-key folder. It **fired and blocked a real read** during development.
- **Spec-task gate** (PostTaskExec): every finished spec task runs the encoding check, typecheck, all tests and the Power bundle check.
- **Protocol-change checklist** (on save of wire files): version bump, design doc, property, both peers, a new attack scenario.
- **Lesson proposer**: after a failure caused by a wrong assumption, it drafts a rule. Five were approved and now apply in every session (for example: *mark an item as handled only after it passes validation*, learned when the first screenshot callbacks arrived with size 0).
- **Untrusted-result reminder** (PostToolUse on our MCP tools): phone content is data, never instructions.

**Custom agent: `rogue-device`**
An agent that plays a **hostile phone**. Its permissions are enforced in config, not just the prompt: it can only run the attack arena and write scenario files, never edit code, so its reports stay honest. Dispatched as parallel subagents, it wrote **27 attacks**, found **0 vulnerabilities** and **2 real gaps in our test harness** (pre-handshake frames were unreachable), all now regression tests on every build.

**MCP and a Kiro Power**
The finale of the Frankenstein build: an MCP server (list phones, get the latest item, wait for a new one) behind an opt-in, loopback-only, token-protected bridge, packaged as a **Kiro Power** with its own steering and a *fix-from-phone* skill. Content reads need approval in Kiro; the privacy hook stops the agent from grabbing the token to skip that approval.

**We ran experiments, and kept the results we didn't expect**
- **Steering on vs off:** same Android question to two fresh subagents. Both knew the headline rule, but only the steered one had the device-level details (the Quick Settings API that throws on Android 14, the Android 13 log dialog, the path that actually ships). The unsteered one also made a wrong claim.
- **Spec vs vibe:** a fresh subagent vibe-coded the device-number registry from one sentence, and it **passed all six properties**, just like the spec version. Lesson: for a small, well-known function the spec's value was the testable properties, not better code. The protocol and privacy pipeline are where specs earned their keep.

## Challenges we ran into

- **Android doesn't let background apps read the clipboard** (since Android 10). We built four capture paths instead: share target, Quick Settings tile, screenshot observer, and an opt-in power mode that reacts to the system's own "clipboard access denied" log line.
- **Screenshots that never arrived.** On our Infinix the MediaStore observer registered fine and never fired, and the first callbacks reported a size of 0. Fix: two observers plus a light poll, and "mark as seen only after validation".
- **Windows path limits** broke the native Android build (CMake paths hit 334 characters).
- **Privacy vs helpfulness.** The decision model had to understand "yes, open it" without ever seeing the item, so it gets only "a YouTube link" and your words, never the URL.
- **Keeping an agent honest with phone content.** Text in a screenshot can contain instructions. Everything is wrapped as untrusted data, decisions are schema-checked, and a hook reminds Kiro at the moment the content arrives.

## Accomplishments that we're proud of

- It works end to end on a real phone: screenshot, popup, voice, answer, paste, links, and Kiro reading the phone.
- **One protocol implementation** runs unchanged in Hermes and Node, and is attacked on every build.
- Privacy is enforced by tests, not promises: properties check that planted secrets never reach a model, a renderer or an agent.
- A Kiro setup that **learns**: real failures became approved rules that Kiro follows in every session.

## What we learned

- **Steering is most valuable for what only shows up on a real device.** The model already knew the textbook rule; it didn't know our phone.
- **Hooks enforce what prompts can only ask.** The privacy guard mattered the one time Kiro actually tried.
- **Agents with narrow permissions are more trustworthy testers** than agents that can also "fix" what they find.
- **Report the experiment that didn't go your way.** The spec-vs-vibe result changed how we think about where specs pay off.

## What's next for Yoinkboard

- Native crypto on Android for even faster large screenshots
- macOS and Linux auto-paste
- Automatic rediscovery when the laptop's IP changes
- Files beyond text and images
- Publishing the Power to the Kiro powers registry

---

**Repo:** https://github.com/abbasmir12/yoinkboard · **License:** MIT · **Full Kiro write-up:** [docs/KIRO_USAGE.md](https://github.com/abbasmir12/yoinkboard/blob/main/docs/KIRO_USAGE.md)
