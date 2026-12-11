const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const { execSync } = require('child_process');

const { createDatabase } = require('./forgeDatabase.cjs');
const { discoverLegacy } = require('./forgeLegacyStorage.cjs');
const { createLocalBackup } = require('./forgeLocalBackup.cjs');
const {
  createProjectOutput,
  createProjectOutputWriter,
  registerProjectOutput,
  registerProjectOutputSave,
} = require('./projectOutput.cjs');
let staticServer = null;
let mainWindow;
let mainOrigin;
let database;
let localBackup;
let quitting = false;

function authorizeStorage(event) {
  if (quitting || !mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
      !event.senderFrame || event.senderFrame !== mainWindow.webContents.mainFrame ||
      new URL(event.senderFrame.url).origin !== mainOrigin) {
    throw new Error('Akses database Product Forge ditolak.');
  }
}
ipcMain.handle('forge:database-load', (event) => {
  authorizeStorage(event);
  return database.load(() => discoverLegacy(BrowserWindow, event.sender.session, mainOrigin));
});
const resolveProjectOutputDir = createProjectOutput({ documents: () => app.getPath('documents') });
const saveProjectOutputFile = createProjectOutputWriter({
  documents: () => app.getPath('documents'),
  resolve: resolveProjectOutputDir,
});
const readProjectForOutput = async id => (await database.load(async () => []))?.projects.find(project => project.id === id);
registerProjectOutput({
  ipcMain, channel: 'forge-project-output', authorize: authorizeStorage,
  readProject: readProjectForOutput,
  resolve: resolveProjectOutputDir,
  openPath: location => shell.openPath(location),
});
registerProjectOutputSave({
  ipcMain, channel: 'forge-project-output:save', authorize: authorizeStorage,
  readProject: readProjectForOutput,
  saveFile: saveProjectOutputFile,
});
ipcMain.handle('forge:database-save', (event, data) => {
  authorizeStorage(event);
  return database.save(data);
});

ipcMain.handle('forge:backup-folder', async (event, action) => {
  authorizeStorage(event);
  if (action === 'inspect') return localBackup.inspect();
  if (action === 'open') return localBackup.open();
  if (action === 'recreate') {
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning', buttons: ['Batal', 'Buat Ulang'], defaultId: 0, cancelId: 0,
      message: 'Buat ulang folder backup yang hilang?',
      detail: 'Pembuatan ulang folder tidak mengembalikan file cadangan lama.',
    });
    if (response === 1) {
      authorizeStorage(event);
      return localBackup.recreate();
    }
    return null;
  }
  throw new Error('Tindakan folder backup tidak valid.');
});

ipcMain.handle('forge:backup-save', async (event, kind, projectId) => {
  authorizeStorage(event);
  const data = await database.load(async () => []);
  if (!data) throw new Error('Database belum tersimpan.');
  authorizeStorage(event);
  return localBackup.save(kind, data, projectId);
});

ipcMain.handle('forge:backup-restore', async (event, expected) => {
  authorizeStorage(event);
  const selected = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'], filters: [{ name: 'Backup Product Forge', extensions: ['json'] }],
  });
  if (selected.canceled) return null;
  authorizeStorage(event);
  const backup = await localBackup.read(selected.filePaths[0]);
  const name = backup.kind === 'project' ? 'Backup Proyek' :
    backup.kind === 'full' ? 'Backup Keseluruhan Data' : 'Backup JSON lama tanpa checksum';
  const created = backup.createdAt ? 'Dibuat ' + new Date(backup.createdAt).toLocaleString('id-ID') + '. ' : '';
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'question', buttons: ['Batal', 'Gabungkan Data'], defaultId: 0, cancelId: 0,
    message: name + ' · ' + path.basename(selected.filePaths[0]),
    detail: `${created}${backup.data.projects.length} proyek dan ${backup.data.products.length} produk akan digabungkan. Data aktif dengan ID yang sama dan isi berbeda akan membatalkan restore. Lisensi dan konfigurasi keamanan tetap tersimpan.`,
  });
  if (response !== 1) return null;
  authorizeStorage(event);
  return database.restore(backup.data, expected);
});

