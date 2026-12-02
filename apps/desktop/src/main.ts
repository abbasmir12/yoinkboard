// Yoinkboard desktop: tray app around HubServer. Logs metadata only, never item content.
import { app, BrowserWindow, clipboard, ClipboardItem, globalShortcut, ipcMain, Menu, nativeImage, screen, Tray } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { decodePairingUri, utf8Decode } from '@crossboard/protocol';
import type { HubEvent, PasteRequest } from '@crossboard/hub';
import { HubServer, HubStore, pickLanAddress } from '@crossboard/hub-node';
import { decidePaste, type PickerCandidate } from './core/paste-action.js';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, type Settings } from './core/settings.js';
import { buildViewState } from './core/view-state.js';
import { PasteHelper, type HelperStatus } from './paste-helper.js';
import {
  PRESETS,
  aiConfigFromEnv,
  aiConfigFromProfile,
  keyFor,
  listModels,
  providerForUrl,
  publicView,
  testConnection,
  validateSave,
  type AiConfig,
  type AiProfile,
  type AiPublicView,
} from '@crossboard/ai';
import { AiKeyStore } from './ai-key-store.js';
import { Assistant } from './assistant.js';
import { AgentBridge } from './agent-bridge.js';
import { loadEnvFile } from './env.js';
import { MlWorker } from './ml.js';
import { runSnapshots } from './snapshot.js';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..');
const PORTS = Array.from({ length: 10 }, (_, i) => 47800 + i);
const HOTKEY_ANY = process.platform === 'darwin' ? 'Command+Alt+V' : 'Control+Alt+V';
const HOTKEY_N = (n: number) => (process.platform === 'darwin' ? `Command+Alt+${n}` : `Control+Alt+${n}`);

let server: HubServer;
let tray: Tray | null = null;
let mainWin: BrowserWindow | null = null;
let popup: BrowserWindow | null = null;
let settings: Settings = DEFAULT_SETTINGS;
let settingsFile = '';
let hotkeyFailures: string[] = [];
let helper: PasteHelper;
let helperStatus: HelperStatus = 'starting';
let advertised: string | null = null;
let pairing: { qr: string; expiresAt: number; address: string } | null = null;
let ai: AiConfig;
let aiView: AiPublicView;
let env: Record<string, string | undefined> = {};
let keyStore: AiKeyStore;
let ml: MlWorker;
let assistant: Assistant | null = null;
let bridge: AgentBridge | null = null;
const repoRoot = join(appRoot, '..', '..');

const log = (o: object) => console.log(JSON.stringify({ t: Date.now(), ...o }));

// Display name is "Yoinkboard"; the data folder keeps the codename so pairings survive the rename
// and the privacy-guard hook (which protects .../Crossboard) still applies. ADR-015.
app.setPath('userData', join(app.getPath('appData'), 'Crossboard'));
if (process.platform === 'win32') app.setAppUserModelId('dev.crossboard.desktop');

if (!process.env.CROSSBOARD_UI_SNAPSHOT && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showMain());

// --------------------------------------------------------------------------------------------
async function startHub(): Promise<void> {
  // CROSSBOARD_DATA_DIR lets development reuse an existing dev hub (and its paired phones).
  const store = new HubStore(process.env.CROSSBOARD_DATA_DIR ?? join(app.getPath('userData'), 'hub'));
  const { registry, recovered } = store.loadRegistry();
  const identity = store.loadOrCreateIdentity();
  for (const port of PORTS) {
    const s = new HubServer({
      identity,
      hubName: (process.env.CROSSBOARD_HUB_NAME ?? hostname()).slice(0, 64) || 'Yoinkboard',
      registry,
      host: '0.0.0.0',
      port,
      onRegistryChange: (r) => store.saveRegistry(r),
      onEvent: onHubEvent,
    });
    try {
      await s.listen();
      server = s;
      advertised = process.env.CROSSBOARD_ADVERTISE_HOST ?? pickLanAddress();
      log({ type: 'listening', port, advertised, devices: registry.devices.length, recovered });
      return;
    } catch {
      await s.close().catch(() => {});
    }
  }
  throw new Error(`ports ${PORTS[0]}-${PORTS.at(-1)} are all in use`);
}

