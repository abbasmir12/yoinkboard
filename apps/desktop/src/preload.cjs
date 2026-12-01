// Sandboxed preload (CommonJS is required for sandbox: true). Exposes a tiny API per window.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['state', 'tab', 'paired', 'pairing-error', 'popup', 'assistant'];

// Only plain strings cross the bridge; main validates them again (zod). `key` undefined = keep the stored key.
const aiForm = (f) => {
  const s = (v, n) => String(v ?? '').slice(0, n);
  const out = { provider: s(f?.provider, 20), baseUrl: s(f?.baseUrl, 300), model: s(f?.model, 200), decisionModel: s(f?.decisionModel, 200) };
  if (typeof f?.key === 'string') out.key = f.key.slice(0, 500);
  return out;
};

contextBridge.exposeInMainWorld('crossboard', {
  getState: () => ipcRenderer.invoke('state:get'),
  newPairing: () => ipcRenderer.invoke('pair:new'),
  unpair: (deviceId) => ipcRenderer.invoke('device:unpair', String(deviceId)),
  setPushMode: (on) => ipcRenderer.invoke('settings:pushMode', on === true),
  setSetting: (key, on) => ipcRenderer.invoke('settings:set', String(key), on === true),
  copyAgentConfig: () => ipcRenderer.invoke('agents:copyConfig'),
  ai: {
    get: () => ipcRenderer.invoke('ai:get'),
    save: (form) => ipcRenderer.invoke('ai:save', aiForm(form)),
    test: (form) => ipcRenderer.invoke('ai:test', aiForm(form)),
    models: (form) => ipcRenderer.invoke('ai:models', aiForm(form)),
    reset: () => ipcRenderer.invoke('ai:reset'),
  },
  choose: (deviceId) => ipcRenderer.invoke('picker:choose', String(deviceId)),
  cancel: () => ipcRenderer.invoke('picker:cancel'),
  on: (channel, fn) => {
    if (!CHANNELS.includes(channel)) return;
    ipcRenderer.on(channel, (_e, payload) => fn(payload));
  },
  assistant: {
    analyze: () => ipcRenderer.invoke('as:analyze'),
    dismiss: () => ipcRenderer.invoke('as:dismiss'),
    mic: () => ipcRenderer.invoke('as:mic'),
    spoken: () => ipcRenderer.invoke('as:spoken'),
    noSpeech: () => ipcRenderer.invoke('as:noSpeech'),
    audio: (pcm) => ipcRenderer.invoke('as:audio', pcm instanceof Float32Array ? pcm : new Float32Array(0)),
    followUp: (text) => ipcRenderer.invoke('as:followUp', String(text).slice(0, 1000)),
    hover: (on) => ipcRenderer.invoke('as:hover', on === true),
    resize: (h) => ipcRenderer.invoke('as:resize', Number(h) || 220),
    open: () => ipcRenderer.invoke('as:open'),
    incoming: (action) => ipcRenderer.invoke('as:incoming', ['attach', 'new', 'dismiss'].includes(action) ? action : 'dismiss'),
  },
});
