const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');

const markerName = '.alco-project.json';
const categories = new Set(['Produk', 'Media Iklan', 'Media Konten']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i;
const invalidName = /[<>:"/\\|?*\x00-\x1f]/;
const validName = name => typeof name === 'string' && name.length > 0 && name.length <= 255 &&
  name !== '.' && name !== '..' && !/[ .]$/.test(name) && !invalidName.test(name) && !reserved.test(name);
const samePath = (left, right) => process.platform === 'win32'
  ? left.toLowerCase() === right.toLowerCase() : left === right;
const hold = message => new Error('HOLD: ' + message);

function folderLabel(name) {
  const label = (typeof name === 'string' ? name : '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim().slice(0, 80).replace(/[ .]+$/, '');
  return validName(label) && !label.startsWith('.') ? label : 'Proyek';
}

async function statIfPresent(target, io) {
  try { return await io.lstat(target); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

async function childDirectory(parent, name, io, create = false) {
  if (!validName(name)) throw hold('Nama folder proyek tidak valid.');
  const target = path.join(parent, name);
  if (create) {
    try { await io.mkdir(target); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const stat = await statIfPresent(target, io);
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink() || !samePath(await io.realpath(target), target)) {
    throw hold('Folder proyek atau kategori dialihkan atau bukan direktori biasa.');
  }
  return target;
}

async function readMarker(folder, io) {
  const target = path.join(folder, markerName);
  const stat = await statIfPresent(target, io);
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 ||
      !samePath(await io.realpath(target), target)) throw hold('Marker proyek tidak valid.');
  const file = await io.open(target, 'r');
  try {
    const opened = await file.stat();
    if (opened.dev !== stat.dev || opened.ino !== stat.ino) throw hold('Marker berubah selama resolusi.');
    const bytes = Buffer.alloc(1025);
    const { bytesRead } = await file.read(bytes);
    let data;
    try { data = JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')); } catch { /* invalid marker */ }
    if (bytesRead > 1024 || data?.schemaVersion !== 1 || typeof data.ecosystemProjectId !== 'string' ||
        !uuid.test(data.ecosystemProjectId)) {
      throw hold('Marker proyek rusak atau versinya tidak didukung.');
    }
    return data.ecosystemProjectId.toLowerCase();
  } finally { await file.close(); }
}

async function publishMarker(folder, id, io) {
  const temp = path.join(folder, '.alco-marker-' + randomUUID() + '.tmp');
  const file = await io.open(temp, 'wx');
  try {
    try {
      await file.writeFile(JSON.stringify({ schemaVersion: 1, ecosystemProjectId: id }));
      await file.sync();
    } finally { await file.close(); }
    await io.link(temp, path.join(folder, markerName));
    if (await readMarker(folder, io) !== id) throw hold('Marker proyek gagal diverifikasi.');
  } finally { await io.unlink(temp); }
}

async function acquireLegacyLock(lockPath, io) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const lock = await io.open(lockPath, 'wx');
      return async () => { try { await lock.close(); } finally { await io.unlink(lockPath); } };
    }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    await delay(50);
  }
  throw hold('Resolver proyek sedang digunakan atau menunggu pemulihan.');
}

const recoverableLock = 'alco-project-output-windows-pipe-v1\n';

async function acquireLock(lockPath, io) {
  if (process.platform !== 'win32') return acquireLegacyLock(lockPath, io);
  const key = createHash('sha256').update(lockPath.toLowerCase()).digest('hex');
  const pipe = '\\\\.\\pipe\\alco-project-output-' + key;
  let server;
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = createServer(socket => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        candidate.once('error', reject);
        candidate.listen({ path: pipe, exclusive: true }, resolve);
      });
      server = candidate;
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      await delay(50);
    }
  }
  if (!server) throw hold('Resolver proyek sedang digunakan.');
  const closePipe = () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  try {
    const stat = await statIfPresent(lockPath, io);
    if (stat) {
      // Only the exclusive pipe owner can recover our lock. Legacy locks have no owner proof.
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== Buffer.byteLength(recoverableLock) ||
          !samePath(await io.realpath(lockPath), lockPath) ||
          await io.readFile(lockPath, 'utf8') !== recoverableLock) {
        throw hold('Lock resolver lama atau tidak dikenal memerlukan pemeriksaan.');
      }
      await io.unlink(lockPath);
    }
    const temporary = lockPath + '.' + randomUUID() + '.tmp';
    const file = await io.open(temporary, 'wx');
    try {
      try {
        await file.writeFile(recoverableLock);
        await file.sync();
      } finally { await file.close(); }
      try { await io.link(temporary, lockPath); }
      catch (error) {
        if (error.code === 'EEXIST') throw hold('Resolver proyek sedang digunakan.');
        throw error;
      }
    } finally { await io.unlink(temporary); }
    return async () => { try { await io.unlink(lockPath); } finally { await closePipe(); } };
  } catch (error) {
    await closePipe();
    throw error;
  }
}

