const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { APP_ID, createDatabase } = require('../electron/forgeDatabase.cjs');
const { discoverOrigins } = require('../electron/forgeLegacyStorage.cjs');

const empty = async () => [];
const project = { id: 'p', name: 'Project', brandIntelligence: { offer: 'Test' } };
const product = { id: 'a', projectId: 'p', title: 'Product', type: 'ebook', content: 'Body',
  audioUrl: 'data:audio/mp3;base64,AQI=' };
const data = (projects = [project], products = [product]) => ({ appId: APP_ID, schemaVersion: 1, projects, products });

async function fixture(t) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'apf-database-test-'));
  t.after(() => fs.rm(profile, { recursive: true, force: true }));
  const dir = path.join(profile, 'forge-storage');
  return { profile, dir, file: path.join(dir, 'database-v1.json') };
}

test('cold start and projects/products survive a new process with the same profile', async (t) => {
  const { profile } = await fixture(t);
  const store = createDatabase(profile);
  assert.equal(await store.load(empty), null);
  await store.save(data());
  const child = spawnSync(process.execPath, ['-e',
    'require(process.argv[1]).createDatabase(process.argv[2]).load(() => { throw Error("Origin is irrelevant"); }).then(value => console.log(JSON.stringify(value))).catch(error => { console.error(error); process.exitCode = 1; });',
    require.resolve('../electron/forgeDatabase.cjs'), profile], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), data());
});

test('migrates both legacy keys and snapshots source data before any active write', async (t) => {
  const { profile, dir } = await fixture(t);
  const legacyProjects = { projects: [project], products: [] };
  const legacyProducts = { projects: [], products: [product] };
  const store = createDatabase(profile);
  assert.deepEqual(await store.load(async () => [legacyProjects, legacyProducts]), data());
  assert.deepEqual(legacyProjects.projects, [project]);
  assert.equal((await fs.readdir(dir)).filter(name => name.startsWith('legacy-origin-')).length, 2);
  assert.deepEqual(await store.load(() => assert.fail('Unexpected migration')), data());
});

test('legacy conflicts preserve snapshots without initializing the database', async (t) => {
  const { profile, file, dir } = await fixture(t);
  const store = createDatabase(profile);
  await assert.rejects(store.load(async () => [data(), data([{ ...project, name: 'Different' }])]), /sama/);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.equal((await fs.readdir(dir)).length, 2);
});

test('origin discovery uses actual metadata and does not select port-like input elsewhere', async (t) => {
  const { profile } = await fixture(t);
  const dir = path.join(profile, 'Local Storage', 'leveldb');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, '000001.ldb'), 'META:http://127.0.0.1:41987\x00http://127.0.0.1:41988');
  assert.deepEqual([...await discoverOrigins(profile, 'http://127.0.0.1:42990')], [
    'http://127.0.0.1:42990', 'http://127.0.0.1:41987',
  ]);
});

test('serializes saves and keeps a verified pre-restore snapshot', async (t) => {
  const { profile, dir } = await fixture(t);
  const store = createDatabase(profile);
  const newer = data([project], [{ ...product, content: 'New' }]);
  await Promise.all([store.save(data()), store.save(newer, true)]);
  assert.deepEqual(await store.load(empty), newer);
  const name = (await fs.readdir(dir)).find(name => name.startsWith('before-restore-'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, name), 'utf8')), data());
});

test('rejects malformed or corrupt data and leaves active bytes alone', async (t) => {
  const { profile, file } = await fixture(t);
  const store = createDatabase(profile);
  await store.save(data());
  await assert.rejects(store.save(data([project, project])), /tidak valid/);
  await assert.rejects(store.save({ ...data(), schemaVersion: 9 }), /tidak valid/);
  assert.deepEqual(await store.load(empty), data());
  await fs.writeFile(file, '{"appId":');
  await assert.rejects(store.load(empty), SyntaxError);
  await assert.rejects(store.save(data()), SyntaxError);
  assert.equal(await fs.readFile(file, 'utf8'), '{"appId":');
});

test('write denial keeps the last verified database and permits retry', async (t) => {
  const { profile, file } = await fixture(t);
  const store = createDatabase(profile);
  await store.save(data());
  const newer = data([], []);
  const blocked = createDatabase(profile, { io: { ...fs, rename: async (from, to) => {
    if (to === file) throw Object.assign(new Error('Access denied'), { code: 'EACCES' });
    return fs.rename(from, to);
  } } });
  await assert.rejects(blocked.save(newer), { code: 'EACCES' });
  assert.deepEqual(await blocked.load(empty), data());
  await store.save(newer);
  assert.deepEqual(await store.load(empty), newer);
});

test('post-rename readback mismatch restores previous bytes', async (t) => {
  const { profile, file } = await fixture(t);
  await createDatabase(profile).save(data());
  let corruptNext = true;
  const store = createDatabase(profile, { io: { ...fs, rename: async (from, to) => {
    await fs.rename(from, to);
    if (to === file && corruptNext) {
      corruptNext = false;
      await fs.writeFile(to, '{}');
    }
  } } });
  await assert.rejects(store.save(data([], []), true), /Verifikasi database gagal/);
  assert.deepEqual(await store.load(empty), data());
});

test('interrupted transaction recovers old data and preserves a corrupt active file', async (t) => {
  const { profile, dir, file } = await fixture(t);
  const store = createDatabase(profile);
  await store.save(data());
  await fs.copyFile(file, path.join(dir, 'pending-rollback.json'));
  await fs.writeFile(file, '{');
  assert.deepEqual(await createDatabase(profile).load(empty), data());
  const name = (await fs.readdir(dir)).find(name => name.startsWith('damaged-active-'));
  assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), '{');
});

test('full export and restore retain projects, products, media, and unrelated data', async () => {
  const { makeBackup, parseBackup, mergeDatabase } = await import('../src/lib/forgeBackup.ts');
  const exported = JSON.stringify(makeBackup([project], [product]));
  const incoming = parseBackup(JSON.parse(exported));
  const unrelated = { ...project, id: 'other' };
  assert.deepEqual(mergeDatabase(makeBackup([unrelated], []), incoming), data([unrelated, project]));
  assert.throws(() => mergeDatabase(makeBackup([{ ...project, name: 'Different' }], []), incoming), /sama/);
  assert.throws(() => parseBackup({ ...incoming, products: [product, product] }), /tidak valid/);
});

test('web restore rolls back projects if writing products hits quota', async () => {
  const { restoreWebDatabase } = await import('../src/lib/forgeBackup.ts');
  const old = new Map([['alco_forge_projects_v2', '[]'], ['alco_forge_products_v2', '[]']]);
  const storage = {
    getItem: (key) => old.get(key) ?? null,
    setItem: (key, value) => {
      if (key === 'alco_forge_products_v2') throw new Error('Quota exceeded');
      old.set(key, value);
    },
    removeItem: (key) => old.delete(key),
  };
  assert.throws(() => restoreWebDatabase(storage, data()), /Quota exceeded/);
  assert.deepEqual([...old.values()], ['[]', '[]']);
});
