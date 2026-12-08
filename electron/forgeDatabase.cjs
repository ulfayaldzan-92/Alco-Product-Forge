const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const APP_ID = 'ai.alco.productforge';
const LIMIT = 128 * 1024 * 1024;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;

function validateRows(rows, validate) {
  if (!Array.isArray(rows)) return false;
  const ids = new Set();
  return rows.every((row) => {
    if (!record(row) || !text(row.id) || ids.has(row.id) || !validate(row)) return false;
    ids.add(row.id);
    return true;
  });
}

function validate(data) {
  if (!record(data) || data.appId !== APP_ID || data.schemaVersion !== 1 ||
      !validateRows(data.projects, (row) => text(row.name) && record(row.brandIntelligence)) ||
      !validateRows(data.products, (row) => text(row.projectId) && text(row.title) &&
        text(row.type) && typeof row.content === 'string')) {
    throw new Error('Format database Product Forge tidak valid.');
  }
  return { appId: APP_ID, schemaVersion: 1, projects: data.projects, products: data.products };
}

function parse(raw) {
  if (Buffer.byteLength(raw) > LIMIT) throw new Error('Database melebihi batas 128 MiB.');
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new SyntaxError('File database bukan JSON yang valid.');
  }
  return validate(value);
}

function mergeRows(before, incoming) {
  const rows = new Map(before.map((row) => [row.id, row]));
  for (const row of incoming) {
    if (rows.has(row.id) && !isDeepStrictEqual(rows.get(row.id), row)) {
      throw new Error('Ada ID proyek atau produk yang sama dengan isi berbeda. Data aktif tidak ditimpa.');
    }
    rows.set(row.id, row);
  }
  return [...rows.values()];
}

function createDatabase(userData, { io = fs } = {}) {
  const dir = path.join(userData, 'forge-storage');
  const file = path.join(dir, 'database-v1.json');
  let queue = Promise.resolve();
  const enqueue = (operation) => {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  };

  async function readRaw(target) {
    try {
      if ((await io.stat(target)).size > LIMIT) throw new Error('Database melebihi batas 128 MiB.');
      return await io.readFile(target, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function replace(target, raw) {
    const temp = path.join(dir, randomUUID() + '.tmp');
    try {
      const handle = await io.open(temp, 'wx', 0o600);
      try {
        await handle.writeFile(raw, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (await readRaw(temp) !== raw) throw new Error('Verifikasi file sementara gagal.');
      await io.rename(temp, target);
      return await readRaw(target) === raw;
    } finally {
      await io.unlink(temp).catch(() => {});
    }
  }

  async function snapshot(raw, label) {
    const target = path.join(dir, label + '-' + randomUUID() + '.json');
    if (!await replace(target, raw)) throw new Error('Verifikasi snapshot gagal.');
  }

  async function commit(data, before, backupLabel) {
    const raw = JSON.stringify(validate(data));
    parse(raw);
    await io.mkdir(dir, { recursive: true, mode: 0o700 });
    if (before !== null && backupLabel) await snapshot(before, backupLabel);
    // Keep a verified recovery copy until the replacement passes readback.
    const recovery = path.join(dir, 'pending-rollback.json');
    if (await readRaw(recovery) !== null) throw new Error('Terdapat pemulihan database yang belum selesai.');
    if (before !== null && !await replace(recovery, before)) throw new Error('Verifikasi rollback gagal.');
    try {
      if (!await replace(file, raw)) throw new Error('Verifikasi database gagal.');
    } catch (error) {
      if (await readRaw(file) !== before) {
        if (before === null) {
          await io.unlink(file);
        } else if (!await replace(file, before)) {
          throw new Error('Rollback gagal. Salinan sebelumnya tersedia di pending-rollback.json.');
        }
      }
      if (before !== null) await io.unlink(recovery);
      throw error;
    }
    if (before !== null) await io.unlink(recovery);
    return data;
  }

  return {
    load: (discover) => enqueue(async () => {
      const recovery = path.join(dir, 'pending-rollback.json');
      const previous = await readRaw(recovery);
      const raw = await readRaw(file);
      if (previous !== null) {
        parse(previous);
        // An interrupted atomic replacement leaves either the old or the new file.
        // If the active bytes fail validation, preserve them and verify rollback.
        let activeValid = raw !== null;
        if (activeValid) {
          try { parse(raw); } catch { activeValid = false; }
        }
        if (!activeValid) {
          if (raw !== null) await snapshot(raw, 'damaged-active');
          if (!await replace(file, previous)) throw new Error('Rollback database gagal diverifikasi.');
        }
        await io.unlink(recovery);
        return parse(activeValid ? raw : previous);
      }
      if (raw !== null) return parse(raw);
      const sources = await discover();
      if (sources.length === 0) return null;
      await io.mkdir(dir, { recursive: true, mode: 0o700 });
      let projects = [];
      let products = [];
      const records = sources.map(source => validate({ appId: APP_ID, schemaVersion: 1, ...source }));
      for (const data of records) await snapshot(JSON.stringify(data), 'legacy-origin');
      for (const data of records) {
        projects = mergeRows(projects, data.projects);
        products = mergeRows(products, data.products);
      }
      return commit({ appId: APP_ID, schemaVersion: 1, projects, products }, null);
    }),
    save: (data, restore = false) => enqueue(async () => {
      const before = await readRaw(file);
      if (before !== null) parse(before);
      return commit(data, before, restore ? 'before-restore' : undefined);
    }),
    restore: (incoming, expected) => enqueue(async () => {
      const before = await readRaw(file);
      if (before === null) throw new Error('Simpan database sebelum restore.');
      const active = parse(before);
      if (!isDeepStrictEqual(active, validate(expected))) {
        throw new Error('Database berubah saat restore. Ulangi setelah perubahan tersimpan.');
      }
      const data = {
        ...active,
        projects: mergeRows(active.projects, incoming.projects),
        products: mergeRows(active.products, incoming.products),
      };
      return commit(data, before, 'before-restore');
    }),
    drain: () => queue,
  };
}

module.exports = { APP_ID, createDatabase, parse, mergeRows };
