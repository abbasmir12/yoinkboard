# Implementation Plan: Voice-first AI assistant

- [x] 1. `packages/ai`: config, client (JSON + SSE stream), prompts with data wrapping
- [x] 2. Secret filter + properties S1–S4
- [x] 3. Decision request/parse/fallback + V1, V2
- [x] 4. Assistant state machine + A1, A2
- [x] 5. ML worker (Whisper base.en + tesseract), manager with warm-up
- [x] 6. Desktop orchestrator: item → popup → TTS → listen → STT → decide → gate → stream answer → chat
- [x] 7. Popup UI (prompt, listening meter + countdown, thinking, streamed answer, chat input, mic)
- [x] 8. Settings: voice + AI toggles; mic permission limited to the popup
- [x] 9. Measure on device: item → popup, speech end → decision, first token; record in DEVLOG (popup 4.7–10 ms, decision 1.1–3.2 s, first token 3.9 s with web search; DEVLOG 2026-12-01)
- [x] 10. Checkpoint: verify, docs, commit
