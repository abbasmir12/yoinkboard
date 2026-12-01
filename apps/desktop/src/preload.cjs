// Sandboxed preload (CommonJS is required for sandbox: true). Exposes a tiny API per window.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['state', 'tab', 'paired', 'pairing-error', 'popup', 'assistant'];

contextBridge.exposeInMainWorld('crossboard', {
  getState: () => ipcRenderer.invoke('state:get'),
  newPairing: () => ipcRenderer.invoke('pair:new'),
  unpair: (deviceId) => ipcRenderer.invoke('device:unpair', String(deviceId)),
  setPushMode: (on) => ipcRenderer.invoke('settings:pushMode', on === true),
  setSetting: (key, on) => ipcRenderer.invoke('settings:set', String(key), on === true),
  copyAgentConfig: () => ipcRenderer.invoke('agents:copyConfig'),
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
    incoming: (action) => ipcRenderer.invoke('as:incoming', ['attach', 'new', 'dismiss'].includes(action) ? action : 'dismiss'),
  },
});
