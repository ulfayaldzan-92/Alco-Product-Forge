const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const { registerHooks } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const candidate = resolvePath(dirname(fileURLToPath(context.parentURL)), `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { dirname, resolve: resolvePath } = path;
const {
  createProjectOutput,
  createProjectOutputWriter,
  registerProjectOutputSave,
} = require('../electron/projectOutput.cjs');
const {
  captureProjectExportSnapshot,
  deliverProductExport,
  executeDesktopProductSave,
} = require('../src/lib/desktopProductExport.ts');
const { makeBackup } = require('../src/lib/forgeBackup.ts');

async function createTempDocuments(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apf-output-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const documents = path.join(dir, 'Documents');
  await fs.mkdir(documents, { recursive: true });
  return { dir, documents };
}

test('createProjectOutputWriter saves PDF, XLSX, DOCX, TXT to project Produk folder without overwriting', async (t) => {
  const { documents } = await createTempDocuments(t);
  const resolveProjectDir = createProjectOutput({ documents: () => documents });
  const saveFile = createProjectOutputWriter({
    documents: () => documents,
    resolve: resolveProjectDir,
  });

  const resolved = await resolveProjectDir({
    id: 'proj-1',
    name: 'Brand Alpha',
    ecosystemProjectId: '11111111-2222-4333-8444-555555555555',
  });
  const project = {
    id: 'proj-1',
    name: 'Brand Alpha',
    ecosystemProjectId: '11111111-2222-4333-8444-555555555555',
    projectOutputBinding: resolved.binding,
  };

  const samples = [
    { filename: 'Modul Utama.pdf', bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]) },
    { filename: 'Tracker.xlsx', bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]) },
    { filename: 'Template.docx', bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x03, 0x04]) },
    { filename: 'Prompt Pack.txt', bytes: new TextEncoder().encode('PROMPT 1: Uji coba') },
  ];

  const expectedDir = path.join(documents, 'Aladzan Corpora Apps', 'Projects', 'Brand Alpha', 'Produk');

  for (const sample of samples) {
    const saved = await saveFile(project, {
      category: 'Produk',
      filename: sample.filename,
      bytes: sample.bytes,
      expectedEcosystemProjectId: project.ecosystemProjectId,
      expectedBinding: project.projectOutputBinding,
    });
    assert.equal(saved.directory, expectedDir);
    assert.equal(saved.filename, sample.filename);
    assert.equal(saved.location, path.join(expectedDir, sample.filename));
    assert.equal(saved.binding, 'Brand Alpha');
    assert.equal(saved.bytesWritten, sample.bytes.byteLength);
    assert.equal(saved.sha256, createHash('sha256').update(sample.bytes).digest('hex'));

    const onDisk = await fs.readFile(saved.location);
    assert.deepEqual(onDisk, Buffer.from(sample.bytes));
  }

  // Exporting the same filename twice must never overwrite existing files
  const firstBytes = Buffer.from(samples[0].bytes);
  const secondBytes = new TextEncoder().encode('%PDF-1.7 revised copy');
  const thirdBytes = new TextEncoder().encode('%PDF-1.7 third copy');

  const secondSave = await saveFile(project, {
    category: 'Produk',
    filename: 'Modul Utama.pdf',
    bytes: secondBytes,
    expectedEcosystemProjectId: project.ecosystemProjectId,
    expectedBinding: 'Brand Alpha',
  });
  const thirdSave = await saveFile(project, {
    category: 'Produk',
    filename: 'Modul Utama.pdf',
    bytes: thirdBytes,
    expectedEcosystemProjectId: project.ecosystemProjectId,
    expectedBinding: 'Brand Alpha',
  });

  assert.equal(secondSave.filename, 'Modul Utama (2).pdf');
  assert.equal(thirdSave.filename, 'Modul Utama (3).pdf');
  assert.deepEqual(await fs.readFile(path.join(expectedDir, 'Modul Utama.pdf')), firstBytes);
  assert.deepEqual(await fs.readFile(secondSave.location), Buffer.from(secondBytes));
  assert.deepEqual(await fs.readFile(thirdSave.location), Buffer.from(thirdBytes));
});

test('createProjectOutputWriter rejects invalid names, symlinks, non-allowlisted extensions, and identity mismatches', async (t) => {
  const { dir, documents } = await createTempDocuments(t);
  const resolveProjectDir = createProjectOutput({ documents: () => documents });
  const saveFile = createProjectOutputWriter({
    documents: () => documents,
    resolve: resolveProjectDir,
  });

  const project = {
    id: 'proj-sec',
    name: 'Secure Brand',
    ecosystemProjectId: '22222222-3333-4444-8555-666666666666',
  };

  await assert.rejects(
    saveFile(project, { filename: '../escape.pdf', bytes: Buffer.from('abc') }),
    /HOLD: Nama file ekspor tidak valid/
  );
  await assert.rejects(
    saveFile(project, { filename: '.alco-project.json', bytes: Buffer.from('abc') }),
    /HOLD: Nama file ekspor tidak valid/
  );
  await assert.rejects(
    saveFile(project, { filename: 'malware.exe', bytes: Buffer.from('abc') }),
    /HOLD: Ekstensi file ekspor "\.exe" tidak diizinkan/
  );
  await assert.rejects(
    saveFile(project, { filename: 'con.pdf', bytes: Buffer.from('abc') }),
    /HOLD: Nama file ekspor tidak valid/
  );
  await assert.rejects(
    saveFile(project, { filename: 'ok.pdf', bytes: new Uint8Array(0) }),
    /HOLD: Ukuran file ekspor kosong/
  );
  await assert.rejects(
    saveFile(project, { filename: 'ok.pdf', category: 'Media Lain', bytes: Buffer.from('abc') }),
    /HOLD: Kategori output tidak valid/
  );
  await assert.rejects(
    saveFile(project, {
      filename: 'ok.pdf',
      bytes: Buffer.from('abc'),
      expectedEcosystemProjectId: '99999999-9999-4999-8999-999999999999',
    }),
    /HOLD: Identitas ekosistem proyek berubah/
  );

  // Symlinked Produk folder must fail closed
  const projectRoot = path.join(documents, 'Aladzan Corpora Apps', 'Projects', 'Symlink Brand');
  const outsideTarget = path.join(dir, 'outside');
  await fs.mkdir(projectRoot, { recursive: true });
  await fs.mkdir(outsideTarget, { recursive: true });
  await fs.writeFile(
    path.join(projectRoot, '.alco-project.json'),
    JSON.stringify({ schemaVersion: 1, ecosystemProjectId: '33333333-4444-4555-8666-777777777777' })
  );
  await fs.symlink(outsideTarget, path.join(projectRoot, 'Produk'));

  await assert.rejects(
    saveFile(
      {
        id: 'proj-sym',
        name: 'Symlink Brand',
        ecosystemProjectId: '33333333-4444-4555-8666-777777777777',
      },
      { filename: 'safe.pdf', bytes: Buffer.from('abc') }
    ),
    /HOLD:/
  );
});

test('registerProjectOutputSave enforces IPC authorization, project lookup, expectedEcosystemProjectId, and persisted binding', async (t) => {
  const { documents } = await createTempDocuments(t);
  const resolveProjectDir = createProjectOutput({ documents: () => documents });
  const saveFile = createProjectOutputWriter({
    documents: () => documents,
    resolve: resolveProjectDir,
  });

  const handlers = new Map();
  const fakeIpcMain = {
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
  };

  let projectRecord = {
    id: 'ipc-proj',
    name: 'IPC Brand',
    ecosystemProjectId: '44444444-5555-4666-8777-888888888888',
  };

  registerProjectOutputSave({
    ipcMain: fakeIpcMain,
    channel: 'forge-project-output:save',
    authorize(event) {
      if (!event?.trusted) throw new Error('Akses ditolak');
    },
    async readProject(id) {
      return id === projectRecord.id ? projectRecord : null;
    },
    saveFile,
  });

  const handler = handlers.get('forge-project-output:save');
  assert.equal(typeof handler, 'function');

  await assert.rejects(
    handler({ trusted: false }, {
      projectId: 'ipc-proj',
      category: 'Produk',
      filename: 'test.pdf',
      bytes: new Uint8Array([1, 2, 3]),
      expectedEcosystemProjectId: projectRecord.ecosystemProjectId,
      expectedBinding: 'IPC Brand',
    }),
    /Akses ditolak/
  );

  await assert.rejects(
    handler({ trusted: true }, {
      projectId: 'ipc-proj',
      category: 'Produk',
      filename: 'test.pdf',
      bytes: new Uint8Array([1, 2, 3]),
      expectedBinding: 'IPC Brand',
    }),
    /Identitas ekosistem proyek wajib disertakan/
  );

  await assert.rejects(
    handler({ trusted: true }, {
      projectId: 'ipc-proj',
      category: 'Produk',
      filename: 'test.pdf',
      bytes: new Uint8Array([1, 2, 3]),
      expectedEcosystemProjectId: projectRecord.ecosystemProjectId,
    }),
    /Binding folder proyek wajib tersimpan/
  );

  // Rejects if database record has not persisted projectOutputBinding yet
  await assert.rejects(
    handler({ trusted: true }, {
      projectId: 'ipc-proj',
      category: 'Produk',
      filename: 'test.pdf',
      bytes: new Uint8Array([1, 2, 3]),
      expectedEcosystemProjectId: projectRecord.ecosystemProjectId,
      expectedBinding: 'IPC Brand',
    }),
    /Binding folder proyek belum tersimpan di database/
  );

  const resolved = await resolveProjectDir(projectRecord);
  projectRecord = { ...projectRecord, projectOutputBinding: resolved.binding };

  const saved = await handler({ trusted: true }, {
    projectId: 'ipc-proj',
    category: 'Produk',
    filename: 'Panduan IPC.docx',
    bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    expectedEcosystemProjectId: projectRecord.ecosystemProjectId,
    expectedBinding: projectRecord.projectOutputBinding,
  });

  assert.equal(saved.filename, 'Panduan IPC.docx');
  assert.equal(saved.bytesWritten, 4);
  assert.equal(
    saved.location,
    path.join(documents, 'Aladzan Corpora Apps', 'Projects', 'IPC Brand', 'Produk', 'Panduan IPC.docx')
  );
});

test('deliverProductExport handles desktop verified save, snapshot isolation, no silent fallback, and distinct browser notices', async () => {
  const projectA = {
    id: 'proj-a',
    name: 'Project A',
    ecosystemProjectId: '55555555-6666-4777-8888-999999999999',
    projectOutputBinding: 'Project A',
    brandIntelligence: {
      project_name: 'Project A',
      brand_name: 'Brand A',
      niche: 'Niche',
      target_audience: 'Audience',
      pain_points: [],
      goals: [],
      usp: [],
      positioning: '',
      tone_of_voice: '',
      offer: '',
    },
    createdAt: 1,
    updatedAt: 1,
  };

  // 1. Desktop mode with mid-export project switch simulation: snapshot captured at start stays bound to Project A
  const snapshotA = captureProjectExportSnapshot(projectA);
  let activeProjectInUi = { ...projectA };
  const desktopNotifications = [];
  let browserFallbackCalled = false;
  let receivedSnapshot = null;

  const desktopOutcome = await deliverProductExport({
    projectSnapshot: snapshotA,
    formatLabel: 'PDF',
    hasDesktopRuntime: true,
    buildPayload: async () => {
      // Simulate user switching active project while async PDF generation is running
      activeProjectInUi = { ...projectA, id: 'proj-b', name: 'Project B' };
      return {
        filename: 'Produk A.pdf',
        bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
        mimeType: 'application/pdf',
      };
    },
    saveToDesktop: async (snapshot, payload) => {
      receivedSnapshot = snapshot;
      assert.notEqual(activeProjectInUi.id, snapshot.projectId);
      return {
        location: '/Users/Test/Documents/Aladzan Corpora Apps/Projects/Project A/Produk/Produk A.pdf',
        directory: '/Users/Test/Documents/Aladzan Corpora Apps/Projects/Project A/Produk',
        filename: payload.filename,
        binding: 'Project A',
        bytesWritten: payload.bytes.byteLength,
        sha256: 'abc',
      };
    },
    triggerBrowserDownload: () => {
      browserFallbackCalled = true;
    },
    showNotification: (message, type) => desktopNotifications.push({ message, type }),
  });

  assert.equal(desktopOutcome.status, 'saved');
  assert.equal(receivedSnapshot.projectId, 'proj-a');
  assert.equal(browserFallbackCalled, false);
  assert.equal(desktopNotifications[0].type, 'info');
  assert.match(desktopNotifications[0].message, /Membuat file PDF/);
  assert.equal(desktopNotifications[1].type, 'success');
  assert.match(desktopNotifications[1].message, /berhasil disimpan ke: .*Project A\/Produk\/Produk A\.pdf/);

  // 2. Desktop failure must NEVER silently fall back to browser download
  const failedNotifications = [];
  let silentBrowserDownloadAttempted = false;
  const failedOutcome = await deliverProductExport({
    projectSnapshot: snapshotA,
    formatLabel: 'XLSX',
    hasDesktopRuntime: true,
    buildPayload: () => ({
      filename: 'Template.xlsx',
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    saveToDesktop: async () => {
      throw new Error('HOLD: Folder proyek yang terhubung tidak ditemukan.');
    },
    triggerBrowserDownload: () => {
      silentBrowserDownloadAttempted = true;
    },
    showNotification: (message, type) => failedNotifications.push({ message, type }),
  });

  assert.equal(failedOutcome.status, 'failed');
  assert.equal(silentBrowserDownloadAttempted, false);
  assert.equal(failedNotifications.at(-1).type, 'error');
  assert.match(failedNotifications.at(-1).message, /Penyimpanan XLSX gagal: HOLD:/);

  // 3. Browser mode: distinguishes "berhasil dibuat" + "Unduhan dimulai" and NEVER claims "berhasil disimpan"
  const browserNotifications = [];
  let downloadedFilename = null;
  const browserOutcome = await deliverProductExport({
    projectSnapshot: snapshotA,
    formatLabel: 'DOCX',
    hasDesktopRuntime: false,
    buildPayload: () => ({
      filename: 'Template.docx',
      bytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    triggerBrowserDownload: (payload) => {
      downloadedFilename = payload.filename;
    },
    showNotification: (message, type) => browserNotifications.push({ message, type }),
  });

  assert.equal(browserOutcome.status, 'download_started');
  assert.equal(downloadedFilename, 'Template.docx');
  assert.equal(browserNotifications[0].type, 'info');
  assert.match(browserNotifications[0].message, /Membuat file DOCX/);
  assert.equal(browserNotifications[1].type, 'info');
  assert.match(browserNotifications[1].message, /berhasil dibuat/);
  assert.match(browserNotifications[1].message, /Unduhan dimulai/);
  assert.equal(/berhasil disimpan/i.test(browserNotifications[1].message), false);
});

test('executeDesktopProductSave lazily initializes standalone binding, verifies DB before file publication, and rejects unauthorized binding changes', async (t) => {
  const { documents } = await createTempDocuments(t);
  const resolveProjectDir = createProjectOutput({ documents: () => documents });
  const saveFile = createProjectOutputWriter({
    documents: () => documents,
    resolve: resolveProjectDir,
  });

  const makeStandaloneProject = (extra = {}) => ({
    id: 'standalone-1',
    name: 'Standalone Brand',
    brandIntelligence: {
      project_name: 'Standalone Brand',
      brand_name: 'Standalone Brand',
      niche: 'Niche',
      target_audience: 'Audience',
      pain_points: [],
      goals: [],
      usp: [],
      positioning: '',
      tone_of_voice: '',
      offer: '',
    },
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  });

  // 1. Lazy initialization persists and verifies ecosystemProjectId + projectOutputBinding BEFORE saving the file
  let persistedDb = makeBackup([makeStandaloneProject()], []);
  let savedDesktopState = JSON.stringify(persistedDb);
  const operationLog = [];

  const standaloneSnapshot = captureProjectExportSnapshot(persistedDb.projects[0]);
  const lazyOutcome = await deliverProductExport({
    projectSnapshot: standaloneSnapshot,
    formatLabel: 'PDF',
    hasDesktopRuntime: true,
    buildPayload: () => ({
      filename: 'Panduan Standalone.pdf',
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]),
      mimeType: 'application/pdf',
    }),
    saveToDesktop: (snapshot, payload) =>
      executeDesktopProductSave({
        snapshot,
        payload,
        generateUuid: () => '66666666-7777-4888-8999-aaaaaaaaaaaa',
        awaitPendingWrites: async () => ({
          projects: persistedDb.projects,
          products: persistedDb.products,
          restoringDesktop: false,
          pendingWritesCount: 0,
          savedDesktopState,
        }),
        onVerifiedDatabaseUpdate: (saved, rawSerialized) => {
          persistedDb = saved;
          savedDesktopState = rawSerialized;
        },
        output: {
          async saveDatabase(next) {
            const p = next.projects[0];
            operationLog.push(`saveDatabase:eco=${Boolean(p.ecosystemProjectId)}:binding=${p.projectOutputBinding ?? 'none'}`);
            persistedDb = next;
            return next;
          },
          async resolveProjectOutput(projectId) {
            const p = persistedDb.projects.find((item) => item.id === projectId);
            operationLog.push(`resolveProjectOutput:eco=${Boolean(p?.ecosystemProjectId)}`);
            return resolveProjectDir(p);
          },
          async saveProjectOutputFile(req) {
            const p = persistedDb.projects.find((item) => item.id === req.projectId);
            operationLog.push(`saveProjectOutputFile:dbBinding=${p?.projectOutputBinding}:expected=${req.expectedBinding}`);
            assert.equal(p?.projectOutputBinding, 'Standalone Brand');
            assert.equal(req.expectedBinding, 'Standalone Brand');
            return saveFile(p, req);
          },
        },
      }),
    triggerBrowserDownload: () => {
      throw new Error('Browser download must not run');
    },
    showNotification: () => {},
  });

  assert.equal(lazyOutcome.status, 'saved');
  assert.deepEqual(operationLog, [
    'saveDatabase:eco=true:binding=none',
    'resolveProjectOutput:eco=true',
    'saveDatabase:eco=true:binding=Standalone Brand',
    'saveProjectOutputFile:dbBinding=Standalone Brand:expected=Standalone Brand',
  ]);
  assert.equal(persistedDb.projects[0].projectOutputBinding, 'Standalone Brand');

  // 2. Binding persistence failure BEFORE file publication must halt without writing any file
  let failPersistDb = makeBackup(
    [makeStandaloneProject({ id: 'fail-bind', name: 'Fail Binding Brand', ecosystemProjectId: '77777777-8888-4999-8aaa-bbbbbbbbbbbb' })],
    []
  );
  let publishAttempted = false;
  let browserFallbackUsed = false;
  const failNotifications = [];

  const failPersistOutcome = await deliverProductExport({
    projectSnapshot: captureProjectExportSnapshot(failPersistDb.projects[0]),
    formatLabel: 'DOCX',
    hasDesktopRuntime: true,
    buildPayload: () => ({
      filename: 'Tidak Boleh Terbit.docx',
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    saveToDesktop: (snapshot, payload) =>
      executeDesktopProductSave({
        snapshot,
        payload,
        generateUuid: () => '88888888-9999-4aaa-8bbb-cccccccccccc',
        awaitPendingWrites: async () => ({
          projects: failPersistDb.projects,
          products: failPersistDb.products,
          restoringDesktop: false,
          pendingWritesCount: 0,
          savedDesktopState: JSON.stringify(failPersistDb),
        }),
        onVerifiedDatabaseUpdate: () => {},
        output: {
          async saveDatabase() {
            throw new Error('Disk DB terkunci saat menyimpan binding');
          },
          async resolveProjectOutput(projectId) {
            return resolveProjectDir(failPersistDb.projects.find((item) => item.id === projectId));
          },
          async saveProjectOutputFile() {
            publishAttempted = true;
            throw new Error('Should never reach file publication');
          },
        },
      }),
    triggerBrowserDownload: () => {
      browserFallbackUsed = true;
    },
    showNotification: (message, type) => failNotifications.push({ message, type }),
  });

  assert.equal(failPersistOutcome.status, 'failed');
  assert.equal(publishAttempted, false);
  assert.equal(browserFallbackUsed, false);
  assert.match(failNotifications.at(-1).message, /Disk DB terkunci saat menyimpan binding/);
  await assert.rejects(
    fs.stat(path.join(documents, 'Aladzan Corpora Apps', 'Projects', 'Fail Binding Brand', 'Produk', 'Tidak Boleh Terbit.docx')),
    { code: 'ENOENT' }
  );

  // 3. Snapshot binding vs latest DB binding mismatch must stop immediately without silent fallback
  let mismatchDb = makeBackup(
    [
      makeStandaloneProject({
        id: 'mismatch-1',
        name: 'Mismatch Brand',
        ecosystemProjectId: '99999999-aaaa-4bbb-8ccc-dddddddddddd',
        projectOutputBinding: 'Folder Lama',
      }),
    ],
    []
  );
  const initialSnapshot = captureProjectExportSnapshot(mismatchDb.projects[0]);
  // Simulate unauthorized or concurrent change to projectOutputBinding while export builds
  mismatchDb = makeBackup(
    [{ ...mismatchDb.projects[0], projectOutputBinding: 'Folder Dialihkan' }],
    []
  );
  let mismatchSaveCalled = false;
  let mismatchBrowserCalled = false;
  const mismatchNotifications = [];

  const mismatchOutcome = await deliverProductExport({
    projectSnapshot: initialSnapshot,
    formatLabel: 'TXT',
    hasDesktopRuntime: true,
    buildPayload: () => ({
      filename: 'Prompt.txt',
      bytes: new TextEncoder().encode('PROMPT 1'),
      mimeType: 'text/plain',
    }),
    saveToDesktop: (snapshot, payload) =>
      executeDesktopProductSave({
        snapshot,
        payload,
        generateUuid: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        awaitPendingWrites: async () => ({
          projects: mismatchDb.projects,
          products: mismatchDb.products,
          restoringDesktop: false,
          pendingWritesCount: 0,
          savedDesktopState: JSON.stringify(mismatchDb),
        }),
        onVerifiedDatabaseUpdate: () => {},
        output: {
          async saveDatabase(next) {
            return next;
          },
          async resolveProjectOutput() {
            throw new Error('resolveProjectOutput must not be called on binding mismatch');
          },
          async saveProjectOutputFile() {
            mismatchSaveCalled = true;
            throw new Error('saveProjectOutputFile must not be called');
          },
        },
      }),
    triggerBrowserDownload: () => {
      mismatchBrowserCalled = true;
    },
    showNotification: (message, type) => mismatchNotifications.push({ message, type }),
  });

  assert.equal(mismatchOutcome.status, 'failed');
  assert.equal(mismatchSaveCalled, false);
  assert.equal(mismatchBrowserCalled, false);
  assert.match(mismatchOutcome.error, /HOLD: Binding folder proyek berubah dari "Folder Awal"|HOLD: Binding folder proyek berubah dari "Folder Lama" menjadi "Folder Dialihkan"/);

  // Also reject if snapshot had undefined binding while latest DB concurrently gained a binding
  const emptyBindingSnap = captureProjectExportSnapshot(
    makeStandaloneProject({
      id: 'mismatch-2',
      name: 'Race Brand',
      ecosystemProjectId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
      projectOutputBinding: undefined,
    })
  );
  const racedDb = makeBackup(
    [
      makeStandaloneProject({
        id: 'mismatch-2',
        name: 'Race Brand',
        ecosystemProjectId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
        projectOutputBinding: 'Race Brand',
      }),
    ],
    []
  );
  await assert.rejects(
    executeDesktopProductSave({
      snapshot: emptyBindingSnap,
      payload: { filename: 'x.txt', bytes: new Uint8Array([1, 2]), mimeType: 'text/plain' },
      generateUuid: () => 'cccccccc-dddd-4eee-8fff-000000000000',
      awaitPendingWrites: async () => ({
        projects: racedDb.projects,
        products: racedDb.products,
        restoringDesktop: false,
        pendingWritesCount: 0,
        savedDesktopState: JSON.stringify(racedDb),
      }),
      onVerifiedDatabaseUpdate: () => {},
      output: {
        async saveDatabase(next) {
          return next;
        },
        async resolveProjectOutput() {
          throw new Error('Must not resolve after mismatch');
        },
        async saveProjectOutputFile() {
          throw new Error('Must not write after mismatch');
        },
      },
    }),
    /HOLD: Binding folder proyek berubah selama proses ekspor/
  );

  // 4. If file is already written & verified on disk, post-save metadata failure must report honest path and warn against re-export
  let partialDb = makeBackup(
    [
      makeStandaloneProject({
        id: 'partial-1',
        name: 'Partial Brand',
        ecosystemProjectId: 'dddddddd-eeee-4fff-8000-111111111111',
      }),
    ],
    []
  );
  const resolvedPartial = await resolveProjectDir(partialDb.projects[0]);
  partialDb = makeBackup(
    [{ ...partialDb.projects[0], projectOutputBinding: resolvedPartial.binding }],
    []
  );
  const partialNotifications = [];
  let partialBrowserFallback = false;

  const partialOutcome = await deliverProductExport({
    projectSnapshot: captureProjectExportSnapshot(partialDb.projects[0]),
    formatLabel: 'XLSX',
    hasDesktopRuntime: true,
    buildPayload: () => ({
      filename: 'Laporan Sudah Tersimpan.xlsx',
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x10]),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    saveToDesktop: (snapshot, payload) =>
      executeDesktopProductSave({
        snapshot,
        payload,
        generateUuid: () => 'eeeeeeee-ffff-4000-8111-222222222222',
        awaitPendingWrites: async () => ({
          projects: partialDb.projects,
          products: partialDb.products,
          restoringDesktop: false,
          pendingWritesCount: 0,
          savedDesktopState: JSON.stringify(partialDb),
        }),
        onVerifiedDatabaseUpdate: () => {},
        output: {
          async saveDatabase(next) {
            return next;
          },
          async resolveProjectOutput(projectId) {
            return resolveProjectDir(partialDb.projects.find((item) => item.id === projectId));
          },
          async saveProjectOutputFile(req) {
            return saveFile(
              partialDb.projects.find((item) => item.id === req.projectId),
              req
            );
          },
        },
        afterFileSaved: async () => {
          throw new Error('Metadata checksum tidak tersinkronisasi');
        },
      }),
    triggerBrowserDownload: () => {
      partialBrowserFallback = true;
    },
    showNotification: (message, type) => partialNotifications.push({ message, type }),
  });

  assert.equal(partialOutcome.status, 'saved_metadata_failed');
  assert.equal(partialBrowserFallback, false);
  assert.equal(existsSync(partialOutcome.result.location), true);
  assert.equal(partialNotifications.at(-1).type, 'error');
  assert.match(partialNotifications.at(-1).message, new RegExp(partialOutcome.result.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(partialNotifications.at(-1).message, /Metadata checksum tidak tersinkronisasi/);
  assert.match(partialNotifications.at(-1).message, /Jangan export ulang agar tidak terjadi duplikasi file/);
});

