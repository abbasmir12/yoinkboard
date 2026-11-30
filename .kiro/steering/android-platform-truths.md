---
inclusion: fileMatch
fileMatchPattern: ["apps/phone/modules/**", "apps/phone/plugins/**", "apps/phone/app.json", "apps/phone/app.config.*", "**/AndroidManifest.xml", "**/*.kt"]
---
# Android platform truths

Models often write Android code that compiles and then silently does nothing on modern Android. These rules override anything remembered. Each rule has a confidence level: **[doc]** means confirmed in the Android docs, **[device]** means confirmed on our test phone, **[verify]** means believed true but not yet confirmed. Promote rules to [device] in this file as we confirm them.

## Clipboard
- **[device]** Android 13+ adds a system dialog, "Allow <app> to access all device logs?", the first time the app runs `logcat` in each process lifetime. It appears even when `READ_LOGS` was granted via adb, so after every app restart or reinstall the user must tap "Allow one-time access" for power mode. The UI must explain this; a dismissed dialog means no signal and no auto-send. (Infinix X670, 2026-11-29)
- **[device]** Power mode works on the Infinix X670: with `READ_LOGS` (adb grant) and a registered no-op `OnPrimaryClipChangedListener`, ClipboardService logs `Denying clipboard access to dev.crossboard.phone` on every copy. `ClipReaderActivity` then reads the clip when it gains focus. See ADR-013.
- **[doc]** Since Android 10 (API 29), only the default IME or the app that currently has **input focus** can read the clipboard. `ClipboardManager.getPrimaryClip()` from a background service returns null, and `OnPrimaryClipChangedListener` does not fire for background apps. **Never** design around background clipboard monitoring.
- **[doc]** Android 12+ shows a toast when an app reads clipboard content that another app put there. This is expected; mention it in onboarding.
- **[doc]** Android 13+ lets apps mark clips as sensitive with `ClipDescription.EXTRA_IS_SENSITIVE` (API 33+). If set, do not send the clip to AI, and show it as sensitive.
- Our capture paths (ADR-003):
  1. **Share-sheet target.** An `ACTION_SEND` intent filter for `text/plain` and `image/*`. No clipboard read is needed.
  2. **Quick Settings tile.** The tile launches a transparent, no-animation activity that reads the clip once it has window focus (in `onWindowFocusChanged(true)`, not in `onCreate`), sends it, then `finish()`es.
     - **[doc]** On API 34+ the tile must use `startActivityAndCollapse(PendingIntent)`. The `Intent` overload is deprecated and throws when targeting 34+.
  3. **In-app button.** Reads the clip while the app is in the foreground.

## Screenshots
- **[device]** Register the `ContentObserver` on **both** `MediaStore.Images.Media.EXTERNAL_CONTENT_URI` and `getContentUri(VOLUME_EXTERNAL_PRIMARY)`, and back it with a cheap 3 s poll. On the Infinix X670 the `external` observer alone never fired, even though `dumpsys content` listed it as registered. (DEVLOG 2026-11-29)
- **[doc]** New media rows may first appear with `IS_PENDING = 1`. Only read the file after `IS_PENDING = 0`. Observers can fire several times for one image, so de-duplicate by `_ID`.
- **[device]** Right after `IS_PENDING` flips to 0, `SIZE` can still be 0. Only mark an `_ID` as seen **after** it passes validation, otherwise the first premature callback swallows the screenshot. (Infinix X670, 6 callbacks per screenshot.)
- **[device]** Identify screenshots by `RELATIVE_PATH` matching `/screenshot/i` (**singular, case-insensitive**), not the literal `Screenshots/`. On our Infinix X670 (Android 13, XOS 13) MediaStore rows use `RELATIVE_PATH = Pictures/Screenshot/` and names like `Screenshot_20261127-172913.jpg` (**JPEG, not PNG**), even though both `/sdcard/Pictures/Screenshots` and `/sdcard/Screenshots` directories exist. Other OEMs use `Pictures/Screenshots/` or `DCIM/Screenshots/`. Do not rely on the file-name prefix alone. (DEVLOG 2026-11-27)
- **[doc]** API 33+ needs the `READ_MEDIA_IMAGES` runtime permission. API 34+ users can grant "selected photos only" (`READ_MEDIA_VISUAL_USER_SELECTED`), which hides new screenshots. Detect this and ask for full access.
- **[doc]** `registerScreenCaptureCallback` (API 34) only reports screenshots of *our own* visible activity. It is useless for this feature.

## Foreground service
- **[doc]** Targeting API 34+ requires a declared `foregroundServiceType` and the matching `FOREGROUND_SERVICE_<TYPE>` permission.
- **[verify]** Candidate type: `connectedDevice` (we hold a live connection to the laptop). It requires one of a list of prerequisite permissions; `CHANGE_WIFI_MULTICAST_STATE` (needed for mDNS anyway) should qualify. Confirm against the current FGS type table before shipping.
- **[doc]** The `POST_NOTIFICATIONS` runtime permission is needed on API 33+ for the service notification to show.
- **[verify]** OEM battery managers (Samsung, Xiaomi, Oppo) kill foreground services. Onboarding asks for "ignore battery optimisations".

## Networking
- **[doc]** Cleartext traffic (`ws://`) is blocked by default since Android 9. Our payload is end-to-end encrypted at the application layer, so plain `ws://` on the LAN is acceptable. It must be allowed explicitly via Expo config (`expo-build-properties` → `android.usesCleartextTraffic`, or a network security config scoped to private ranges). Never hand-edit `android/`.
- **[doc]** For mDNS / DNS-SD discovery on the phone, use the platform `NsdManager`, not a JS multicast library. Receiving multicast needs a `WifiManager.MulticastLock`.
- **[verify]** Newer Android versions are adding a local-network access permission. Check whether our target SDK needs it.

## Expo specifics
- `android/` is generated (CNG). Configure native behaviour through `app.json` and config plugins in `apps/phone/plugins/`.
- Native code lives in a local Expo module (`apps/phone/modules/crossboard-native`, Kotlin, Expo Modules API).
- Native modules need a dev build (`npx expo run:android`), not Expo Go.
