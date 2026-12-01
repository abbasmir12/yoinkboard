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

## 3. Privacy (0:45–0:58)
*Filmed phone overlay (bottom-left): copy a fake API key. The popup says: "This looks like it contains an API key, so it stays on this laptop."*

> "And it's private by design. Speech and OCR run on the laptop, and if it looks like a password or a key, **it never reaches the AI.**"

## 4. How Kiro built it (0:58–2:12)
*Screen recording of Kiro throughout, showing the real file or output with a caption.*

**Bridge (0:58):**
> "Now, this thing touches crypto, Android internals and your private data, so I **couldn't just vibe-code it**. Kiro let me build the rules right into the project."

**Steering (1:03–1:13).** *`.kiro/steering/`, then `android-platform-truths.md` with its [device] tags.* Caption: **Steering: 10 files, all 4 inclusion modes**
> "AI models still think Android apps can read your clipboard in the background. They can't, not since Android 10. My steering files correct that the moment Kiro touches Android code."

**Specs and property tests (1:13–1:27).** *`.kiro/specs/` (4 folders), an EARS requirement, the property table, `verify` going green.* Caption: **4 specs → 114 tests, most of them property-based**
> "Every big piece started as a spec. Kiro turned the requirements into correctness properties, and they get hammered with **thousands of random inputs**: tampered messages, replays, wrong keys."

**Hooks (1:27–1:43).** *Hooks panel, then the real block message "Blocked by Yoinkboard privacy guard…".* Caption: **Hooks enforce what prompts can only ask**
> "Hooks make the rules stick. One **blocks Kiro from reading my real pairing keys**, and it actually fired! Another runs every test after each task. And when a wrong assumption broke something, a hook proposed a lesson. Five are approved, and Kiro follows them in every session now."

**Custom agent (1:43–1:57).** *`.kiro/agents/rogue-device.md` permissions, then the arena run.* Caption: **Custom agent: 27 attacks, 0 vulnerabilities, 2 test gaps found**
> "I even built a custom agent that plays a **hostile phone**. It can attack, but it can't touch the code. It wrote 27 attacks, found no vulnerabilities, but exposed two blind spots in my tests, and those attacks now run on every build."

**Bridge to the finale (1:57–2:12):**
> "And then I thought: wait. If Kiro helped build Yoinkboard, **why can't Kiro use it?**"
*Powers panel with the Yoinkboard icon.* Caption: **MCP server + custom Kiro Power**
> "So I built an MCP server and a **Yoinkboard Power** for Kiro."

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