function createProjectOutput({ documents, io = fs }) {
  return async function resolve(project, { category, openOnly = false } = {}) {
    const rawId = project?.ecosystemProjectId;
    const binding = project?.projectOutputBinding;
    if (typeof rawId !== 'string' || !uuid.test(rawId)) throw hold('Identitas ekosistem proyek belum tersedia atau tidak valid.');
    if (binding !== undefined && !validName(binding)) throw hold('Metadata binding proyek tidak valid.');
    if (category !== undefined && !categories.has(category)) throw hold('Kategori output tidak valid.');
    const id = rawId.toLowerCase();
    const label = folderLabel(project.name);
    const suffix = label + ' - ' + id;
    const create = !binding && !openOnly;
    const base = await childDirectory(await io.realpath(documents()), 'Aladzan Corpora Apps', io, create);
    const root = base && await childDirectory(base, 'Projects', io, create);
    if (!root) throw hold('Root output proyek tidak ditemukan.');
    const lockPath = path.join(root, '.alco-' + id + '.lock');
    const release = await acquireLock(lockPath, io);
    try {
      const candidates = [label, suffix, binding].filter(Boolean);
      const matches = [];
      for (const entry of await io.readdir(root, { withFileTypes: true })) {
        const candidate = candidates.some(name => samePath(name, entry.name));
        if (!entry.isDirectory() && !candidate) continue;
        let folder;
        try { folder = await childDirectory(root, entry.name, io); }
        catch (error) {
          if (candidate || !error.message.startsWith('HOLD:')) throw error;
          continue;
        }
        if (!folder) continue;
        let marker;
        try { marker = await readMarker(folder, io); }
        catch (error) {
          if (candidate || !error.message.startsWith('HOLD:')) throw error;
          continue;
        }
        if (marker === id) matches.push(folder);
        else if (binding && samePath(binding, entry.name)) throw hold('Folder binding memiliki marker yang hilang atau berbeda.');
      }
      if (matches.length > 1) throw hold('Lebih dari satu folder memiliki identitas proyek ini.');
      let folder = matches[0];
      if (!folder && !create) throw hold('Folder proyek yang terhubung tidak ditemukan.');
      if (!folder) {
        for (const name of [label, suffix, suffix + ' - ' + randomUUID()]) {
          const candidate = path.join(root, name);
          try { await io.mkdir(candidate); }
          catch (error) { if (error.code === 'EEXIST') continue; throw error; }
          folder = await childDirectory(root, name, io);
          try { await publishMarker(folder, id, io); }
          catch (error) {
            // A nonempty directory or a published marker is left for recovery.
            try { await io.rmdir(folder); } catch { /* recovery requires review */ }
            throw error;
          }
          break;
        }
        if (!folder) throw hold('Nama folder proyek bentrok.');
      }
      folder = await childDirectory(root, path.basename(folder), io);
      if (!folder || await readMarker(folder, io) !== id) throw hold('Identitas folder berubah selama resolusi.');
      const location = category === undefined ? folder : await childDirectory(folder, category, io, !openOnly);
      if (!location) throw hold('Folder kategori tidak ditemukan.');
      return { location, binding: path.basename(folder) };
    } finally {
      await release();
    }
  };
}

const allowedOutputExtensions = new Set(['.pdf', '.xlsx', '.docx', '.txt']);
const maxOutputBytes = 64 * 1024 * 1024;

