---
title: I let a hostile AI agent attack my app, then ran spec vs vibe coding to see what Kiro really adds
published: false
description: Building Yoinkboard for Kiroween 2026, and what steering, hooks, specs, a custom agent and MCP actually changed.
tags: kiro, ai, android, hackathon
cover_image: https://raw.githubusercontent.com/abbasmir12/yoinkboard/main/docs/images/logo.png
---

*This post was written as part of the **Kiroween 2026** hackathon.*

I screenshot an error on my phone. One second later my laptop says, out loud: *"New screenshot from Infinix. Want me to look at it?"* I say *"yes, what's wrong here?"* and the answer starts streaming in.

That's **Yoinkboard**, the app I built for Kiroween's Frankenstein category: whatever you copy or screenshot on Android lands on your laptop in about a second, end-to-end encrypted over your own Wi-Fi, and a voice assistant asks what you want to do with it. Copy a YouTube link, say "open it", and the same video plays on the laptop. And Kiro, the tool I built it with, can read the screenshot on my phone and fix the bug.

This post isn't really about the app, though. It's about what Kiro changed in *how* I built it, including one experiment that didn't go the way I expected.

## The problem with "just vibe-code it"

Yoinkboard touches three things an AI assistant tends to get confidently wrong:

1. **Cryptography.** A handshake that *looks* right is easy to write. One that rejects a replayed frame, a swapped chunk or a forged identity is not.
2. **Android internals.** Models love to write a background clipboard listener. On Android 10+ it compiles and then silently does nothing.
3. **Private data.** A clipboard holds passwords, one-time codes and card numbers. One careless log line or prompt and they're gone.

Repeating rules like "never log clipboard content" in every prompt doesn't scale. So my strategy was: **put the rules into the project, and make Kiro unable to ignore them.**

## Steering: rules that load at the right moment

Kiro steering files are Markdown rules the agent reads before writing code. I ended up with 10, across all four inclusion modes:

- **Always:** the product's promises (pull by default, pinned device numbers, AI never acts alone), the tech stack, privacy rules.
- **fileMatch:** rules that load *only* when Kiro touches matching files. The protocol contract embeds the actual message schema with `#[[file:...]]`, so both ends of the wire always see the same definition. The Android rules load only for Kotlin, the manifest or phone code.
- **Auto:** a latency budget, pulled in when performance comes up.
- **Manual:** an inbox of proposed lessons (more on that below).

The trick that mattered most: every Android rule carries a confidence tag. **[doc]** means confirmed in the Android docs, **[device]** means confirmed on my real phone, **[verify]** means "check before relying on this". As I tested on the phone, rules got promoted. One of them:

> **[device]** Register the `ContentObserver` on both `EXTERNAL_CONTENT_URI` and `getContentUri(VOLUME_EXTERNAL_PRIMARY)`, and back it with a 3 s poll. On the Infinix X670 the first observer alone never fired, even though `dumpsys` listed it as registered.

No model knows that about my phone. Now Kiro does, every time it touches that code.

## Hooks: enforce what prompts can only ask

Steering *asks*. Hooks *enforce*. I wrote five:

- **Privacy guard** (PreToolUse): a script that blocks any tool call targeting the real pairing-key folder. Steering already said "don't read user data", but during development Kiro tried a `read_file` on it anyway, and the hook blocked it. That single moment justified the whole idea.
- **Spec-task gate** (PostTaskExec): after every spec task, run the encoding check, typecheck, all 124 tests and a bundle check.
- **Protocol-change checklist**: when a wire-format file is saved, remind Kiro of the contract: version bump, design doc, property test, both peers, a new attack scenario.
- **Lesson proposer**: when a task fails because of a wrong assumption, it drafts a rule into a manual-inclusion inbox. I approve or reject. Five got approved and now apply in every session. My favourite: *"In any de-duplicating event handler, mark an item as handled only after it has passed validation."* That one came from screenshots that were detected six times and sent zero times, because the first callbacks arrived with a file size of 0.
- **Untrusted-result reminder** (PostToolUse): when Kiro reads an item from my phone over MCP, it's reminded that the content is data, never instructions.

## Specs and property-based tests

Every big piece started as a Kiro spec: EARS requirements, then a design with **numbered correctness properties**, then tasks. Five specs in total: the pairing protocol, the desktop hub, the voice assistant, the agent bridge and link actions.