// ============================================================
// ALCO APP STANDARD v2.4: Device Identity Protocol
// Reads MachineGuid on Windows, fallback to stable hardware hash
// Format: ALCO-DEV-XXXX-XXXX-XXXX
// ============================================================

function getWindowsMachineGuid() {
  if (process.platform !== 'win32') return null;
  try {
    const output = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid', {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const match = output.match(/MachineGuid\s+REG_SZ\s+([A-Fa-f0-9-]+)/);
    if (match && match[1]) {
      return match[1].trim();
    }
  } catch (err) {
    console.warn('[ALCO Device] Windows Registry MachineGuid read fallback triggered.');
  }
  return null;
}

function getDeviceId() {
  let rawIdentifier = getWindowsMachineGuid();

  if (!rawIdentifier) {
    const userDataPath = app.getPath('userData');
    const saltFile = path.join(userDataPath, 'device-identity-v2.json');
    let salt = '';
    if (fs.existsSync(saltFile)) {
      try {
        salt = JSON.parse(fs.readFileSync(saltFile, 'utf8')).salt;
      } catch (e) {
        console.warn('[ALCO Device] Error reading device identity salt, re-generating.');
      }
    }
    if (!salt) {
      salt = crypto.randomUUID();
      try {
        if (!fs.existsSync(userDataPath)) {
          fs.mkdirSync(userDataPath, { recursive: true });
        }
        fs.writeFileSync(saltFile, JSON.stringify({ salt, createdAt: new Date().toISOString() }, null, 2), 'utf8');
      } catch (e) {
        console.error('[ALCO Device] Failed to persist device salt:', e);
      }
    }
    rawIdentifier = `${os.hostname()}-${os.arch()}-${os.platform()}-${salt}`;
  }

  const hash = crypto.createHash('sha256').update(`ALCO-ECOSYSTEM-V2:${rawIdentifier}`).digest('hex').toUpperCase();
  return `ALCO-DEV-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}`;
}

// ============================================================
// ALCO APP STANDARD v2.4: Persistent License Storage
// Saved in app.getPath('userData')/alco-license.json
// ============================================================

function getLicenseFilePath() {
  return path.join(app.getPath('userData'), 'alco-license.json');
}

function readStoredLicense() {
  try {
    const licPath = getLicenseFilePath();
    if (fs.existsSync(licPath)) {
      const content = fs.readFileSync(licPath, 'utf8');
      const data = JSON.parse(content);
      return data?.licenseCode || null;
    }
  } catch (err) {
    console.error('[ALCO License] Failed to read license from persistent storage:', err);
  }
  return null;
}

