# Requirements: Link actions (open or summarise a copied link)
## Introduction
A common reason to move something from phone to laptop is a link: "I want this exact YouTube video on my PC." Today that means searching for it again. With link actions, copying a link on the phone makes the laptop recognise it instantly and offer to open it in the default browser, or summarise it, by button or by voice.

## Glossary
- **Link item:** copied text that is a single http(s) URL, or a short message (≤ 300 characters) containing exactly one URL.
- **Link popup:** the assistant popup in link mode, with Open / Summarise / Speak / Not now.

---
## Requirement 1: Detection (local, no AI)
1. WHEN a text item arrives THE app SHALL classify it locally as a YouTube video, another website, or not a link, without any model call.
2. YouTube links (watch, youtu.be, Shorts, live, embed, m.youtube) SHALL be normalised to one canonical URL, keeping the start time (`t=`).
3. Tracking parameters (utm_*, si, fbclid, gclid and similar) SHALL be removed before opening.
4. Only http and https SHALL ever be recognised. URLs with credentials (`user@host`) SHALL NOT be recognised.
5. Hosts SHALL be shown in ASCII. A host with an IDN label (xn--) SHALL show a look-alike warning.

## Requirement 2: The popup
1. WHEN a link item arrives THE popup SHALL show the site, the URL, the start time if any, and ask out loud (for YouTube) "You copied a YouTube video on <phone>. Want me to open it here?"
2. THE link popup SHALL appear even when the AI assistant is turned off. Opening needs no AI.
3. The item SHALL stay pasteable with Ctrl+Alt+V whatever the user does.

## Requirement 3: Opening
1. THE app SHALL open a link only after the user clicks Open or the decision model returns `open` for the user's spoken reply.
2. THE app SHALL open only the URL detected locally from the item, re-validated right before opening, in the default browser. A URL produced by a model SHALL never be opened.
3. The decision model SHALL receive only that the item is a YouTube or website link, never the URL or host (ai-pipeline steering).
4. For a link, a spoken plain "yes" SHALL mean open.

## Requirement 4: Summarising
1. Summarise SHALL be offered only when AI is enabled and the provider supports web search (OpenRouter `openrouter:web_search` server tool). The laptop SHALL NOT fetch the page itself.
2. A link whose parameters or path look like a credential (token, code, reset, auth, signature…) SHALL NOT be sent to any model; the popup SHALL say so and still offer Open.
3. The secret filter SHALL run on the link before summarising, like any other item.
4. Logs SHALL record the link kind and the trigger (click or voice) only, never the URL or host.
