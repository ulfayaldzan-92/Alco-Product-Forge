const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('alcoProductForge', {
  platform: process.platform,
});