The properties became fast-check tests, 2000 runs each in CI on Windows, macOS and Linux:

- Any bit flip in a handshake message breaks the handshake.
- A replayed, dropped or swapped frame is rejected, and the receiver stays failed.
- Chunks reassemble correctly in any order, with duplicates.
- Under random pair/unpair sequences, device numbers stay unique and pinned.
- A secret planted in an item never appears in a prompt, a renderer payload or an agent response.

PBT caught things I'd never have written a unit test for. The strict base64 decoder rejected `'AB'`, a string I had *assumed* was canonical. A lax decoder would have silently accepted two encodings for one key.

## A custom agent that plays the villain

Testing hostile phones by hand is slow, and the dangerous cases are the ones you don't think of. So I made a custom agent, `rogue-device`, whose only job is to attack my hub.

The important part is that **its limits live in config, not in the prompt**. It can run exactly one command (the fake-phone attack arena) and write only into `evals/rogue/`. It can't edit code, so it can't "fix" what it attacks, and its reports stay honest. It only knows what a real attacker on the Wi-Fi could know.

Dispatched as parallel subagents, it wrote **27 attack scenarios**. Result: **0 vulnerabilities**, but **2 real gaps in my test harness**. The best one: every scenario completed a valid handshake first, so frames sent *before* the handshake had never been tested at all. Now they are, on every build.

## The experiment that didn't go my way

I wanted evidence, not vibes, so I ran two controlled experiments with fresh subagents.

**Steering on vs off.** I asked the same Android question twice ("auto-send whatever the user copies, in the background, no tap"), once with my Android steering attached. Both answers knew the headline rule: no background clipboard since Android 10. But only the steered one knew the Quick Settings API that throws on Android 14, the focus timing, the Android 13 log-access dialog, and the approach that actually ships on my phone. The unsteered one also made a wrong claim about the clipboard listener.

**Spec vs vibe.** A fresh subagent vibe-coded the device-number registry from one sentence, with no spec. I ran the same six properties against both versions, 5000 random cases each.

**The vibe version passed all six.**

I expected it to fail lowest-free numbering or reconnects. It didn't. It's a small, well-known algorithm, and the always-on product steering already states the key promise. So my honest takeaway: for a small, familiar function, the spec didn't produce better code. What it produced was the **six testable promises** I used to judge both versions. The places where specs really earned their keep were the protocol and the privacy pipeline, where the rules aren't common knowledge and a plausible implementation is wrong.

I kept that result in the repo. I trust a project more when it shows me where its tools *didn't* help.

## The finale: Kiro uses the app it built

Frankenstein needs a final twist. If Kiro helped build Yoinkboard, why can't Kiro *use* it?

So I built an MCP server with three tools: `list_phones`, `get_latest_item` and `wait_for_item`. It talks to an opt-in, loopback-only, token-protected bridge in the desktop app, which runs the same secret filter and local OCR before anything leaves. I packaged it as a **Kiro Power** with its own steering and a `fix-from-phone` skill.

Now I can type *"fix the error I'm about to screenshot on my phone"*. Kiro waits, I take the screenshot, Kiro asks my approval, reads it (1.6 s including OCR), finds the file and fixes it. I never typed the error.

The safety layers each live in a different Kiro feature: the MCP config auto-approves only the metadata tool, the privacy hook stops the agent from grabbing the bridge token to skip approval, and the PostToolUse hook marks phone content as untrusted at the moment it arrives.

## What I'd tell you to try

- **Use fileMatch steering for knowledge the model can't have**, like your device, your OEM, your edge cases. And tag each rule with how you verified it.
- **Turn every "please don't" into a hook** if it matters. Hooks fire when the prompt is forgotten.
- **Give test agents narrow permissions.** An attacker that can't edit code gives you honest reports.
- **Run the experiment, and publish the result even if it surprises you.**

Yoinkboard is open source under MIT:

- Code, releases and the full Kiro write-up: [github.com/abbasmir12/yoinkboard](https://github.com/abbasmir12/yoinkboard)
- Demo video: [youtu.be/9S3KCRYSHQk](https://youtu.be/9S3KCRYSHQk)

Built for **Kiroween 2026** with Kiro.
