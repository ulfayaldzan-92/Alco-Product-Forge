const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { APP_ID, createDatabase } = require('../electron/forgeDatabase.cjs');
const { createLocalBackup } = require('../electron/forgeLocalBackup.cjs');

const project = { id: 'p', name: 'Project', brandIntelligence: { offer: 'Test' },
  ecosystemProjectId: '12345678-1234-4234-8234-123456789abc', projectOutputBinding: 'Project' };
const product = { id: 'a', projectId: 'p', title: 'Title', type: 'ebook', content: 'Test', coverImage: 'data:image/png;base64,AAAA' };
const data = (projects = [project], products = [product]) => ({ appId: APP_ID, schemaVersion: 1, projects, products });
const missing = (file) => assert.rejects(fs.stat(file), { code: 'ENOENT' });

async function fixture(t, io) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apf-backup-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const documents = path.join(dir, 'Redirected Documents');
  const userData = path.join(dir, 'profile');
  const root = path.join(documents, 'Aladzan Corpora Apps');
  await Promise.all([fs.mkdir(userData), fs.mkdir(root, { recursive: true })]);
  const opened = [];
  const backup = createLocalBackup({ documents, userData, io, openPath: async (location) => { opened.push(location); } });
  const { location } = await backup.inspect();
  return { backup, dir, root, documents, userData, location, opened };
}

test('writes unique scoped project and full backups under redirected Documents, and opens the folder', async (t) => {
  const { backup, root, location, opened } = await fixture(t);
  const note = path.join(root, 'BACA SAYA - PENTING.txt');
  await fs.writeFile(note, 'existing guide');
  const otherProduct = path.join(root, 'ALCO Creative System', 'Backups');
  await fs.mkdir(otherProduct, { recursive: true });
  await fs.writeFile(path.join(otherProduct, 'existing.json'), 'ACS');
  const other = { ...project, id: 'q' };
  const all = data([project, other]);
  const protectedData = { ...all, projects: [{ ...project, brandIntelligence: { ...project.brandIntelligence, api_key: 'PRIVATE' } }, other],
    license: 'PRIVATE' };
  const [projectFile, fullFile, second] = await Promise.all([
    backup.save('project', protectedData, 'p'), backup.save('full', all), backup.save('full', all),
  ]);
  assert.equal(path.dirname(projectFile), path.join(location, 'Projects'));
  assert.equal(path.dirname(fullFile), path.join(location, 'Full Backup'));
  assert.notEqual(fullFile, second);
  assert.equal((await fs.readFile(projectFile, 'utf8')).includes('PRIVATE'), false);
  assert.deepEqual((await backup.read(projectFile)).data, data());
  assert.deepEqual((await backup.read(fullFile)).data, all);
  const first = JSON.parse(await fs.readFile(projectFile, 'utf8'));
  const next = JSON.parse(await fs.readFile(fullFile, 'utf8'));
  assert.equal(first.deviceId, next.deviceId);
  await backup.open();
  assert.deepEqual(opened, [location]);
  assert.equal(await fs.readFile(note, 'utf8'), 'existing guide');
  assert.equal(await fs.readFile(path.join(otherProduct, 'existing.json'), 'utf8'), 'ACS');
});

test('missing initialized folder requires explicit recreation and does not recreate old files', async (t) => {
  const { backup, location } = await fixture(t);
  assert.equal((await backup.inspect()).state, 'first');
  const file = await backup.save('full', data());
  const folder = path.dirname(file);
  await fs.rename(folder, path.join(location, 'moved'));
  assert.equal((await backup.inspect()).state, 'missing');
  await assert.rejects(backup.save('full', data()), /hilang/);
  await assert.rejects(backup.open(), /hilang/);
  await missing(folder);
  await backup.recreate();
  assert.equal((await backup.inspect()).state, 'ready');
  assert.deepEqual(await fs.readdir(folder), []);
  assert.deepEqual((await backup.read(path.join(location, 'moved', path.basename(file)))).data, data());
});

test('rejects damaged, oversized and foreign backup and accepts legacy JSON', async (t) => {
  const { backup, dir } = await fixture(t);
  const file = await backup.save('full', data());
  const raw = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, raw.replace('"Title"', '"Other"'));
  await assert.rejects(backup.read(file), /checksum/);
  await fs.truncate(file, 128 * 1024 * 1024 + 1);
  await assert.rejects(backup.read(file), /128 MiB/);
  const legacy = path.join(dir, 'legacy.json');
  await fs.writeFile(legacy, JSON.stringify(data()));
  assert.deepEqual(await backup.read(legacy), { kind: 'legacy', data: data() });
  await fs.writeFile(legacy, JSON.stringify({ ...data(), appId: 'other' }));
  await assert.rejects(backup.read(legacy), /tidak valid/);
});

test('rejects linked folders and cleans temporary files on failed publication', async (t) => {
  const io = { ...fs, link: async () => { throw Object.assign(new Error('write denied'), { code: 'EACCES' }); } };
  const { backup, dir, root, location } = await fixture(t, io);
  await assert.rejects(backup.save('full', data()), /write denied/);
  assert.deepEqual(await fs.readdir(path.join(location, 'Full Backup')), []);
  await assert.rejects(backup.save('../outside', data()), /Jenis backup/);
  const productDir = path.join(root, 'ALCO Product Forge');
  const spare = path.join(dir, 'elsewhere');
  await fs.mkdir(spare);
  await fs.rename(productDir, productDir + '-moved');
  await fs.symlink(spare, productDir, 'junction');
  await assert.rejects(backup.save('full', data()), /direktori biasa/);
  assert.deepEqual(await fs.readdir(spare), []);
});

test('restores on another profile with snapshot and rejects collisions and stale restore previews', async (t) => {
  const { backup, dir } = await fixture(t);
  const file = await backup.save('project', data(), 'p');
  const incoming = (await backup.read(file)).data;
  const target = path.join(dir, 'another-profile');
  const db = createDatabase(target);
  const active = data([{ ...project, id: 'q' }], []);
  await db.save(active);
  await assert.rejects(db.restore(incoming, data([], [])), /berubah/);
  const restored = await db.restore(incoming, active);
  assert.deepEqual(restored, data([...active.projects, project]));
  const storage = path.join(target, 'forge-storage');
  const snapshot = (await fs.readdir(storage)).find(name => name.startsWith('before-restore-'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(storage, snapshot), 'utf8')), active);
  await assert.rejects(db.restore(data([{ ...project, name: 'Conflict' }]), restored), /sama/);
  assert.deepEqual(await createDatabase(target).load(async () => []), restored);
});