function onHubEvent(e: HubEvent): void {
  log(e);
  if (e.type === 'paired' && pairing) pairing = null; // displayed QR is spent (Req 2.3)
  if (e.type === 'item.stored' && settings.pushMode) void writeClipboard(e.deviceId, e.itemId);
  if (e.type === 'item.stored') assistant?.onItemStored(e.deviceId, e.itemId);
  if (e.type === 'item.stored') bridge?.onItemStored();
  if (e.type === 'paired') mainWin?.webContents.send('paired', { deviceId: e.deviceId, number: e.deviceNumber });
  scheduleBroadcast();
}

// --------------------------------------------------------------------------------------------
let broadcastTimer: NodeJS.Timeout | null = null;
function scheduleBroadcast(): void {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    broadcast();
  }, 50);
}
function viewState() {
  return {
    ...buildViewState(server.hub, {
      address: advertised,
      port: server.port,
      pushMode: settings.pushMode,
      voice: settings.voice,
      assistant: settings.assistant,
      agents: settings.agents,
      aiReady: ai?.enabled ?? false,
      hotkeyFailures,
      pasteHelper: helperStatus,
    }),
    pairing,
  };
}
function broadcast(): void {
  mainWin?.webContents.send('state', viewState());
  tray?.setToolTip(`Yoinkboard · ${server.hub.connectedDeviceIds().length} connected${settings.pushMode ? ' · push mode ON' : ''}`);
}

// --------------------------------------------------------------------------------------------
function registerHotkeys(): void {
  const table: [string, PasteRequest][] = [[HOTKEY_ANY, { kind: 'any' }], ...Array.from({ length: 9 }, (_, i) => [HOTKEY_N(i + 1), { kind: 'number', number: i + 1 }] as [string, PasteRequest])];
  hotkeyFailures = [];
  for (const [acc, req] of table) {
    if (!globalShortcut.register(acc, () => void onHotkey(req))) hotkeyFailures.push(acc); // Req 4.2
  }
  if (hotkeyFailures.length) log({ type: 'hotkeys.failed', accelerators: hotkeyFailures });
}

async function onHotkey(req: PasteRequest): Promise<void> {
  const t0 = performance.now();
  const action = decidePaste(server.hub, req);
  if (action.kind === 'notice') return notice(action.message);
  if (action.kind === 'picker') return showPicker(action.candidates);
  await pasteItem(action.deviceId, t0);
}

async function pasteItem(deviceId: string, t0 = performance.now()): Promise<void> {
  const slot = server.hub.slots.get(deviceId);
  if (!slot) return notice('That item is gone');
  if (!(await writeClipboard(deviceId, slot.itemId))) return;
  const written = performance.now();
  const r = await helper.paste();
  log({ type: 'paste', deviceId, itemId: slot.itemId, kind: slot.kind, ok: r.ok, clipboard_ms: +(written - t0).toFixed(1), total_ms: +(performance.now() - t0).toFixed(1), waited_release_ms: r.waitedMs });
  if (!r.ok) notice('Copied. Press Ctrl+V to paste.'); // Req 4.6
}

async function writeClipboard(deviceId: string, itemId: string): Promise<boolean> {
  const slot = server.hub.slots.get(deviceId);
  if (!slot || slot.itemId !== itemId) return false;
  // Electron 45 clipboard is async and W3C-shaped: write() takes ClipboardItem[] of Blobs.
  if (slot.kind === 'text') {
    const text = utf8Decode(slot.bytes);
    if (text === null) return notice('That text could not be decoded'), false;
    await clipboard.writeText(text);
  } else {
    // Normalise JPEG/WebP to PNG: image/png is the format every Windows app accepts on paste.
    const img = nativeImage.createFromBuffer(Buffer.from(slot.bytes));
    if (img.isEmpty()) return notice('That image could not be read'), false;
    const png = img.toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })]);
  }
  return true;
}

