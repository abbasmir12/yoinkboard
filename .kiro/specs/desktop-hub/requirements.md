# Requirements: Desktop Hub (Electron tray app)

## Introduction
The laptop side of Crossboard. It runs `HubServer` (from `@crossboard/hub-node`) inside an Electron tray app. It shows the pairing QR, lists paired phones with their pinned numbers and colours, and pastes the latest item from a phone when the user presses a global hotkey.

AI, OCR and voice are separate specs. This spec only reserves a place for the suggestion chip.

## Glossary
- **Pull mode** (default): an item waits in its phone's slot until the user presses a paste hotkey.
- **Push mode**: an item is written to the laptop clipboard as soon as it arrives (no keystroke is synthesised).
- **Paste helper**: a long-lived OS process that synthesises the paste keystroke (Ctrl+V, or Cmd+V on macOS).
- **Popup**: a small frameless window shown near the cursor for the device picker and notices.

---

## Requirement 1: Lifecycle and tray
**User story:** As a user, I want Crossboard to sit in the tray and start listening without getting in my way.

1. WHEN the app starts THE app SHALL start `HubServer` on port 47800, or on the next free port up to 47809. It SHALL load the identity key and registry from the Electron `userData` directory and show a tray icon.
2. THE tray menu SHALL offer: Pair a phone, Show devices, Push mode (checkbox), Quit.
3. WHEN the user quits THE app SHALL unregister all hotkeys, close every connection, and stop the paste helper.
4. THE app SHALL allow only one running instance (`requestSingleInstanceLock`). A second launch SHALL focus the existing window.
5. IF the registry file is corrupt THEN the app SHALL start with an empty registry and tell the user once.

## Requirement 2: Pairing window
**User story:** As a user, I want to see a QR I can scan from my phone.

1. WHEN the user chooses "Pair a phone" THE app SHALL issue a new pairing token and show the pairing URI as a QR code, together with the laptop name, the IP:port, and a countdown to expiry.
2. WHEN the token expires THE window SHALL replace the QR with a "Show new code" button. It SHALL NOT auto-refresh, because a fresh token every 2 minutes would widen the window for a photographed QR.
3. WHEN a phone pairs THE window SHALL show its name, number and colour, and invalidate the displayed QR.
4. IF the laptop has no private LAN IPv4 address THEN the window SHALL explain that both devices must be on the same Wi-Fi. It SHALL NOT show a QR that points at 127.0.0.1.

## Requirement 3: Devices window
**User story:** As a user with several phones, I want to see which phone is which and remove old ones.

1. THE devices window SHALL list paired phones in device-number order. Each row SHALL show the number, colour, name, connected/offline state, and the latest item's metadata (kind, size, age). It SHALL NOT show the item content.
2. WHEN the user unpairs a phone THE app SHALL call `HubServer.unpair` after a confirmation.
3. THE window SHALL update within 500 ms of any hub event.

## Requirement 4: Pull-mode paste hotkeys
**User story:** As a user, I want Ctrl+Alt+V to paste what I just sent from my phone into whatever app I'm typing in.

1. THE app SHALL register `Ctrl+Alt+V` (`Cmd+Alt+V` on macOS) and `Ctrl+Alt+1` … `Ctrl+Alt+9` as global shortcuts.
2. WHEN a shortcut fails to register THE app SHALL show which ones failed in the devices window. It SHALL NOT fail silently. (Electron's `globalShortcut.register` returns `false` when another app owns the key.)
3. WHEN the user presses a paste hotkey THE app SHALL resolve the target with `hub.resolvePaste` (Req 7 of protocol-pairing) and then do one of:
   - `item`: write the item to the system clipboard as text or image, then ask the paste helper to send the paste keystroke;
   - `picker`: show the popup with the candidate phones, newest first, selectable with keys 1–9 or a click;
   - `nothing`: show a short "Nothing from phone N yet" notice, and write nothing.
4. BEFORE sending the paste keystroke THE paste helper SHALL release the hotkey's modifier keys. Otherwise the target app receives Ctrl+Alt+V instead of Ctrl+V.
5. THE time from hotkey to paste keystroke SHALL be under 150 ms at p95 once the helper is warm (latency-budget.md).
6. IF the paste helper is unavailable THEN the app SHALL still write the clipboard and show "Copied. Press Ctrl+V".
7. AFTER pasting THE app SHALL NOT restore the previous clipboard content. This keeps the behaviour predictable, and the user can paste again.

## Requirement 5: Push mode
**User story:** As a user, I sometimes want items to appear on my clipboard automatically.

1. WHILE push mode is on, WHEN an item is stored THE app SHALL write it to the system clipboard and SHALL NOT synthesise a keystroke.
2. Push mode SHALL be off by default, and the setting SHALL persist across restarts.
3. WHILE push mode is on THE tray icon tooltip SHALL say so.

## Requirement 6: Privacy in the desktop app
1. THE app SHALL NOT log item content. The main-process log SHALL contain only `HubEvent` metadata.
2. THE renderer SHALL receive item content only for the item the user is pasting or previewing. All other IPC messages SHALL carry metadata only.
3. THE renderer SHALL run with `contextIsolation: true`, `sandbox: true` and `nodeIntegration: false`, and SHALL load only local files.
4. A Content Security Policy SHALL forbid remote scripts.

## Requirement 7: Testability
1. Hotkey handling SHALL be a pure function `onHotkey(hub, request) → PasteAction` that can be tested without Electron.
2. THE paste helper SHALL have a dry-run mode that records keystroke requests, for tests and the demo replay.
