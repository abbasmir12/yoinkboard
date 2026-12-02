# Yoinkboard: demo video script v4 (target 2:55, hard limit 3:00)

**Tone:** excited, clear and real throughout, like showing a friend something you built. Smile while you talk, keep the pace slightly fast, and pause briefly before the **bold** words.

**Structure:** about 1:20 of product (screenshots, links, several phones, privacy), about 55 s on how Kiro built it, then the Frankenstein ending where Kiro uses the app.

Text in *italics* is on-screen action. Text in "quotes" is what you say. Captions are short on-screen text.

---

## 1. Cold open (0:00–0:26): real camera, one take, live voice
*Phone and laptop side by side on the desk. Describe what you do as you do it.*

> "Okay, so this is my phone, and this is my laptop. **Watch this.** I'm just going to take a normal screenshot on my phone…"

*Take the screenshot. About a second later the popup slides in on the laptop.*

> "…and look, a popup appears on my laptop, **instantly**, asking if I want the AI to analyse it."

*Stop talking. Let the popup ask its question out loud: "New screenshot from Infinix. Want me to look at it?"*

> *(to the laptop)* "Yes, what's wrong here?"

*The answer starts streaming in.*

> "And it's already explaining it to me. I didn't type a single thing."

*Click into Notepad and press Ctrl+Alt+V. The screenshot appears.*

> "And the screenshot is right there for me: I press **Ctrl+Alt+V**, and it's pasted."

*Copy a sentence on the phone, then press Ctrl+Alt+V on the laptop. The text appears.*

> "Same with text. I copy something on my phone, Ctrl+Alt+V, and **there it is.**"

## 2. Links: "I want this exact video on my laptop" (0:26–0:48): real camera
*Open YouTube on the phone and play a video for a second.*

> "But it's not just that. Say I'm watching this video on my phone, and I want **this exact video** on my laptop. Normally I'd have to search for it again, type the title, scroll through results… Instead I just copy the link."

*Tap Share → Copy link. The YouTube popup slides in: "You copied a YouTube video on Infinix. Want me to open it here?"*

> "Yes, open it!"

*The video starts playing in the laptop's browser.*

> "**Boom.** Same video, on my laptop."

*Copy a long website link on the phone. The link popup shows the site.*

> "Same for websites. Nobody wants to type a URL this long. I copy it, and I can **open** it, or ask the AI to **summarise** the page first."

## 3. Several phones (0:48–0:55): screen recording of the Phones tab
*Show the Phones tab with the pinned numbers and the shortcuts list.*

> "And it works with **several phones** at once. Each one keeps its own number: Ctrl+Alt+1, Ctrl+Alt+2, and Ctrl+Alt+V always grabs the newest."

## 4. Intro (0:55–1:15)
*Title card: the Yoinkboard glyph pops in. Then cut to you on camera, or keep the title over B-roll.*

> "Hi, I'm Mir! Be honest: how many times have you **WhatsApped a screenshot to yourself** just to get it onto your laptop? I got so tired of it that I built **Yoinkboard**. Screenshot or copy anything on your Android phone, and it's on your laptop **in about a second**, encrypted, over your own Wi-Fi. And an AI **asks you out loud** what you want to do with it. And because it's Kiroween, I built it **Frankenstein-style**: a phone app, a laptop app, on-device speech and OCR, a vision model and Kiro, stitched together into one creature that is **alive**."

## 5. Privacy and your choice of AI (1:15–1:28)
*Filmed phone overlay (bottom-left): copy a fake API key. The popup says: "This looks like it contains an API key, so it stays on this laptop." Then 2 s of Settings → AI provider, clicking from OpenRouter to Ollama.*

> "And it's private by design. Anything that looks like a password or a key **never reaches the AI**. And you choose the AI: OpenRouter, any OpenAI-compatible API, or a **local model with Ollama**, so nothing leaves your computer at all."

## 6. How Kiro built it (1:28–2:24)
*Screen recording of Kiro. The "Show" lines say what is on screen. Never read file names aloud; captions carry them.*

**Why Kiro (1:28–1:33)**
*Show: Kiro with the project open.*
> "Now, here's the fun part. This app touches encryption, Android internals and your private data, so I **couldn't just vibe-code it**. Kiro let me give the AI real rules."

