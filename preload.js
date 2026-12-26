const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  readStore: () => ipcRenderer.invoke('store:read'),
  writeStore: text => ipcRenderer.invoke('store:write', text)
});
