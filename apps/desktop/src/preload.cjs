// Sandboxed preload (CommonJS is required for sandbox: true). Exposes a tiny, typed-by-convention API.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('crossboard', {
  getState: () => ipcRenderer.invoke('state:get'),
  newPairing: () => ipcRenderer.invoke('pair:new'),
  unpair: (deviceId) => ipcRenderer.invoke('device:unpair', String(deviceId)),
  setPushMode: (on) => ipcRenderer.invoke('settings:pushMode', on === true),
  choose: (deviceId) => ipcRenderer.invoke('picker:choose', String(deviceId)),
  cancel: () => ipcRenderer.invoke('picker:cancel'),
  on: (channel, fn) => {
    if (!['state', 'tab', 'paired', 'pairing-error', 'popup'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, payload) => fn(payload));
  },
});
