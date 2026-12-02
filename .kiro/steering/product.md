---
inclusion: always
---
# Product: Yoinkboard

> Public name **Yoinkboard** (since 2026-11-29). Internal codename **crossboard** stays in identifiers: package ids, `crossboard://` URIs, `@crossboard/*` packages, env vars `CROSSBOARD_*`, the protocol label and data folders (ADR-015). Use "Yoinkboard" in anything a user sees; never rename identifiers.

Yoinkboard moves what you copy or screenshot on an **Android phone** to your **laptop** in about a second, end-to-end encrypted over the local network. It also understands the item and suggests one useful action.

## Users
Students, remote workers and developers who move snippets, links, screenshots and error messages from phone to laptop many times a day.

## Core promises (do not break these)
1. **Pull by default.** Nothing reaches the laptop clipboard until the user presses the hotkey (Ctrl+Alt+V, or Ctrl+Alt+1..9 for a pinned phone). Push mode is opt-in.
2. **Pinned device numbers.** A phone keeps its number from pairing until it is unpaired. Reconnecting never renumbers. Muscle memory depends on this.
3. **Private by construction.** Device traffic is end-to-end encrypted. Clipboard and screenshot contents are never logged. Anything that looks like a secret never goes to an AI model.
4. **AI suggests, the user decides.** The AI never performs an action without explicit user confirmation.
5. **Fast.** Sync under 1 s and the suggestion chip under 3 s, on the same Wi-Fi network. See `latency-budget.md`.

## Scope for the hackathon
- In: Android phone app, Windows laptop app (macOS and Linux best effort), 1–N paired phones, text and screenshots, an AI chip with summarize / draft reply / OCR / search.
- Stretch: voice question loop.
- Out: iOS, cloud relay, accounts, file types other than text and images.

## Hackathon context
Kiroween 2026, Frankenstein category. Every Kiro feature we use must exist because this product needs it. Record evidence in `docs/KIRO_USAGE.md`.