**Steering (1:33–1:42)**
*Show: the steering list, then the Android steering file with its "verified on device" tags.* Caption: **Steering**
> "First, **steering**: rule files Kiro reads before it writes code. Most AI models think an Android app can read your clipboard in the background. It can't. This rule loads the moment Kiro touches Android code."

**Specs (1:42–1:53)**
*Show: the specs list, one requirement, the correctness-properties table, then the tests going green.* Caption: **5 specs → 124 tests**
> "Next, **specs**. Every feature started as requirements, then a design, then tasks, and each requirement became a test that gets **thousands of random inputs**: tampered messages, replays, fake links."

**Hooks (1:53–2:05)**
*Show: the hooks list, then the real message "Blocked by Yoinkboard privacy guard".* Caption: **Hooks**
> "Then **hooks**, automations that fire on their own. This one **blocks Kiro from reading my real encryption keys**, and it actually caught it once! Another runs every test after each task, and when a wrong assumption broke something, a hook wrote a lesson Kiro **remembers in every session**."

**Custom agent (2:05–2:12)**
*Show: the agent's limited permissions, then the attack run passing.* Caption: **Custom agent: 27 attacks, 0 vulnerabilities**
> "I even built a **custom agent** that plays a **hostile phone**: 27 attacks, nothing broke, and two test gaps found and fixed."

**MCP and the Power (2:12–2:24)**
*Show: the Powers panel with the Yoinkboard icon, then its tools.* Caption: **MCP server + Kiro Power**
> "And then I thought: wait. If Kiro helped me build Yoinkboard… **why can't Kiro use it?** So I built an **MCP server** and a **Kiro Power**."

## 7. Kiro uses your phone (2:24–2:49)
*Kiro chat full screen, filmed phone overlay bottom-left.*
*Type: "Fix the error I'm about to screenshot on my phone." Kiro waits and asks for approval; click Allow. Screenshot the prepared error on the phone. The laptop notice says "Kiro read a screenshot from phone 1". Kiro quotes the error, opens the file and fixes it. Show the diff, then the test going green.*

> "Watch. I screenshot the error on my phone… and **Kiro's got it**. It asks me first, secrets are still filtered, and from a screenshot to a **passing test**, I never typed the error once."

## 8. Close (2:49–2:57)
*Real camera: screenshot on the phone, paste on the laptop.*

> "Copy on your phone. Use it on your laptop. **Yoinkboard**, built with Kiro!"

*End card: logo, repo URL, MIT, "Built with Kiro for Kiroween 2026".*

---

## Accuracy notes
- Cold open: say "one shortcut, it's pasted", not "it's already in my clipboard". Pull mode is the default.
- Links: copying from YouTube's Share → Copy link sends automatically only with power mode on. Grant log access before recording.
- **Several phones:** pinned numbers for up to 9 phones are built and covered by property tests and fake-phone runs, but only one real phone is paired. If you pair a second phone (for example the filming phone) before recording, show it in the Phones tab. Otherwise, say the line over the shortcuts list and **don't show a second phone that isn't real**.
- "Summarise the page": works with OpenRouter (web search). Don't show it with Ollama.
- "Can't read the clipboard in the background": true since Android 10. Don't explain power mode in the video.
- "Thousands of random inputs": CI runs 2000 runs per property.
- "It actually caught it once": guard-user-data blocked a real read on 2026-11-26 (docs/KIRO_USAGE.md).
- "27 attacks… two test gaps": `evals/rogue/findings-*`.
- "5 specs → 124 tests": current counts. Update the caption if they change.
- "Local model with Ollama": not yet run against a real Ollama install. Press **Test** once before you say it.

## If you run long (cut in this order)
1. The custom agent beat (−7 s). Keep its caption over the hooks shot.
2. The website half of scene 2 (−7 s).
3. The steering beat, cut to its caption only (−9 s).
4. Never cut scene 7.

## Prep checklist
- Prepared bug for scene 7: a small, real failing test whose error you show on the phone.
- A YouTube video for scene 2 that is yours or clearly fine to show, plus a long website link (a docs page works well).
- Kiro screens staged in recording order.
- Phone: Do Not Disturb, full brightness, power mode on with log access granted. Laptop: notifications silenced, default browser signed out of anything personal, 125–150 % zoom.
- Filmed phone overlay bottom-left (the popup opens bottom-right). Clap at the start to sync the recordings.
