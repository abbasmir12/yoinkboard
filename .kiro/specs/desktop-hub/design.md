# Design: Desktop Hub

## Layout
```
apps/desktop/
  package.json            electron, qrcode; main = dist/main.js
  tsconfig.json           main + shared (ESM, Node types)
  src/main.ts             app lifecycle, tray, windows, IPC
  src/hotkeys.ts          accelerator table + registration report
  src/paste-action.ts     PURE: (hub, request) → PasteAction   (unit/property tested)
  src/paste-helper.ts     persistent OS helper that sends the paste keystroke
  src/settings.ts         push mode etc. (zod-validated JSON in userData)
  src/preload.cjs         contextBridge API (CommonJS: sandboxed preloads cannot be ESM)
  renderer/*.html|.css|.js  pairing, devices, popup (no framework, no bundler)
```

## Paste helper (ADR-012)
Native keystroke libraries (`@nut-tree-fork/nut-js`, last published 2025-03; `@jitsi/robotjs`) are N-API addons that have to be rebuilt for Electron's ABI on every platform. Instead, the app starts **one long-lived helper process** at launch and writes one line per request to its stdin:

| OS | Helper | Keystroke |
|---|---|---|
| Windows | `powershell -NoProfile -Command -` with an `Add-Type` P/Invoke of `user32!SendInput` | release Ctrl, Alt, Shift and Win, then Ctrl down, V down, V up, Ctrl up |
| macOS | `osascript -l JavaScript` read loop | `System Events` keystroke "v" using command down. Needs the Accessibility permission. |
| Linux X11 | `xdotool` per request | `xdotool key --clearmodifiers ctrl+v` |

- The helper replies `ok <id>` per request. Its warm-up cost (PowerShell takes about 0.5–1 s to start) is paid once at app start, not on the hotkey.
- The modifier release is required because the user is still holding Ctrl+Alt when the hotkey callback fires.

## Pure paste action
```ts
type PasteAction =
  | { kind: 'paste'; deviceId: string; itemId: string; mime: MimeType }
  | { kind: 'picker'; candidates: { deviceId; number; colour; name; kind; size; receivedAt }[] }
  | { kind: 'notice'; message: string }
```
`decidePaste(hub, request)` maps `resolvePaste` plus the registry and slot metadata into this type. It never touches content. Content is fetched from `hub.slots` only at the moment of the clipboard write.

## Clipboard write
- `text/plain`: decode with the strict `utf8Decode` and call `clipboard.writeText`. An item that fails strict decoding is rejected with a notice. This cannot normally happen, because the phone encodes its own text.
- `image/*`: `nativeImage.createFromBuffer(bytes)`. An empty image (`isEmpty()`) produces a notice and is not written.

## IPC (all metadata, except `preview`)
- main → renderer: `state` with `{ devices[], connected[], slots: SlotMeta[], hotkeyFailures[], pushMode, pairing? }`.
- renderer → main: `pair:new`, `device:unpair(id)`, `picker:choose(deviceId)`, `settings:pushMode(bool)`.

## Windows
- **Main window** (devices + pairing tabs): 420×560, hidden to the tray on close.
- **Popup**: frameless, always on top, `focusable: true` so keys 1–9 work, placed at the cursor's display, closed on blur.
  - Choosing an entry hides the popup **first**, then pastes after 60 ms, so focus has returned to the target app.

## Correctness properties
| ID | Property | Req |
|---|---|---|
| D1 | `decidePaste` agrees with `resolvePaste` for random registries, slots and requests (`paste` ⇔ `item`, `picker` ⇔ `picker`, `notice` ⇔ `nothing`) | 4.3 |
| D2 | `picker` candidates are exactly the resolver's device ids, in the same order, each with the right number and colour | 4.3, 3.1 |
| D3 | `PasteAction` and every IPC `state` payload are free of content: a property test serialises them for random slots holding a known sentinel byte pattern and checks that the pattern never appears | 6.2 |
| D4 | Settings `load(save(s)) = s`; corrupt settings fall back to the defaults | 5.2 |

## Error handling
- Port in use: try 47800–47809, then report the error in the window.
- Helper crashes: restart it once, then fall back to "Copied. Press Ctrl+V".
