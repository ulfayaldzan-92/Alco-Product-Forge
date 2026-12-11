const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alcoProductForge', {
  platform: process.platform,
  loadDatabase: () => ipcRenderer.invoke('forge:database-load'),
  saveDatabase: (data) => ipcRenderer.invoke('forge:database-save', data),
  backupFolder: (action) => ipcRenderer.invoke('forge:backup-folder', action),
  resolveProjectOutput: (projectId, category) => ipcRenderer.invoke('forge-project-output', projectId, 'resolve', category),
  saveProjectOutputFile: (request) => ipcRenderer.invoke('forge-project-output:save', request),
  openProjectOutput: projectId => ipcRenderer.invoke('forge-project-output', projectId, 'open'),
  saveBackup: (kind, projectId) => ipcRenderer.invoke('forge:backup-save', kind, projectId),
  restoreBackup: (expected) => ipcRenderer.invoke('forge:backup-restore', expected),
  getDeviceId: () => ipcRenderer.invoke('alco:get-device-id'),
  getStoredLicense: () => ipcRenderer.invoke('alco:get-license'),
  saveLicense: (licenseCode) => ipcRenderer.invoke('alco:save-license', { licenseCode }),
  removeLicense: () => ipcRenderer.invoke('alco:remove-license'),
  getAppInfo: () => ipcRenderer.invoke('alco:get-app-info'),
});
