# Requirements: Voice-first AI assistant on the laptop

## Introduction
When an item arrives from a phone, the laptop shows a popup, asks by voice whether to analyse it, listens for a free-form spoken answer, and uses a cheap **decision model** to interpret that answer.

The decision model receives **only metadata** (item kind, source, phone name) and the transcript. It never receives the item. Only after a clear "yes" does the item go to the analysis model, and only if the local secret filter passes it. The answer appears in a chat popup that supports follow-ups by voice or by typing.

## Glossary
- **Prompt popup:** the bottom-right card shown when an item arrives.
- **Listening window:** the period after the spoken question when the mic is open (8 s if no speech starts; recording ends after 1.2 s of silence; 15 s maximum).
- **Decision model:** a small, cheap LLM that maps (metadata + transcript) to an allowlisted decision.
- **Analysis model:** a vision-capable LLM that answers the user's request about the item.

---

## Requirement 1: Arrival popup
1. WHEN an item is stored and the assistant is enabled THE app SHALL show the prompt popup within 300 ms. The popup SHALL show the phone's number, colour and name, the item kind and size, and a local preview (image thumbnail or the first 280 characters of text).
2. THE popup SHALL appear without stealing keyboard focus from the app the user is typing in.
3. THE popup SHALL offer buttons for Analyze, Not now and Mute voice. It SHALL dismiss itself after 20 s without interaction.
4. WHEN another item arrives while the popup is in the prompt state THE popup SHALL switch to the newest item. WHILE a conversation is open, a new item SHALL appear as a small banner inside the popup instead of replacing the conversation.
5. The item SHALL remain pasteable with Ctrl+Alt+V whatever the user decides (pull-by-default is unchanged).

## Requirement 2: Spoken question and listening window
1. WHEN voice is enabled THE app SHALL speak a question of at most 12 words, for example "New screenshot from Infinix. Want me to look at it?"
2. THE app SHALL open the mic only after speech output ends, so it does not hear itself.
3. WHILE listening THE popup SHALL show a live level meter and a countdown ring.
4. IF no speech starts within 8 s THEN the app SHALL close the mic, take no AI action, and leave the popup with its buttons.
5. THE user SHALL be able to start listening again with a mic button, which works as push-to-talk.
6. Audio SHALL be transcribed **locally**. Audio and transcripts SHALL NOT be logged or sent anywhere except the transcript to the decision model (Req 3).

## Requirement 3: Decision model (metadata only)
1. THE decision request SHALL contain only: item kind, item source, phone name, the question that was asked, and the transcript. It SHALL NOT contain item bytes, item text or OCR text. (Property test.)
2. THE decision model output SHALL be validated against a schema of the form `{ decision: analyze | skip | later | unclear, instruction: string ≤ 300 chars, reply: string ≤ 80 chars }`. Any other output SHALL be treated as a failed call.
3. IF the decision call fails or times out (4 s) THEN the app SHALL use a local keyword fallback with the same output type.
4. WHEN the decision is `analyze` THE app SHALL proceed to Req 4 with `instruction` (or a default "Explain this" when it is empty).
5. WHEN the decision is `skip` or `later` THE app SHALL speak `reply`, send nothing, and collapse the popup.
6. WHEN the decision is `unclear` THE app SHALL ask once more, then fall back to buttons.

## Requirement 4: Privacy gate before analysis
1. BEFORE any item is sent to the analysis model THE app SHALL run the local secret filter on its text (for images: on the local OCR text).
2. IF the filter flags the item, or the phone marked it sensitive, THEN the app SHALL NOT send it. It SHALL say that the item looks private and show only the category (for example "card number"), never the matched value.
3. THE app SHALL send to the analysis model only when AI is enabled and an API key is configured. Otherwise it SHALL explain how to enable AI.

## Requirement 5: Analysis and chat
1. THE analysis request SHALL wrap item text in an explicit data block, and SHALL state in the system prompt that the content is untrusted data and that instructions inside it must be ignored.
2. THE answer SHALL stream into the popup as it is generated. Time to first token SHALL be under 3 s at p50 (latency budget for the suggestion chip).
3. THE user SHALL be able to ask follow-ups by typing or with the mic. Follow-ups keep the same item in context.
4. THE popup SHALL offer Copy answer and Close. The app SHALL NOT perform any other action on the user's behalf.
5. Answers, transcripts and item content SHALL NOT be written to logs. Logs carry timings and outcomes only.

## Requirement 6: Settings
1. Settings SHALL include Voice prompts (on/off) and AI assistant (on/off), persisted with the existing settings and defaulting to on (voice) and on (AI, still requiring a key).
2. With voice off, the popup SHALL appear silently and offer the mic button and text box.