// --------------------------------------------------------------------------------------------
function createPopup(): BrowserWindow {
  const w = new BrowserWindow({
    width: 360,
    height: 120,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { preload: join(appRoot, 'src', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  void w.loadFile(join(appRoot, 'renderer', 'popup.html'));
  w.on('blur', () => w.hide());
  return w;
}

function placeAtCursor(w: BrowserWindow, height: number): void {
  const p = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(p).workArea;
  const width = 360;
  const x = Math.min(Math.max(p.x - width / 2, area.x + 8), area.x + area.width - width - 8);
  const y = Math.min(p.y + 16, area.y + area.height - height - 8);
  w.setBounds({ x: Math.round(x), y: Math.round(y), width, height });
}

let noticeTimer: NodeJS.Timeout | null = null;
function notice(message: string): void {
  popup ??= createPopup();
  placeAtCursor(popup, 72);
  popup.webContents.send('popup', { mode: 'notice', message });
  popup.showInactive(); // never steal focus for a notice
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => popup?.hide(), 1800);
}

function showPicker(candidates: readonly PickerCandidate[]): void {
  if (noticeTimer) clearTimeout(noticeTimer);
  popup ??= createPopup();
  placeAtCursor(popup, 64 + candidates.length * 58);
  popup.webContents.send('popup', { mode: 'picker', candidates });
  popup.show();
  popup.focus();
}

// --------------------------------------------------------------------------------------------
async function newPairing(): Promise<void> {
  if (!advertised) {
    pairing = null;
    mainWin?.webContents.send('pairing-error', 'No Wi-Fi/LAN address found. Connect the laptop and the phone to the same Wi-Fi.'); // Req 2.4
    return;
  }
  const uri = server.pairingUri(advertised);
  const p = decodePairingUri(uri);
  const qr = await QRCode.toDataURL(uri, { width: 320, margin: 1, color: { dark: '#0E0B14', light: '#FFFFFF' } });
  pairing = { qr, expiresAt: p.ok ? p.value.expiresAt : Date.now() + 120_000, address: `${advertised}:${server.port}` };
  broadcast();
}

function showMain(tab?: 'pair' | 'devices'): void {
  if (!mainWin) {
    mainWin = new BrowserWindow({
      width: 440,
      height: 640,
      minWidth: 380,
      minHeight: 520,
      title: 'Yoinkboard',
      backgroundColor: '#0E0B14',
      autoHideMenuBar: true,
      icon: join(appRoot, 'assets', 'icon.png'),
      webPreferences: { preload: join(appRoot, 'src', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    void mainWin.loadFile(join(appRoot, 'renderer', 'index.html'));
    mainWin.webContents.on('did-finish-load', () => {
      broadcast();
      if (tab) mainWin?.webContents.send('tab', tab);
    });
    mainWin.on('close', (e) => {
      if (!quitting) {
        e.preventDefault();
        mainWin?.hide(); // stays in the tray
      }
    });
  } else {
    mainWin.show();
    mainWin.focus();
    if (tab) mainWin.webContents.send('tab', tab);
  }
}

function buildTray(): void {
  const icon = nativeImage.createFromPath(join(appRoot, 'assets', 'tray.png'));
  tray = new Tray(icon);
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Pair a phone…', click: () => (showMain('pair'), void newPairing()) },
      { label: 'Show devices', click: () => showMain('devices') },
      { type: 'separator' },
      { label: 'Push mode (auto-copy)', type: 'checkbox', checked: settings.pushMode, click: (m) => setPushMode(m.checked) },
      { type: 'separator' },
      { label: 'Quit Yoinkboard', click: () => app.quit() },
    ]);
  tray.setContextMenu(menu());
  tray.on('click', () => showMain());
  rebuildTrayMenu = () => tray?.setContextMenu(menu());
}
let rebuildTrayMenu = () => {};

function setPushMode(on: boolean): void {
  settings = { ...settings, pushMode: on };
  writeFileSync(settingsFile, serializeSettings(settings));
  rebuildTrayMenu();
  broadcast();
}

// --------------------------------------------------------------------------------------------
ipcMain.handle('pair:new', () => newPairing());
ipcMain.handle('device:unpair', (_e, deviceId: unknown) => {
  if (typeof deviceId === 'string' && /^[0-9a-f]{16}$/.test(deviceId)) server.unpair(deviceId);
});
ipcMain.handle('settings:pushMode', (_e, on: unknown) => setPushMode(on === true));
ipcMain.handle('settings:set', async (_e, key: unknown, on: unknown) => {
  if (key !== 'voice' && key !== 'assistant' && key !== 'agents') return;
  settings = { ...settings, [key]: on === true };
  writeFileSync(settingsFile, serializeSettings(settings));
  if (key === 'agents') await syncBridge();
  broadcast();
});
// ---- AI provider (ADR-016). The key never leaves the main process. --------------------------
function envFallbacks(): string[] {
  return (env.CROSSBOARD_AI_FALLBACK_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** Active key: the encrypted store if it exists (even if emptied on purpose), else .env. */
function currentKey(baseUrl: string): string {
  const stored = keyStore.load();
  if (stored) return keyFor({ baseUrl, key: undefined }, stored);
  return keyFor({ baseUrl, key: undefined }, { baseUrl: env.CROSSBOARD_AI_BASE_URL?.trim() || PRESETS.openrouter.baseUrl, key: env.CROSSBOARD_AI_API_KEY ?? '' });
}

function loadAi(): void {
  let profile: AiProfile;
  let source: AiPublicView['source'];
  if (settings.ai) {
    profile = settings.ai;
    ai = aiConfigFromProfile(profile, currentKey(profile.baseUrl), envFallbacks());
    source = 'settings';
  } else {
    ai = aiConfigFromEnv(env);
    profile = { provider: providerForUrl(ai.baseUrl), baseUrl: ai.baseUrl, model: ai.model, decisionModel: ai.decisionModel === ai.model ? '' : ai.decisionModel };
    source = ai.apiKey ? 'env' : 'default';
  }
  aiView = publicView(profile, ai, source);
  log({ type: 'ai.config', enabled: ai.enabled, provider: profile.provider, host: aiView.host, model: ai.model, decisionModel: ai.decisionModel, source });
}

/** Config for the Settings form's unsaved values (Test / model list). Reuses the stored key only for the same host. */
function draftConfig(input: unknown): { ok: true; cfg: AiConfig } | { ok: false; error: string } {
  const v = validateSave(input);
  if (!v.ok) return v;
  const key = v.key !== undefined ? v.key : currentKey(v.profile.baseUrl);
  return { ok: true, cfg: aiConfigFromProfile(v.profile, key) };
}

ipcMain.handle('ai:get', () => ({ view: aiView, presets: PRESETS, canStoreKey: keyStore.available }));
ipcMain.handle('ai:save', (_e, input: unknown) => {
  const v = validateSave(input);
  if (!v.ok) return { ok: false, error: v.error };
  try {
    // Keep the current key only for the same host (keyFor gives '' after a host change). Storing '' on
    // purpose means "no key", so a .env key is never silently reused for a new endpoint.
    const key = v.key !== undefined ? v.key : currentKey(v.profile.baseUrl);
    keyStore.save({ baseUrl: v.profile.baseUrl, key });
  } catch (e) {
    return { ok: false, error: String((e as Error).message).slice(0, 160) };
  }
  settings = { ...settings, ai: v.profile };
  writeFileSync(settingsFile, serializeSettings(settings));
  loadAi();
  broadcast();
  return { ok: true, view: aiView };
});
ipcMain.handle('ai:test', async (_e, input: unknown) => {
  const d = draftConfig(input);
  if (!d.ok) return { ok: false, error: d.error };
  const r = await testConnection(d.cfg);
  log({ type: 'ai.test', host: new URL(d.cfg.baseUrl).hostname, model: d.cfg.model, ok: r.ok, ms: r.ok ? r.ms : undefined });
  return r;
});
ipcMain.handle('ai:models', async (_e, input: unknown) => {
  const form = { ...(typeof input === 'object' && input ? (input as Record<string, unknown>) : {}) };
  if (!form.model) form.model = 'placeholder'; // listing models doesn't need one yet
  const d = draftConfig(form);
  if (!d.ok) return { ok: false, error: d.error, models: [] };
  try {
    return { ok: true, models: await listModels(d.cfg) };
  } catch {
    return { ok: false, error: "Couldn't load the model list.", models: [] };
  }
});
ipcMain.handle('ai:reset', () => {
  keyStore.clear();
  const { ai: _drop, ...rest } = settings;
  settings = rest;
  writeFileSync(settingsFile, serializeSettings(settings));
  loadAi();
  broadcast();
  return { ok: true, view: aiView };
});

ipcMain.handle('agents:copyConfig', async () => {
  await clipboard.writeText(JSON.stringify(mcpConfig(), null, 2));
  notice('MCP config copied');
});

async function syncBridge(): Promise<void> {
  if (!bridge) return;
  if (!settings.agents) return bridge.stop();
  await bridge.start().catch((e: unknown) => log({ type: 'bridge.failed', error: String((e as Error)?.message ?? e).slice(0, 120) }));
}

/** Ready-to-paste MCP entry. Electron runs the server as Node, so the user needs no Node install (Req 1.4). */
function mcpConfig() {
  const script = app.isPackaged ? join(process.resourcesPath, 'mcp-server', 'yoinkboard-mcp.mjs') : join(repoRoot, 'tools', 'mcp-server', 'dist', 'index.js');
  return {
    mcpServers: {
      yoinkboard: {
        command: process.execPath,
        args: [script],
        env: { ELECTRON_RUN_AS_NODE: '1', CROSSBOARD_BRIDGE_FILE: bridgeFile() },
        autoApprove: ['list_phones'],
      },
    },
  };
}
const bridgeFile = () => join(app.getPath('userData'), 'agent-bridge.json');
ipcMain.handle('picker:choose', async (_e, deviceId: unknown) => {
  popup?.hide(); // return focus to the target app first
  if (typeof deviceId !== 'string') return;
  await new Promise((r) => setTimeout(r, 80));
  await pasteItem(deviceId);
});
ipcMain.handle('picker:cancel', () => popup?.hide());
ipcMain.handle('state:get', () => viewState());

let quitting = false;
app.on('before-quit', () => (quitting = true));
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  helper?.stop();
  bridge?.stop();
  ml?.stop();
  void server?.close();
});
app.on('window-all-closed', () => {
  /* tray app: keep running */
});

app.whenReady().then(async () => {
  if (process.env.CROSSBOARD_UI_SNAPSHOT) return runSnapshots(process.env.CROSSBOARD_UI_SNAPSHOT, appRoot);
  settingsFile = join(app.getPath('userData'), 'settings.json');
  settings = parseSettings(existsSync(settingsFile) ? readFileSync(settingsFile, 'utf8') : null);
  helper = new PasteHelper(app.getPath('temp'), process.env.CROSSBOARD_PASTE_DRY_RUN === '1');
  helper.onStatus = (s) => {
    helperStatus = s;
    if (server) broadcast();
  };
  helper.start();
  await startHub();
  // AI config: Settings (ADR-016) first; otherwise env vars, then .env (dev: repo root; installed: userData).
  env = { ...loadEnvFile([process.env.CROSSBOARD_ENV_FILE ?? '', app.isPackaged ? '' : join(repoRoot, '.env'), join(app.getPath('userData'), '.env')].filter(Boolean)), ...process.env };
  keyStore = new AiKeyStore(join(app.getPath('userData'), 'ai-key.bin'));
  loadAi();
  // Installed app: models download once into userData on first use. Dev: the repo cache (prefetch-models).
  const modelDir = process.env.CROSSBOARD_MODEL_DIR ?? (app.isPackaged ? join(app.getPath('userData'), 'models') : join(repoRoot, '.cache', 'models'));
  ml = new MlWorker(join(appRoot, 'ml-worker.mjs'), modelDir);
  ml.start();
  assistant = new Assistant({ appRoot, hub: () => server.hub, ml, ai: () => ai, settings: () => settings, log });
  bridge = new AgentBridge({ hub: () => server.hub, ml, file: bridgeFile(), log, notice });
  await syncBridge();
  registerHotkeys();
  buildTray();
  showMain(server.hub.registry.devices.length ? 'devices' : 'pair');
  if (!server.hub.registry.devices.length) await newPairing();
  setInterval(scheduleBroadcast, 5000).unref(); // refresh "x s ago"
});
