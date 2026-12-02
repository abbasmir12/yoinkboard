---
title: My phone screenshots now talk to my laptop. Kiro built it, then started using it.
published: false
description: Building Yoinkboard for Kiroween 2026, and the Kiro tricks that actually mattered.
tags: kiro, ai, android, hackathon
cover_image: https://raw.githubusercontent.com/abbasmir12/yoinkboard/main/docs/images/logo.png
---

*Written as part of the Kiroween 2026 hackathon.*

I take a screenshot on my phone. A second later my laptop goes:

> *"New screenshot from Infinix. Want me to look at it?"*

I say "yeah, what's wrong here?" and it starts explaining.

That's **Yoinkboard**. Copy or screenshot anything on Android, it lands on my laptop, encrypted, over my own Wi-Fi. Copy a YouTube link, say "open it", and it plays on the laptop. I built it in a week with Kiro, and honestly the interesting part is *how*.

---

## The catch

> This app does crypto, Android internals and clipboard data.
>> Clipboards hold passwords, OTPs, card numbers.
>>> One sloppy log line and that's leaked.

I couldn't vibe-code this. So I stopped writing rules in prompts and put them in the project instead.

---

## Steering

> Rule files Kiro reads before it writes code.
>> The Android ones load **only** when Kiro touches Android code.
>>> Every rule is tagged: **[doc]**, **[device]** or **[verify]**.
>>>> **[device]** means I confirmed it on my actual phone.

Example: on my Infinix, the screenshot observer registered fine and *never fired*. No model knows that. Now Kiro does, every single time.

---

## Hooks

> Steering asks. Hooks enforce.

> **Privacy guard**
>> Blocks Kiro from reading my real encryption keys.
>>> It actually fired once. Kiro tried, the hook said no.

> **Test gate**
>> Every finished task runs all 124 tests.

> **Lesson proposer**
>> When a wrong assumption breaks something, it drafts a rule.
>>> I approved 5. Kiro follows them in every session now.

My favourite lesson came from screenshots that were detected six times and sent zero times. The first callbacks said the file size was 0, and my code marked them "done" anyway.

---

## Specs + property tests

> 5 specs. Requirements → design → tasks.
>> Each requirement became a property test.
>>> 2000 random runs each in CI: tampered messages, replays, wrong keys, fake links.

They caught a test value I'd *assumed* was valid base64. It wasn't.

---

## An agent that attacks me

> `rogue-device` plays a hostile phone.
>> It can attack. It **can't** edit code.
>>> So it can't quietly "fix" what it breaks.

27 attacks. 0 vulnerabilities. But it found 2 gaps in my own tests, like messages sent *before* the handshake that nothing had ever tested.

---

## The experiment I lost

I ran spec vs vibe on the device-number logic. A fresh agent wrote it from one sentence, no spec.

> I expected it to fail.
>> It passed all six property tests.
>>> 5000 random cases. Zero bugs.

So for small, familiar code, the spec didn't give me *better code*. It gave me the six tests to prove it. Specs paid off where the rules aren't common knowledge: the crypto and the privacy pipeline.

I kept that result in the repo. Feels more honest than pretending.

---

## The twist

> If Kiro built Yoinkboard...
>> why can't Kiro *use* it?

So I made an MCP server and a Kiro Power. Now I type:

> *"Fix the error I'm about to screenshot on my phone."*

Kiro waits. I snap the screenshot. Kiro asks permission, reads it (1.6 s), finds the bug, fixes it. I never typed the error.

---

## If you try Kiro

> Put device-specific knowledge in **fileMatch steering**.
>> Turn every important "please don't" into a **hook**.
>>> Give test agents **narrow permissions**.
>>>> And publish the experiment that surprised you.

Code: [github.com/abbasmir12/yoinkboard](https://github.com/abbasmir12/yoinkboard) · Demo: [youtu.be/9S3KCRYSHQk](https://youtu.be/9S3KCRYSHQk)