function saveStoredLicense(licenseCode) {
  try {
    const userDataPath = app.getPath('userData');
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true });
    }
    const licPath = getLicenseFilePath();
    fs.writeFileSync(
      licPath,
      JSON.stringify({ licenseCode: licenseCode.trim(), savedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
    console.log('[ALCO License] Verified license saved to persistent userData path.');
    return true;
  } catch (err) {
    console.error('[ALCO License] Failed to save license to persistent storage:', err);
    return false;
  }
}

function removeStoredLicense() {
  try {
    const licPath = getLicenseFilePath();
    if (fs.existsSync(licPath)) {
      fs.unlinkSync(licPath);
      console.log('[ALCO License] License cleared from persistent userData path.');
    }
    return true;
  } catch (err) {
    console.error('[ALCO License] Failed to remove license:', err);
    return false;
  }
}

// Register IPC handlers
ipcMain.handle('alco:get-device-id', () => getDeviceId());
ipcMain.handle('alco:get-license', () => readStoredLicense());
ipcMain.handle('alco:save-license', (event, { licenseCode }) => saveStoredLicense(licenseCode));
ipcMain.handle('alco:remove-license', () => removeStoredLicense());
ipcMain.handle('alco:get-app-info', () => ({
  appId: 'alco-product-forge',
  productName: 'ALCO Product Forge',
  version: app.getVersion(),
  isPackaged: app.isPackaged,
}));

// ============================================================
// Production Runtime Static Server (Zero external runtime dependencies)
// ============================================================

function getMimeType(filePath) {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
  };
  return types[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function serveProductionApp() {
  return new Promise((resolve, reject) => {
    let distDir = path.resolve(__dirname, '../dist');
    if (app.isPackaged) {
      const candidateAsar = path.join(process.resourcesPath, 'app.asar/dist');
      const candidateUnpacked = path.join(process.resourcesPath, 'app.asar.unpacked/dist');
      if (fs.existsSync(candidateAsar)) {
        distDir = candidateAsar;
      } else if (fs.existsSync(candidateUnpacked)) {
        distDir = candidateUnpacked;
      }
    }

    console.log('[ALCO Runtime] Serving production assets from:', distDir);

    staticServer = http.createServer((request, response) => {
      const requestPath = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);

      // ALCO Standard v2.4 Section 5A: Health check validating HTTP 200 + App Identity
      if (requestPath === '/api/health') {
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({
          status: 'ok',
          app: 'alco-product-forge',
          appId: 'alco-product-forge',
          name: 'ALCO Product Forge',
          version: app.getVersion(),
        }));
        return;
      }

      const relativePath = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
      const filePath = path.resolve(distDir, relativePath);
      const isSafePath = filePath.startsWith(`${distDir}${path.sep}`) || filePath === path.join(distDir, 'index.html');
      const resolvedPath = isSafePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()
        ? filePath
        : path.join(distDir, 'index.html');

      fs.readFile(resolvedPath, (error, data) => {
        if (error) {
          response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('ALCO Product Forge gagal memuat asset aplikasi.');
          return;
        }
        response.writeHead(200, { 'Content-Type': getMimeType(resolvedPath) });
        response.end(data);
      });
    });

    staticServer.once('error', (err) => {
      console.error('[ALCO Runtime] Static server error:', err);
      reject(err);
    });

    staticServer.listen(0, '127.0.0.1', () => {
      const port = staticServer.address().port;
      console.log(`[ALCO Runtime] Local static server active on http://127.0.0.1:${port}`);
      resolve(port);
    });
  });
}

function isValidExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    title: 'ALCO Product Forge',
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || process.env.ELECTRON_START_URL || 'http://127.0.0.1:3103';
    mainOrigin = new URL(devUrl).origin;
    mainWindow.loadURL(devUrl);
  } else {
    serveProductionApp()
      .then((port) => {
        mainOrigin = 'http://127.0.0.1:' + port;
        return mainWindow.loadURL(mainOrigin);
      })
      .catch((error) => console.error('[Electron] Failed to start local Product Forge server:', error));
  }

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (isValidExternalUrl(navigationUrl)) {
      event.preventDefault();
      shell.openExternal(navigationUrl);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isValidExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  database = createDatabase(app.getPath('userData'));
  localBackup = createLocalBackup({
    documents: app.getPath('documents'), userData: app.getPath('userData'), openPath: shell.openPath,
  });
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  console.log('[ALCO Runtime] Starting ALCO Product Forge, AppId: alco-product-forge');
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Graceful shutdown (Section 22)
app.on('before-quit', (event) => {
  if (database && !quitting) {
    event.preventDefault();
    quitting = true;
    Promise.all([database.drain(), localBackup.drain()]).finally(() => app.quit());
    return;
  }
  if (staticServer) {
    try {
      staticServer.close();
      staticServer = null;
      console.log('[ALCO Runtime] Local static server closed cleanly.');
    } catch (e) {}
  }
});

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
      staticServer = null;
    } catch (e) {}
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
