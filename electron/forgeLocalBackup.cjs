const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { APP_ID, parse } = require('./forgeDatabase.cjs');

const LIMIT = 128 * 1024 * 1024;
const warning = 'Jangan hapus atau pindahkan folder backup sembarangan. Salin backup ke media atau perangkat lain. File JSON tidak terenkripsi.';
const hash = (value) => createHash('sha256').update(value).digest('hex');

function businessData(data) {
  const raw = JSON.stringify(data, (key, value) =>
    /(?:apikey|token$|authorization|credential|password|passphrase|secret|privatekey|devicebinding|deviceid|license|licence)/i
      .test(key.replace(/[^a-z0-9]/gi, '')) ? undefined : value);
  return parse(raw);
}

function decode(raw) {
  if (Buffer.byteLength(raw) > LIMIT) throw new Error('Backup melebihi batas 128 MiB.');
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('File backup bukan JSON yang valid.');
  }
  if (value && !Object.hasOwn(value, 'backupFormatVersion')) {
    return { kind: 'legacy', data: businessData(value) };
  }
  if (!value || typeof value !== 'object') throw new Error('Format backup tidak valid.');
  const { checksum, ...payload } = value;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (payload.appId !== APP_ID || payload.schemaVersion !== 1 || payload.backupFormatVersion !== 1 ||
      !['project', 'full'].includes(payload.kind) || !uuid.test(payload.deviceId) || !uuid.test(payload.backupId) ||
      typeof payload.createdAt !== 'string' || !payload.createdAt.endsWith('Z') || !Number.isFinite(Date.parse(payload.createdAt)) ||
      checksum !== hash(JSON.stringify(payload))) {
    throw new Error('Identitas, versi, metadata atau checksum backup tidak valid.');
  }
  const data = businessData(payload.data);
  if (payload.kind === 'project' && (data.projects.length !== 1 ||
      data.products.some(product => product.projectId !== data.projects[0].id))) {
    throw new Error('Cakupan backup proyek tidak valid.');
  }
  return { kind: payload.kind, data, createdAt: payload.createdAt };
}

function createLocalBackup({ documents, userData, openPath, io = fs }) {
  const root = path.join(documents, 'Aladzan Corpora Apps');
  const product = path.join(root, 'ALCO Product Forge');
  const location = path.join(product, 'Backups');
  const paths = { project: path.join(location, 'Projects'), full: path.join(location, 'Full Backup') };
  const directories = [root, product, location, paths.project, paths.full];
  const marker = path.join(userData, 'forge-local-backup-initialized');
  const device = path.join(userData, 'forge-backup-device-id');
  let queue = Promise.resolve();
  function enqueue(operation) {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  }

  async function directory(target) {
    try {
      const entry = await io.lstat(target);
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('Folder backup harus berupa direktori biasa.');
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }

  async function inspect() {
    const initialized = await directory(marker);
    if (!(await io.stat(documents)).isDirectory()) throw new Error('Folder Documents tidak dapat digunakan.');
    let complete = true;
    for (const dir of directories) {
      if (!await directory(dir)) complete = false;
    }
    return { location, state: complete ? 'ready' : initialized ? 'missing' : 'first' };
  }

  async function prepare(recreate = false) {
    const { state } = await inspect();
    if (state === 'missing' && !recreate) throw new Error('Folder backup hilang. Konfirmasi pembuatan ulang.');
    for (const dir of directories) {
      try { await io.mkdir(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      if (!await directory(dir)) throw new Error('Folder backup tidak dapat disiapkan.');
    }
    try {
      await io.writeFile(path.join(root, 'BACA SAYA - PENTING.txt'), warning +
        '\r\nMembuat ulang folder tidak mengembalikan cadangan lama.\r\n', { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    await io.mkdir(marker, { recursive: true });
    return location;
  }

  async function read(file) {
    const handle = await io.open(file, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > LIMIT) throw new Error('File backup tidak valid atau melebihi 128 MiB.');
      const bytes = Buffer.alloc(stat.size + 1);
      let total = 0;
      while (total < bytes.length) {
        const { bytesRead } = await handle.read(bytes, total, bytes.length - total, null);
        if (!bytesRead) break;
        total += bytesRead;
      }
      if (total !== stat.size) throw new Error('Ukuran file berubah saat dibaca.');
      return bytes.subarray(0, total).toString('utf8');
    } finally {
      await handle.close();
    }
  }

  return {
    inspect,
    read: async (file) => decode(await read(file)),
    recreate: () => enqueue(() => prepare(true)),
    open: () => enqueue(async () => {
      if (await openPath(await prepare())) throw new Error('Folder backup gagal dibuka.');
    }),
    save: (kind, database, projectId) => enqueue(async () => {
      if (!Object.hasOwn(paths, kind)) throw new Error('Jenis backup tidak valid.');
      const data = businessData(database);
      if (kind === 'project') {
        data.projects = data.projects.filter(project => project.id === projectId);
        data.products = data.products.filter(product => product.projectId === projectId);
      }
      await prepare();
      try {
        await io.writeFile(device, randomUUID(), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      const payload = {
        appId: APP_ID, schemaVersion: 1, backupFormatVersion: 1, kind,
        createdAt: new Date().toISOString(), deviceId: await io.readFile(device, 'utf8'),
        backupId: randomUUID(), data,
      };
      const raw = JSON.stringify({ ...payload, checksum: hash(JSON.stringify(payload)) });
      decode(raw);
      const target = path.join(paths[kind], 'APF-' + kind + '-' +
        payload.createdAt.replace(/[:.]/g, '-') + '-' + payload.backupId + '.json');
      const temp = target + '.tmp';
      let published = false;
      const handle = await io.open(temp, 'wx', 0o600);
      try {
        try {
          await handle.writeFile(raw, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        if (await read(temp) !== raw) throw new Error('Verifikasi backup sementara gagal.');
        await io.link(temp, target);
        published = true;
        if (await read(target) !== raw) throw new Error('Verifikasi file backup gagal.');
        return target;
      } catch (error) {
        if (published) await io.unlink(target).catch(() => {});
        throw error;
      } finally {
        await io.unlink(temp).catch(() => {});
      }
    }),
    drain: () => queue,
  };
}

module.exports = { createLocalBackup, warning };
