// Dev tool: CROSSBOARD_UI_SNAPSHOT=<dir> renders every screen with SYNTHETIC data and saves PNGs,
// so the UI can be reviewed (by people or agents) without a phone or real clipboard content.
import { BrowserWindow, app, ipcMain, nativeImage } from 'electron';
import { PRESETS } from '@crossboard/ai';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runSnapshots(dir: string, appRoot: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const pre = join(appRoot, 'src', 'preload.cjs');
  const save = async (w: BrowserWindow, name: string) => {
    // Hidden windows freeze CSS animations mid-way; disable them so captures show the final frame.
    await w.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}');
    await wait(350);
    writeFileSync(join(dir, `${name}.png`), (await w.webContents.capturePage()).toPNG());
  };

  // ---- main window, fake state ------------------------------------------------------------
  const main = new BrowserWindow({ width: 440, height: 640, show: false, backgroundColor: '#0B0B0F', webPreferences: { preload: pre, contextIsolation: true, sandbox: true, offscreen: false } });
  const now = Date.now();
  const fake = {
    hubName: 'Mir Laptop',
    address: '192.168.0.103',
    port: 47800,
    pushMode: false,
    voice: true,
    assistant: true,
    agents: true,
    aiReady: true,
    hotkeyFailures: [],
    pasteHelper: 'ready',
    devices: [
      { deviceId: 'a'.repeat(16), number: 1, colour: '#FF7A1A', name: 'Infinix Note 12', model: 'INFINIX X670', connected: true, latest: { kind: 'image', size: 302_683, receivedAt: now - 12_000 } },
      { deviceId: 'b'.repeat(16), number: 2, colour: '#9B5CFF', name: 'Work Pixel', model: 'Google Pixel 8', connected: false, latest: { kind: 'text', size: 845, receivedAt: now - 3_600_000 } },
    ],
    pairing: { qr: nativeImage.createFromPath(join(appRoot, 'assets', 'icon.png')).resize({ width: 236 }).toDataURL(), expiresAt: now + 83_000, address: '192.168.0.103:47800' },
  };
  // Synthetic AI provider view (the real handler needs the key store, which snapshot mode doesn't start).
  ipcMain.removeHandler('ai:get');
  ipcMain.handle('ai:get', () => ({
    view: { provider: 'openrouter', baseUrl: PRESETS.openrouter.baseUrl, model: PRESETS.openrouter.model, decisionModel: '', hasKey: true, source: 'settings', enabled: true, local: false, host: 'openrouter.ai' },
    presets: PRESETS,
    canStoreKey: true,
  }));
  await main.loadFile(join(appRoot, 'renderer', 'index.html'));
  main.webContents.send('state', fake);
  await save(main, '1-phones');
  main.webContents.send('tab', 'pair');
  await save(main, '2-pair');
  main.webContents.send('tab', 'settings');
  main.setSize(440, 1500);
  await save(main, '3-settings');
  await main.webContents.executeJavaScript(`document.querySelector('[data-provider="ollama"]').click()`);
  await save(main, '3b-settings-ollama');
  main.setSize(440, 640);
  main.webContents.send('state', { ...fake, devices: [], pairing: null });
  main.webContents.send('tab', 'devices');
  await save(main, '4-empty');

  // ---- assistant popup states --------------------------------------------------------------
  const pop = new BrowserWindow({ width: 400, height: 560, show: false, transparent: false, backgroundColor: '#2a2d35', webPreferences: { preload: pre, contextIsolation: true, sandbox: true } });
  await pop.loadFile(join(appRoot, 'renderer', 'assistant.html'));
  await wait(500); // let the popup script attach its IPC listener before the first message
  const send = (o: object) => pop.webContents.send('assistant', o);
  const preview = nativeImage.createFromPath(join(appRoot, 'assets', 'icon.png')).resize({ width: 400 }).toDataURL();
  const openMsg = { type: 'open', device: { number: 1, colour: '#FF7A1A', name: 'Infinix Note 12' }, item: { kind: 'image', size: 302_683, source: 'screenshot', preview }, question: 'New screenshot from Infinix. Want me to look at it?', voice: false, aiReady: true };
  send(openMsg);
  await save(pop, '5-popup-prompt');
  send({ type: 'state', state: 'listening' }); // shows the listening panel (mic denied offscreen → error path is fine too)
  await save(pop, '6-popup-listening');
  send(openMsg);
  send({ type: 'transcript', text: 'yes, what does this error mean?' });
  send({ type: 'state', state: 'gating' });
  await save(pop, '7-popup-thinking');
  send({ type: 'answerStart' });
  await save(pop, '8-popup-skeleton');
  send({
    type: 'delta',
    text: '**Cause:** the build can’t find the module `react-native-reanimated` because its native code was never compiled.\n\n- Run `npx expo prebuild` to regenerate the Android project\n- Then rebuild with `npx expo run:android`\n\nIf it persists, clear the Metro cache with `npx expo start -c`.',
  });
  send({ type: 'answerEnd' });
  send({ type: 'userMessage', text: 'Can you write that as one command?' });
  await save(pop, '9-popup-answer');
  send({ type: 'incoming', device: { number: 2, colour: '#9B5CFF', name: 'Work Pixel' }, item: { kind: 'image', size: 355_000, preview }, count: 1 });
  await save(pop, '9b-popup-incoming');
  send({ type: 'attached', index: 2, kind: 'image', preview });
  await save(pop, '9c-popup-attached');
  const yt = { kind: 'youtube', host: 'youtu.be', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s', lookalike: false, start: '1:23', shorts: false, canSummarise: true };
  send({ ...openMsg, item: { kind: 'text', size: 43, source: 'auto', preview: yt.url }, question: 'You copied a YouTube video on Infinix. Want me to open it here?', link: yt });
  await save(pop, '10a-popup-youtube');
  send({ type: 'opened', kind: 'youtube' });
  await save(pop, '10b-popup-opened');
  send({ ...openMsg, item: { kind: 'text', size: 60, source: 'auto', preview: '' }, question: 'You copied a link to xn--outube-2fg.com. Want me to open it?', link: { kind: 'web', host: 'xn--outube-2fg.com', url: 'https://xn--outube-2fg.com/login', lookalike: true, start: null, shorts: false, canSummarise: false } });
  await save(pop, '10c-popup-lookalike');
  send({ ...openMsg, item: { kind: 'text', size: 412, source: 'auto', preview: 'Card ending 4242 · CVV ••• · synthetic fixture text' } });
  send({ type: 'blocked', reason: 'This looks like it contains a card number, so it stays on this laptop.' });
  await save(pop, '10-popup-blocked');

  // ---- picker -----------------------------------------------------------------------------
  const picker = new BrowserWindow({ width: 360, height: 220, show: false, backgroundColor: '#2a2d35', webPreferences: { preload: pre, contextIsolation: true, sandbox: true } });
  await picker.loadFile(join(appRoot, 'renderer', 'popup.html'));
  picker.webContents.send('popup', { mode: 'picker', candidates: [
    { deviceId: 'a'.repeat(16), number: 1, colour: '#FF7A1A', name: 'Infinix Note 12', kind: 'image', size: 302_683, receivedAt: now - 8000 },
    { deviceId: 'b'.repeat(16), number: 2, colour: '#9B5CFF', name: 'Work Pixel', kind: 'text', size: 845, receivedAt: now - 64_000 },
  ] });
  await save(picker, '11-picker');
  picker.webContents.send('popup', { mode: 'notice', message: 'Nothing from Work Pixel (2) yet' });
  await save(picker, '12-notice');

  app.exit(0);
}
