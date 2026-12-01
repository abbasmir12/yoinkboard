---
inclusion: always
---
# Lessons (approved)

Rules learned from real failures in this project. Each one links to the DEVLOG entry that produced it. Proposed rules go to `lessons-proposed.md` first, and only the user approves them. L-001 to L-005 were approved by the user on 2026-12-01 (moved here by the agent at the user's request).

<!-- Format:
- **L-001** (YYYY-MM-DD, DEVLOG: <entry title>) Rule in one sentence. Why: one sentence.
-->

- **L-001** (2026-11-28, DEVLOG: First real-device run; was P-001) After changing permissions or config plugins in `apps/phone/app.json`, run `npx expo prebuild` and check the generated AndroidManifest for `tools:node="remove"`; never set a plugin's permission option to `false` when another module needs that permission. Why: `expo-image-picker` `cameraPermission: false` stripped CAMERA for the whole app, so the QR scanner silently got no prompt.
- **L-002** (2026-11-28, DEVLOG: First real-device run; was P-002) On Windows, Android builds need `LongPathsEnabled=1` and CMake 3.31+ via `cmake.dir` in `android/local.properties` (rewrite it after every prebuild). Why: CMake object paths reached 334 characters, over MAX_PATH, and the build failed with "No such file or directory".
- **L-003** (2026-11-28, DEVLOG: Desktop tray app; was P-003) In fast-check properties, use a block body `(x) => { expect(...); }` and never return the result of `expect`. Why: fast-check treats a returned non-boolean value as a failed property, even when the assertion held.
- **L-004** (2026-11-29, DEVLOG: Automatic sending works on the real phone; was P-004) In any de-duplicating event handler, mark an item as handled only after it has passed validation and been processed. Why: screenshot rows were marked seen while `SIZE` was still 0, so every later callback for them was skipped.
- **L-005** (2026-11-30, DEVLOG: Incoming tray, design pass on both apps, encoding guard; was P-005) Edit source files only with the file-edit tools or Node scripts, never with PowerShell `Set-Content` or `.Replace()`. Why: Windows PowerShell 5 writes cp1252 and a non-matching replace reports success; `scripts/check-encoding.mjs` in verify now enforces UTF-8.
