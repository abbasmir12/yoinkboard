# Implementation Plan: Voice-first AI assistant

- [ ] 1. `packages/ai`: config, client (JSON + SSE stream), prompts with data wrapping
- [ ] 2. Secret filter + properties S1–S4
- [ ] 3. Decision request/parse/fallback + V1, V2
- [ ] 4. Assistant state machine + A1, A2
- [ ] 5. ML worker (Whisper base.en + tesseract), manager with warm-up
- [ ] 6. Desktop orchestrator: item → popup → TTS → listen → STT → decide → gate → stream answer → chat
- [ ] 7. Popup UI (prompt, listening meter + countdown, thinking, streamed answer, chat input, mic)
- [ ] 8. Settings: voice + AI toggles; mic permission limited to the popup
- [ ] 9. Measure on device: item → popup, speech end → decision, first token; record in DEVLOG
- [ ] 10. Checkpoint: verify, docs, commit