function normalizeOutputBytes(rawBytes) {
  let buf;
  if (Buffer.isBuffer(rawBytes)) {
    buf = rawBytes;
  } else if (rawBytes instanceof ArrayBuffer) {
    buf = Buffer.from(rawBytes);
  } else if (ArrayBuffer.isView(rawBytes)) {
    buf = Buffer.from(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  } else {
    throw hold('Data file ekspor tidak valid.');
  }
  if (buf.byteLength === 0 || buf.byteLength > maxOutputBytes) {
    throw hold('Ukuran file ekspor kosong atau melebihi batas 64 MiB.');
  }
  return buf;
}

function validateOutputFilename(filename) {
  if (!validName(filename) || filename.startsWith('.')) {
    throw hold('Nama file ekspor tidak valid.');
  }
  const ext = path.extname(filename).toLowerCase();
  if (!allowedOutputExtensions.has(ext)) {
    throw hold(`Ekstensi file ekspor "${ext || '(tanpa ekstensi)'}" tidak diizinkan.`);
  }
  const stem = path.basename(filename, ext);
  if (!stem || !validName(stem + ext)) {
    throw hold('Nama dasar file ekspor tidak valid.');
  }
  return { stem, ext };
}

function createProjectOutputWriter({ documents, resolve, io = fs }) {
  const resolveFn = resolve || createProjectOutput({ documents, io });
  return async function saveFile(project, { category = 'Produk', filename, bytes, expectedEcosystemProjectId, expectedBinding } = {}) {
    if (!categories.has(category)) throw hold('Kategori output tidak valid.');
    if (expectedEcosystemProjectId !== undefined) {
      if (typeof expectedEcosystemProjectId !== 'string' || !uuid.test(expectedEcosystemProjectId) ||
          typeof project?.ecosystemProjectId !== 'string' ||
          project.ecosystemProjectId.toLowerCase() !== expectedEcosystemProjectId.toLowerCase()) {
        throw hold('Identitas ekosistem proyek berubah sebelum file disimpan.');
      }
    }
    if (expectedBinding !== undefined) {
      if (typeof project?.projectOutputBinding !== 'string' ||
          !samePath(String(project.projectOutputBinding), String(expectedBinding))) {
        throw hold('Binding folder proyek berubah atau belum tersimpan terverifikasi di database.');
      }
    } else if (project?.projectOutputBinding !== undefined) {
      throw hold('Binding folder proyek berubah sebelum file disimpan.');
    }

    const payloadBuffer = normalizeOutputBytes(bytes);
    const { stem, ext } = validateOutputFilename(filename);

    const resolved = await resolveFn(project, { category, openOnly: false });
    if (expectedBinding !== undefined && !samePath(String(resolved.binding), String(expectedBinding))) {
      throw hold('Folder tujuan tidak sesuai dengan binding folder proyek yang terverifikasi.');
    }
    const categoryDir = await io.realpath(resolved.location);
    const dirStat = await statIfPresent(categoryDir, io);
    if (!dirStat || !dirStat.isDirectory() || dirStat.isSymbolicLink() || !samePath(categoryDir, resolved.location)) {
      throw hold('Folder tujuan output proyek tidak valid atau dialihkan.');
    }

    const expectedSha256 = createHash('sha256').update(payloadBuffer).digest('hex');

    for (let attempt = 0; attempt < 500; attempt++) {
      const candidateName = attempt === 0 ? `${stem}${ext}` : `${stem} (${attempt + 1})${ext}`;
      if (!validName(candidateName)) throw hold('Nama file tujuan tidak valid.');
      const targetPath = path.join(categoryDir, candidateName);
      const resolvedTarget = path.resolve(targetPath);
      if (!resolvedTarget.startsWith(`${categoryDir}${path.sep}`)) {
        throw hold('Lokasi penyimpanan keluar dari folder kategori proyek.');
      }
      if (await statIfPresent(targetPath, io)) {
        continue;
      }

      const tempName = `.alco-output-${randomUUID()}.tmp`;
      const tempPath = path.join(categoryDir, tempName);
      const tempHandle = await io.open(tempPath, 'wx');
      let linked = false;
      try {
        try {
          await tempHandle.writeFile(payloadBuffer);
          await tempHandle.sync();
        } finally {
          await tempHandle.close();
        }
        try {
          await io.link(tempPath, targetPath);
          linked = true;
        } catch (error) {
          if (error.code === 'EEXIST') continue;
          throw error;
        }
      } finally {
        try { await io.unlink(tempPath); } catch { /* ignore cleanup miss */ }
      }

      if (!linked) continue;

      const savedStat = await statIfPresent(targetPath, io);
      if (!savedStat || !savedStat.isFile() || savedStat.isSymbolicLink() ||
          !samePath(await io.realpath(targetPath), targetPath)) {
        throw hold('File hasil ekspor gagal diverifikasi pada disk.');
      }
      const readBack = await io.readFile(targetPath);
      const actualSha256 = createHash('sha256').update(readBack).digest('hex');
      if (readBack.byteLength !== payloadBuffer.byteLength || actualSha256 !== expectedSha256) {
        throw hold('Verifikasi isi file ekspor gagal setelah penulisan.');
      }

      return {
        location: targetPath,
        directory: categoryDir,
        filename: candidateName,
        binding: resolved.binding,
        bytesWritten: readBack.byteLength,
        sha256: actualSha256,
      };
    }

    throw hold('Terlalu banyak file duplikat pada folder tujuan.');
  };
}

function registerProjectOutput({ ipcMain, channel, authorize, readProject, resolve, openPath }) {
  ipcMain.handle(channel, async (event, projectId, action, category) => {
    authorize(event);
    if (typeof projectId !== 'string' || !projectId.trim() || projectId === '.' || projectId === '..' || projectId.length > 256 ||
        /[\/\\\x00-\x1f]/.test(projectId) || !['resolve', 'open'].includes(action) ||
        (category !== undefined && !categories.has(category))) throw hold('Permintaan folder tidak valid.');
    const project = await readProject(projectId);
    if (!project) throw hold('Proyek tidak ditemukan.');
    if (action === 'open' && !project.projectOutputBinding) throw hold('Binding proyek belum tersimpan.');
    authorize(event);
    const result = await resolve(project, { category, openOnly: action === 'open' });
    if (action === 'open') {
      authorize(event);
      if (await openPath(result.location)) throw new Error('Folder proyek gagal dibuka.');
    }
    return result;
  });
}

function registerProjectOutputSave({ ipcMain, channel, authorize, readProject, saveFile }) {
  ipcMain.handle(channel, async (event, request) => {
    authorize(event);
    const projectId = request?.projectId;
    const category = request?.category;
    const filename = request?.filename;
    const bytes = request?.bytes;
    const expectedEcosystemProjectId = request?.expectedEcosystemProjectId;
    const expectedBinding = request?.expectedBinding;

    if (typeof projectId !== 'string' || !projectId.trim() || projectId === '.' || projectId === '..' || projectId.length > 256 ||
        /[\/\\\x00-\x1f]/.test(projectId) || !categories.has(category)) {
      throw hold('Permintaan penyimpanan output proyek tidak valid.');
    }
    if (typeof expectedEcosystemProjectId !== 'string' || !uuid.test(expectedEcosystemProjectId)) {
      throw hold('Identitas ekosistem proyek wajib disertakan sebelum menyimpan file.');
    }
    if (typeof expectedBinding !== 'string' || !validName(expectedBinding)) {
      throw hold('Binding folder proyek wajib tersimpan dan terverifikasi sebelum menyimpan file.');
    }

    const project = await readProject(projectId);
    if (!project) throw hold('Proyek tidak ditemukan di database.');
    if (typeof project.projectOutputBinding !== 'string' || !validName(project.projectOutputBinding)) {
      throw hold('Binding folder proyek belum tersimpan di database.');
    }
    authorize(event);
    const saved = await saveFile(project, {
      category,
      filename,
      bytes,
      expectedEcosystemProjectId,
      expectedBinding,
    });
    authorize(event);
    return saved;
  });
}

module.exports = {
  createProjectOutput,
  createProjectOutputWriter,
  registerProjectOutput,
  registerProjectOutputSave,
};
