# Implementation Plan: Link actions

- [x] 1. `detectLink` + L1–L4
- [x] 2. Decision `open`, link-kind metadata, fallback, `openClicked` + L5
- [x] 3. Web search in `chatStream` (OpenRouter server tool); checked live with a public URL (first token 3.9 s)
- [x] 4. Assistant: link popup (also with the assistant off), `openLink` on click or voice, summarise gate
- [x] 5. Popup link mode (Open / Summarise / mic / Not now, look-alike warning, "Opened" state) + snapshots
- [x] 6. Try it with the real phone: copy a YouTube link, open by voice; record in DEVLOG (YouTube and website both opened by voice, 2026-12-01)
- [x] 7. Checkpoint: verify, docs, commit
