# Yoinkboard: demo video script v3 (target 2:45–2:50, hard limit 3:00)

**Tone:** excited and real throughout, like showing a friend something you built. Smile while you talk, keep the pace slightly fast, and pause briefly before the **bold** words.

**Structure:** about 55 s of product, about 75 s on how Kiro built it, then the Frankenstein ending where Kiro uses the app.

Text in *italics* is on-screen action. Text in "quotes" is what you say. Captions are short on-screen text.

---

## 1. Cold open (0:00–0:22): real camera, one take, live voice
*Phone and laptop side by side on the desk.*

> "Okay. This is my phone, and this is my laptop. **Watch this.**"

*Screenshot on the phone. About a second later the popup slides in and asks out loud: "New screenshot from Infinix. Want me to look at it?"*

> *(grinning, to the laptop)* "**Yes!** What's wrong here?"

*The answer streams in.*

> "Look at that, it's already explaining it!"

*Click into Notepad and press Ctrl+Alt+V. The screenshot appears.*

> "And one shortcut, **boom**, it's pasted."

*Copy a sentence on the phone, press Ctrl+Alt+V, and the text appears.*

> "Text? **Same thing.**"

## 2. Intro (0:22–0:45)
*Title card: the Yoinkboard glyph pops in. Then cut to you on camera, or keep the title with B-roll of the cold open.*

> "Hi, I'm Mir! Be honest: how many times have you **WhatsApped a screenshot to yourself** just to get it onto your laptop? Or retyped an error message from your phone, letter by letter? I got so tired of it that I built **Yoinkboard**. Screenshot or copy anything on your Android phone, and it's on your laptop **in about a second**, encrypted and local. One shortcut pastes it. And an AI **asks you out loud** if you want it explained, and you just **answer with your voice**. And because it's Kiroween, I built it **Frankenstein-style**: a phone app, a laptop app, on-device speech and OCR, a vision model and Kiro, stitched together into one creature that is **alive**."

## 3. Privacy and your choice of AI (0:45–1:00)
*Filmed phone overlay (bottom-left): copy a fake API key. The popup says: "This looks like it contains an API key, so it stays on this laptop." Then cut for 2 s to Settings → AI provider, clicking from OpenRouter to Ollama.*

> "And it's private by design. Your voice and your screenshots are read **right on the laptop**, and anything that looks like a password or a key **never reaches the AI**. You even pick the AI yourself: OpenRouter, any OpenAI-compatible API, or a **local model with Ollama**, so nothing leaves your computer at all."

## 4. How Kiro built it (1:00–2:12)
*Screen recording of Kiro. The "Show" lines say what is on screen. You never read the file names aloud; the captions carry them.*

**Why Kiro (1:00–1:06)**
*Show: Kiro with the project open, the Kiro panel on the left.*
> "Now, here's the fun part. Yoinkboard touches encryption, Android internals and your most private data, so I **couldn't just vibe-code it**. I needed the AI to follow real rules. And that's exactly what Kiro gave me."

**Steering (1:06–1:17)**
*Show: the steering list in the Kiro panel, then the Android steering file with its "verified on device" tags.* Caption: **Steering**
> "First, **steering**. These are rule files Kiro reads before it writes code. For example, most AI models still think an Android app can read your clipboard in the background. It can't, not since Android 10. So whenever Kiro touches Android code, this rule loads automatically and keeps it honest."

**Specs (1:17–1:30)**
*Show: the specs list, one requirement, the correctness-properties table, then the test run going green.* Caption: **Specs → 119 tests**
> "Next, **specs**. Every big feature started as a spec: requirements first, then a design, then tasks. Kiro turned each requirement into a correctness property, and my tests throw **thousands of random inputs** at them: tampered messages, replays, wrong keys. If one rule breaks, I know instantly."

**Hooks (1:30–1:45)**
*Show: the hooks list in the Kiro panel, then the real message "Blocked by Yoinkboard privacy guard".* Caption: **Hooks**
> "Then **hooks**. These are automations that fire on their own. This one **blocks Kiro from ever reading my real encryption keys**, and yes, it actually caught it once! Another one runs every test after each task. And when a wrong assumption broke something, a hook wrote down a lesson, and now Kiro **remembers it in every session**."

**Custom agent (1:45–1:57)**
*Show: the agent's settings with its limited permissions, then the attack run with every check passing.* Caption: **Custom agent: 27 attacks, 0 vulnerabilities**
> "And this is my favourite: a **custom agent** that pretends to be a **hostile phone**. It's allowed to attack, but it's not allowed to change my code. It wrote 27 attacks, broke nothing, and found two gaps in my tests, which are now fixed."

**MCP and the Power (1:57–2:12)**
*Show: the Powers panel with the Yoinkboard icon, then its tools.* Caption: **MCP server + Kiro Power**
> "And then I thought: wait. If Kiro helped me build Yoinkboard… **why can't Kiro use it?** So I built an **MCP server** and packaged it as a **Kiro Power**. Anyone can install it, and Kiro can read your phone."

## 5. Kiro uses your phone (2:12–2:40)
*Kiro chat full screen, filmed phone overlay bottom-left.*
*Type: "Fix the error I'm about to screenshot on my phone."*
*Kiro calls `wait_for_item`, the approval prompt appears, click Allow. Screenshot the prepared error on the phone. The laptop notice says "Kiro read a screenshot from phone 1". Kiro quotes the error, opens the file and fixes it. Show the diff, then the test going green.*

> "Watch. I screenshot the error on my phone... and **Kiro's got it**. It asks me first, secrets are still filtered, and it treats what's on my phone as data, not instructions. From a screenshot to a **passing test**, and I never typed the error once."

## 6. Close (2:40–2:50)
*Real camera: screenshot on the phone, paste on the laptop.*

> "Copy on your phone. Paste on your laptop. Ask about anything. **Yoinkboard**, built with Kiro!"

*End card: logo, repo URL, MIT, "Built with Kiro for Kiroween 2026".*

---

## Accuracy notes
- "Can't read the clipboard in the background since Android 10": correct. Copied text uses opt-in power mode; don't go into that in the video.
- "Thousands of random inputs": CI runs 2000 runs per property.
- "It actually fired": guard-user-data blocked a real read on 2026-11-26 (KIRO_USAGE.md).
- "27 attacks, no vulnerabilities, two blind spots": `evals/rogue/findings-*`.
- "119 tests": current `verify` count. Update the caption if it changes before recording.
- "Local model with Ollama": the Settings flow is built and tested, but not yet run against a real Ollama install. Install Ollama and press **Test** once before you say it on camera.
- Cold open: say "one shortcut, it's pasted", not "it's already in my clipboard". Pull mode is the default.

## If you run long (cut in this order)
1. Custom agent beat (−14 s). Keep its caption over the arena shot.
2. Steering beat, cut to its caption only (−10 s).
3. Never cut scene 5.

## Prep checklist
- Prepared bug for scene 5: a small, real failing test whose error you show on the phone.
- Kiro screens staged in recording order.
- Phone: Do Not Disturb, full brightness, power mode on with log access granted. Laptop: notifications silenced, 125–150 % zoom.
- Filmed phone overlay bottom-left (the popup opens bottom-right). Clap at the start to sync the recordings.
