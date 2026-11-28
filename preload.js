const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  fetchProduct: (url) => ipcRenderer.invoke('product:fetch', url),
  weather: (city) => ipcRenderer.invoke('weather:get', city),
  tryOn: (payload) => ipcRenderer.invoke('tryon:run', payload),
  setKey: (key) => ipcRenderer.invoke('key:set', key),
  hasKey: () => ipcRenderer.invoke('key:has'),
  testKey: () => ipcRenderer.invoke('key:test'),
});
