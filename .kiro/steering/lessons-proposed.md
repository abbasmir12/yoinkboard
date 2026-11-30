---
inclusion: manual
---
# Lessons: proposed (waiting for user approval)

Written by the "Propose lesson from failure" hook after a spec task. **Not active guidance.** The user reviews each entry. Approved entries move to `lessons.md` (or into a fileMatch steering file such as `android-platform-truths.md`). Rejected entries are deleted.

<!-- Format:
- **P-001** (YYYY-MM-DD, task: <spec>/<task id>)
  - Failure: what went wrong, in one sentence (no clipboard content).
  - Wrong assumption: the belief that caused it.
  - Proposed rule: one sentence.
  - Target file: lessons.md | android-platform-truths.md | protocol-contract.md | ...
-->

- **P-001** (2026-11-28, task: phone app / first device run)
  - Failure: "Allow camera" did nothing on the Infinix X670; the APK had no CAMERA permission, so Android had nothing to prompt for.
  - Wrong assumption: `"cameraPermission": false` in the `expo-image-picker` plugin only disables image-picker's camera feature. It actually writes `<uses-permission android.permission.CAMERA tools:node="remove"/>`, which strips CAMERA for the whole app, including `expo-camera`.
  - Proposed rule: After changing permissions or config plugins in app.json, run `npx expo prebuild` and check the generated AndroidManifest for `tools:node="remove"` before building; never set a plugin's permission option to `false` when another module needs that permission.
  - Target file: android-platform-truths.md (Expo specifics)

- **P-002** (2026-11-28, task: first Android build)
  - Failure: Gradle native (CMake/ninja) build failed twice with `mkdir/Stat ... No such file or directory`.
  - Wrong assumption: the repo path is short enough. CMake object paths embed the absolute node_modules path and reached 334 chars, over Windows MAX_PATH (260); a `subst` drive doesn't help because node_modules resolves to the real path.
  - Proposed rule: On Windows, building the Android app requires `LongPathsEnabled=1` and CMake >= 3.31 (ninja >= 1.12) via `cmake.dir` in `android/local.properties`.
  - Target file: tech.md (Commands) and README

- **P-003** (2026-11-28, task: desktop-hub/2.3; also hit on 2026-11-27 in bytes.prop.test)
  - Failure: a fast-check property failed after 1 run with "Property failed by returning false" even though the assertion held.
  - Wrong assumption: `fc.property(arb, (x) => expect(...).toBe(...))` is fine. A concise arrow returns the value of `expect(...)`; fast-check treats a returned non-`true`/`undefined` value as a failed property.
  - Proposed rule: in fast-check properties, always use a block body `(x) => { expect(...); }` and never return the result of `expect`.
  - Target file: tech.md (Tests)

- **P-004** (2026-11-29, task: auto screenshot sync)
  - Failure: screenshots were detected (6 change callbacks) but never sent.
  - Wrong assumption: a row is complete once `IS_PENDING = 0`, so it's safe to add `_ID` to the seen-set before checking it. In fact `SIZE` was still 0 on the first callbacks, the guard skipped the row, and the seen-set then blocked every later callback for it.
  - Proposed rule: in any de-duplicating event handler, record an item as handled only after it has passed validation and been processed.
  - Target file: lessons.md

- **P-005** (2026-11-29, task: assistant incoming tray)
  - Failure: two files were silently corrupted (… became an invalid byte) and one replace silently did nothing, so the tray never rendered.
  - Wrong assumption: editing files through Windows PowerShell 5 (Set-Content, .Replace on here-strings) is safe. It writes cp1252 instead of UTF-8, and a non-matching .Replace() reports success.
  - Proposed rule: edit source files only with the file-edit tools or Node scripts; never with PowerShell Set-Content. scripts/check-encoding.mjs (part of verify) enforces UTF-8.
  - Target file: tech.md (Conventions)
