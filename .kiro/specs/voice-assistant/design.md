# Design: Voice-first AI assistant

## Components
```
packages/ai/                         pure + fetch only (no Electron)
  secret-filter.ts   scanSecrets(text) → { flagged, categories[] }   (no matched values returned)
  decision.ts        buildDecisionRequest(meta, transcript) · parseDecision(json) · fallbackDecision(transcript)
  client.ts          OpenAI-compatible Chat Completions: chatJson(), chatStream() (SSE)
  prompts.ts         system prompts; wrapData()
  config.ts          AiConfig from env (base URL, key, models, enabled)
apps/desktop/
  ml-worker.mjs      child process (ELECTRON_RUN_AS_NODE): Whisper base.en (transformers.js) + tesseract OCR
  src/ml.ts          worker manager (JSON lines over stdio; restarts once)
  src/assistant.ts   orchestrator state machine, IPC with the popup, OpenRouter calls
  src/env.ts         .env loader (dev: repo root; installed: userData)
  renderer/assistant.html|js   popup: prompt → speaking → listening → thinking → answer/chat
```

## State machine (per popup session)
```
idle --item--> prompting --(tts end)--> listening --(speech end)--> transcribing --> deciding
  deciding --analyze--> gating --(filter ok)--> answering --(done)--> chatting
  deciding --skip|later--> closed       deciding --unclear (1st)--> prompting (re-ask)
  gating --flagged--> blocked           listening --8 s no speech--> waiting (buttons only)
  chatting --typed/mic follow-up--> answering
```
Pure transition function `next(state, event)` in `packages/ai/src/assistant-machine.ts`, with property tests:
- (A1) no path reaches `answering` without passing `gating` with `ok`;
- (A2) `skip` and `later` never lead to `answering`.

## Listening (renderer)
- `getUserMedia({audio:{echoCancellation, noiseSuppression}})` feeds an `AudioContext({sampleRate:16000})`, which feeds a ScriptProcessor (1024 samples, 64 ms).
- Energy VAD:
  - The first 300 ms calibrate the noise floor.
  - Speech means RMS > max(0.012, 3 × floor).
  - 300 ms of audio before speech onset is kept.
  - Recording ends after 1.2 s of silence or at 15 s.
  - If no speech starts within 8 s, the window times out.
- The PCM `Float32Array` goes to main over IPC, then to the ML worker. Audio is never stored.

## Decision call
- Model: `CROSSBOARD_AI_DECISION_MODEL`, default `google/gemini-2.5-flash-lite`.
- `temperature: 0`, max 120 tokens, a `response_format` JSON schema, and a 4 s timeout.
- The user message is built **only** from `{ kind, source, deviceName, question, transcript }`. The transcript is wrapped as data.

## Analysis call
- Model: `CROSSBOARD_AI_MODEL`, with an OpenRouter `models` fallback list. Streaming SSE.
- The system prompt states the content is untrusted and only the user's spoken or typed instruction is to be followed.
- For text items, the content goes inside `<item_content>` tags.
- For images, the content is sent as a `data:` URL `image_url` part. JPEG and PNG are passed through; WebP is converted to PNG by nativeImage.

## Secret filter (local, pure)
Categories:
- `card` (13–19 digits, Luhn-valid, separators allowed)
- `otp` (4–8 digits next to code/OTP/verification words)
- `api_key` (`sk-`, `sk-or-`, `ghp_`, `github_pat_`, `AKIA…`, `AIza…`, `xox[bp]-`)
- `private_key` (PEM `PRIVATE KEY` block)
- `jwt` (three base64url segments starting `eyJ`)
- `password` (`password|passwd|pwd|pin` followed by `:` or `=` and a value)

The filter returns categories only, never matches.

## Correctness properties
| ID | Property |
|---|---|
| S1 | Every generated Luhn-valid card (with spaces/dashes) is flagged `card` |
| S2 | Every generated key of each format is flagged `api_key`; PEM blocks are flagged `private_key` |
| S3 | Random lowercase prose (words from a fixed list) is never flagged |
| S4 | `scanSecrets` output never contains any substring of length ≥ 4 from the input |
| V1 | `buildDecisionRequest` never contains item content: a sentinel placed in item text, OCR text and bytes is absent from the serialized request |
| V2 | `parseDecision` never throws; anything accepted has an allowlisted decision and bounded strings |
| A1, A2 | The state-machine properties above |
