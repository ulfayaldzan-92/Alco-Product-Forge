const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alcoProductForge', {
  platform: process.platform,
  getDeviceId: () => ipcRenderer.invoke('alco:get-device-id'),
  getStoredLicense: () => ipcRenderer.invoke('alco:get-license'),
  saveLicense: (licenseCode) => ipcRenderer.invoke('alco:save-license', { licenseCode }),
  removeLicense: () => ipcRenderer.invoke('alco:remove-license'),
  getAppInfo: () => ipcRenderer.invoke('alco:get-app-info'),
});
