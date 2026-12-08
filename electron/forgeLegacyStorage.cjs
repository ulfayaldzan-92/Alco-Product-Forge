const fs = require('node:fs/promises');
const path = require('node:path');

const PROJECTS = 'alco_forge_projects_v2';
const PRODUCTS = 'alco_forge_products_v2';

// Only consider origins evidenced by Chromium metadata for this Electron profile.
async function discoverOrigins(sessionPath, current) {
  const origins = new Set([current]);
  const directory = path.join(sessionPath, 'Local Storage', 'leveldb');
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return origins;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d+\.(ldb|log)$/.test(entry.name)) continue;
    const file = path.join(directory, entry.name);
    if ((await fs.stat(file)).size > 128 * 1024 * 1024) throw new Error('Metadata storage lama terlalu besar.');
    const bytes = await fs.readFile(file);
    for (const match of bytes.toString('latin1').matchAll(/META:(http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5})(?!\d)/g)) {
      try {
        origins.add(new URL(match[1]).origin);
      } catch {
        // A partial record is not origin evidence.
      }
    }
  }
  return origins;
}

async function readOrigin(BrowserWindow, origin, session) {
  const window = new BrowserWindow({ show: false, webPreferences: { session, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const contents = window.webContents;
  const debuggerApi = contents.debugger;
  const url = new URL('/__apf_storage_migration__', origin).href;
  let timer;
  try {
    debuggerApi.attach('1.3');
    const operation = async () => {
      await debuggerApi.sendCommand('Network.enable');
      await debuggerApi.sendCommand('Network.setBypassServiceWorker', { bypass: true });
      debuggerApi.on('message', (_event, method, params) => {
        if (method !== 'Fetch.requestPaused') return;
        const command = params.request.url === url && params.resourceType === 'Document'
          ? debuggerApi.sendCommand('Fetch.fulfillRequest', {
            requestId: params.requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: 'text/html' }, {
              name: 'Content-Security-Policy', value: "default-src 'none'",
            }],
            body: Buffer.from('<!doctype html><title>Product Forge Storage</title>').toString('base64'),
          })
          : debuggerApi.sendCommand('Fetch.failRequest', { requestId: params.requestId, errorReason: 'BlockedByClient' });
        command.catch(() => {});
      });
      await debuggerApi.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
      await window.loadURL(url);
      if (contents.getURL() !== url) throw new Error('Origin migrasi tidak cocok.');
      const [projects, products] = await contents.executeJavaScript(
        'JSON.stringify([localStorage.getItem(' + JSON.stringify(PROJECTS) + '),localStorage.getItem(' +
          JSON.stringify(PRODUCTS) + ')])',
      ).then(JSON.parse);
      if (projects === null && products === null) return null;
    try {
      return { projects: projects === null ? [] : JSON.parse(projects), products: products === null ? [] : JSON.parse(products) };
    } catch {
      throw new Error('Storage lama Product Forge berisi JSON yang tidak valid.');
    }
    };
    return await Promise.race([operation(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Pembacaan storage lama melebihi batas waktu.')), 10000);
    })]);
  } finally {
    clearTimeout(timer);
    window.destroy();
  }
}

async function discoverLegacy(BrowserWindow, session, current) {
  const sources = [];
  const origins = await discoverOrigins(session.storagePath, current);
  if (origins.size > 128) throw new Error('Terlalu banyak origin lama untuk diperiksa otomatis.');
  for (const origin of origins) {
    const data = await readOrigin(BrowserWindow, origin, session);
    if (data) sources.push(data);
  }
  return sources;
}

module.exports = { discoverOrigins, discoverLegacy };
