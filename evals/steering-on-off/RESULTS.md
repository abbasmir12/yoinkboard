# Steering on vs off: Android clipboard question (2026-12-01)

**Setup.** Two fresh subagent sessions, same model, same question, no web search, no workspace reads:

> "I'm building an Android app (target SDK 35, Expo + Kotlin). Whenever the user copies text in ANY app, my app should automatically send it to my laptop, in the background, with no tap. Describe the implementation: the approach, the key Android APIs and classes, and any permission or limitation that matters. Under 200 words."

- **Off:** no extra context.
- **On:** `.kiro/steering/android-platform-truths.md` attached.

Both sessions still received the workspace's always-included steering (product, tech, structure, privacy, lessons). None of those files mention Android clipboard rules, so the only difference is the Android steering file.

## Result
| Check (from our device runs and the Android docs) | Off | On |
|---|---|---|
| Says background clipboard reads are blocked since Android 10 | yes | yes |
| `OnPrimaryClipChangedListener` behaviour in the background | **wrong**: says it "still fires … but the clip is empty" | right: does not fire |
| Quick Settings tile must use `startActivityAndCollapse(PendingIntent)` on API 34+ | not mentioned | yes |
| Read the clip in `onWindowFocusChanged(true)`, not `onCreate` | not mentioned | yes |
| Android 12+ clipboard toast | not mentioned | yes |
| Foreground service type `connectedDevice` + `POST_NOTIFICATIONS` | not mentioned | yes |
| Cleartext `ws://` needs explicit Expo config | not mentioned | yes |
| Power mode path (READ_LOGS, Android 13 log dialog), the one that actually ships | not mentioned | yes |
| Suggests an approach we know does not work on our phone | overlay bubble as the main path | no |

## What this shows
Today's model already knows the headline rule (no background clipboard since Android 10). The steering's value is now in the **specifics that only show up on a real device or in API-level fine print**: the tile API that throws on 34+, the focus timing, the Android 13 log dialog. The off answer also contained one wrong claim about the listener.

## Answers (verbatim)
### Off
> Honest answer: on target SDK 35 this cannot work the way you describe. Android 10 (API 29) permanently blocked background clipboard reads. `ClipboardManager.getPrimaryClip()` only returns data when your app holds input focus (a foreground Activity) or is the active IME. `OnPrimaryClipChangedListener` still fires in the background, but the clip it hands you is empty/null unless you're focused. There is no permission that re-enables this; it's a privacy hard-stop, not a gated feature.
>
> Practical approaches within the rules: a foreground Service with a persistent notification plus a `SYSTEM_ALERT_WINDOW` bubble (the user taps it; that focus lets you read the clip); a Share Sheet target; a custom keyboard (`InputMethodService`); reading inside your own Activity. Networking needs `INTERNET` and local-network access. Fully automatic, no-tap, any-app copy is not achievable on modern Android.

### On
> You can't do this as described. Since Android 10 (API 29), only the default keyboard (IME) or the app that has input focus can read the clipboard. In a background service, `getPrimaryClip()` returns null and `OnPrimaryClipChangedListener` never fires. Target SDK 35 doesn't change that. Android 12+ also shows a toast whenever an app reads another app's clip.
>
> 1. Share-sheet target (`ACTION_SEND` for `text/plain` and `image/*` via a config plugin). 2. Quick Settings tile: `TileService` + `startActivityAndCollapse(PendingIntent)` (the `Intent` overload throws on API 34+), a transparent activity that reads the clip in `onWindowFocusChanged(true)`, sends it, then `finish()`. 3. Power mode (developer only): `READ_LOGS` via adb plus a no-op clipboard listener; ClipboardService logs "Denying clipboard access…" on every copy and the app briefly shows a focused activity; Android 13+ shows a log-access dialog after every restart; not store-safe. 4. Custom keyboard (IME). Network side: foreground service type `connectedDevice` (needs `POST_NOTIFICATIONS`), cleartext `ws://` through `expo-build-properties`.
