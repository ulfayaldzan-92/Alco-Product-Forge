const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync } = require('node:fs');
const { registerHooks } = require('node:module');
const { dirname, resolve } = require('node:path');
const { test } = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const candidate = resolve(dirname(fileURLToPath(context.parentURL)), `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { validateReport } = require('../src/lib/productionWire.ts');
const {
  acceptPlan,
  confirmResult,
  previewPlan,
  startProduction,
  updateWorkItem,
} = require('../src/lib/productionWorkspace.ts');
const {
  evaluateItemQuality,
  getPromisedOutputFormats,
} = require('../src/lib/productionQuality.ts');
const { prepareReport } = require('../src/lib/productionReport.ts');
const { deliverProductExport } = require('../src/lib/desktopProductExport.ts');
const { getPackageReadiness } = require('../src/lib/productionUi.ts');

function wrap(envelope) {
  return {
    envelope,
    checksum: createHash('sha256').update(JSON.stringify(envelope)).digest('hex'),
  };
}

const IDS = {
  handoff1: '11111111-1111-4111-8111-111111111111',
  eco: '33333333-3333-4333-8333-333333333333',
  plan: '44444444-4444-4444-8444-444444444444',
  rev1: '55555555-5555-4555-8555-555555555555',
  itemMain: '77777777-7777-4777-8777-777777777771',
  itemShared: '77777777-7777-4777-8777-777777777772',
  itemBump: '77777777-7777-4777-8777-777777777773',
  itemUpsell: '77777777-7777-4777-8777-777777777774',
  pkgCore: '88888888-8888-4888-8888-888888888881',
  pkgPro: '88888888-8888-4888-8888-888888888882',
};

function makePlanEnvelope({ handoffId = IDS.handoff1, revId = IDS.rev1, createdAt = '2026-12-10T10:00:00Z', mainDescription = 'Panduan utama bisnis' } = {}) {
  const items = [
    { itemId: IDS.itemMain, title: 'Blueprint Bisnis', description: mainDescription, suggestedType: 'ebook' },
    { itemId: IDS.itemShared, title: 'Template Audit', description: 'Template audit bersama', suggestedType: 'template-pack' },
    { itemId: IDS.itemBump, title: 'Checklist Harian', description: 'Checklist eksekusi', suggestedType: 'checklist' },
    { itemId: IDS.itemUpsell, title: 'Kursus Lanjutan', description: 'Materi video lanjutan' },
  ];
  const packages = [
    {
      packageId: IDS.pkgCore,
      title: 'Paket Core',
      priceText: 'IDR 149000',
      placements: [
        { itemId: IDS.itemMain, role: 'main', required: true },
        { itemId: IDS.itemShared, role: 'bonus', required: true },
        { itemId: IDS.itemBump, role: 'bump', required: false },
      ],
    },
    {
      packageId: IDS.pkgPro,
      title: 'Paket Pro',
      priceText: 'IDR 299000',
      placements: [
        { itemId: IDS.itemMain, role: 'main', required: true },
        { itemId: IDS.itemShared, role: 'upsell', required: false },
        { itemId: IDS.itemUpsell, role: 'upsell', required: true },
      ],
    },
  ];
  const provenanceFields = [
    'brand.name',
    'offer.title',
    'offer.mainOffer',
    'offer.priceText',
    'usp',
    ...items.flatMap(item => [
      `items.${item.itemId}.description`,
      ...(item.suggestedType ? [`items.${item.itemId}.suggestedType`] : []),
    ]),
    ...packages.flatMap(pkg => [
      `packages.${pkg.packageId}.placements`,
      ...(pkg.priceText ? [`packages.${pkg.packageId}.priceText`] : []),
    ]),
  ];

  return {
    type: 'alco.offer-to-forge',
    version: '1.1.0',
    handoffId,
    sourceApp: 'com.alco.creative.system',
    targetApp: 'ai.alco.productforge',
    createdAt,
    payload: {
      ecosystemProjectId: IDS.eco,
      productionPlanId: IDS.plan,
      offerRevisionId: revId,
      sourceProject: { id: 'ACS:99', name: 'Proyek Plan Test' },
      brand: { name: 'Alco Studio', niche: 'Produktivitas' },
      audience: { primary: 'Founder UMKM', painPoints: ['Waktu terbatas'], goals: ['Skala bisnis'] },
      usp: ['Cepat diterapkan'],
      positioning: 'Praktis',
      toneOfVoice: 'Direct & Praktis',
      offer: {
        title: 'Sistem Bisnis Otomatis',
        mainOffer: 'Paket sistem operasional',
        priceText: 'IDR 149000',
      },
      provenance: Object.fromEntries(
        provenanceFields.map((field, idx) => [
          field,
          { sourcePath: field, status: idx === 0 ? 'fallback' : 'source' },
        ]),
      ),
      offerMode: 'approved',
      items,
      packages,
      offerDetails: {
        structureType: 'tiered',
        pricing: { finalPrice: 149000 },
        mainOffers: [{ id: 'm1', name: 'Blueprint Bisnis', price: 149000 }],
        bonuses: [{ id: 'b1', name: 'Template Audit', value: 50000 }],
        guarantees: [],
        tierPackages: [],
        upsells: [{ id: 'u1', name: 'Kursus Lanjutan', upsellPrice: 150000 }],
      },
    },
  };
}

const VALID_SAMPLES = {
  ebook: [
    '# Blueprint Bisnis',
    '## Pengantar',
    'Panduan praktis untuk membangun sistem kerja yang terukur, efisien, dan berkelanjutan bagi pemilik usaha kecil dan menengah.',
    '## Bab 1: Fondasi Sistem',
    'Pembahasan mendalam tentang penyusunan SOP langkah demi langkah, pembagian peran operasional secara jelas, dan teknik pendelegasian tugas harian.',
    '## Bab 2: Evaluasi Berkala',
    'Cara meninjau metrik kinerja mingguan secara objektif. Catat pekerjaan yang selesai, hambatan yang dialami dan rencana perbaikan. Diskusikan bersama tim agar setiap orang memahami tanggung jawab dan langkah berikutnya.',
  ].join('\n'),
  'template-pack': [
    '# Template Jadwal Shift',
    '## Tujuan & Petunjuk Penggunaan',
    'Gunakan tabel di bawah.',
    '### Template Kosong (Siap Pakai)',
    '| Hari | Shift Pagi | Status |',
    '|---|---|---|',
    '| Senin | | |',
    '### Contoh Terisi (Terpisah)',
    '| Hari | Shift Pagi | Status |',
    '|---|---|---|',
    '| Senin | Rina | OK |',
  ].join('\n'),
  checklist: [
    '# Checklist Harian',
    '## Kategori A',
    '- [ ] Tugas 1',
    '- [ ] Tugas 2',
    '## Kategori B',
    '- [ ] Tugas 3',
    '- [ ] Tugas 4',
  ].join('\n'),
};

async function createBaseProject() {
  const preview = await previewPlan(JSON.stringify(wrap(makePlanEnvelope())));
  const decisions = {
    [IDS.itemMain]: { fulfillment: 'produce_apf', productType: 'ebook' },
    [IDS.itemShared]: { fulfillment: 'produce_apf', productType: 'template-pack' },
    [IDS.itemBump]: { fulfillment: 'produce_apf', productType: 'checklist' },
    [IDS.itemUpsell]: { fulfillment: 'external', externalNote: 'Video di portal member' },
  };
  return acceptPlan(preview, [], [], decisions);
}

test('1. Valid content but not yet exported distinguishes content prerequisite from export execution', async () => {
  let project = await createBaseProject();
  const planItem = project.productionWorkspace.revisions[IDS.rev1].envelope.payload.items.find(i => i.itemId === IDS.itemShared);
  const started = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemShared]);
  project = updateWorkItem(project, IDS.rev1, IDS.itemShared, () => started);

  const products = [
    {
      id: started.reservedProductId,
      projectId: project.id,
      title: 'Template Jadwal Shift',
      type: 'template-pack',
      content: VALID_SAMPLES['template-pack'],
      createdAt: Date.now(),
    },
  ];

  const assessment = evaluateItemQuality({
    projectId: project.id,
    item: planItem,
    work: started,
    products,
  });

  assert.equal(assessment.readyAllowed, true);
  const xlsxFormat = assessment.outputFormats.find(f => f.format === 'XLSX');
  assert.ok(xlsxFormat);
  assert.equal(xlsxFormat.contentValid, true);
  assert.equal(xlsxFormat.fileGenerated, false);
  assert.equal(xlsxFormat.available, false);
});

test('2. Export failure handling throws specific error without corrupting draft', async () => {
  const badBuilder = async () => {
    throw new Error('Gagal menulis file ke disk.');
  };
  const outcome = await deliverProductExport({
    projectSnapshot: { projectId: 'p1', projectName: 'Test' },
    formatLabel: 'XLSX',
    buildPayload: badBuilder,
    triggerBrowserDownload: () => {},
    showNotification: () => {},
    hasDesktopRuntime: false,
  });
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /Gagal menulis file/);
});

test('3. File successfully created and verified on desktop storage or exported', async () => {
  const dummyPayload = { bytes: new Uint8Array([1, 2, 3]), filename: 'test.xlsx', mimeType: 'application/xlsx' };
  const mockDesktopSaver = async () => ({
    location: '/Projects/Produk/test.xlsx',
    directory: '/Projects/Produk',
    filename: 'test.xlsx',
    binding: 'bind-1',
    bytesWritten: 3,
    sha256: 'abc123hash',
  });

  const outcome = await deliverProductExport({
    projectSnapshot: { projectId: 'p1', projectName: 'Test' },
    formatLabel: 'XLSX',
    buildPayload: () => dummyPayload,
    saveToDesktop: mockDesktopSaver,
    triggerBrowserDownload: () => {},
    showNotification: () => {},
    hasDesktopRuntime: true,
  });
  assert.equal(outcome.status, 'saved');
  if (outcome.status === 'saved') {
    assert.equal(outcome.result.bytesWritten, 3);
    assert.equal(outcome.result.location, '/Projects/Produk/test.xlsx');
  }
});

test('4. Template Pack only promises XLSX/PDF by default (not DOCX unless briefed)', async () => {
  const itemWithoutDocx = { itemId: 'i1', title: 'Template Shift', description: 'Tabel harian' };
  const formatsDefault = getPromisedOutputFormats('template-pack', itemWithoutDocx);
  assert.deepEqual(formatsDefault, ['PDF', 'XLSX']);
  assert.equal(formatsDefault.includes('DOCX'), false);

  const itemWithDocx = { itemId: 'i2', title: 'Template Word', description: 'Dilampirkan dokumen word (docx) lengkap' };
  const formatsBriefed = getPromisedOutputFormats('template-pack', itemWithDocx);
  assert.deepEqual(formatsBriefed, ['PDF', 'XLSX', 'DOCX']);
});

test('5. Missing old file or changed content triggers needs_review status', async () => {
  let project = await createBaseProject();
  const planItem = project.productionWorkspace.revisions[IDS.rev1].envelope.payload.items.find(i => i.itemId === IDS.itemMain);
  const started = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemMain]);
  project = updateWorkItem(project, IDS.rev1, IDS.itemMain, () => started);

  const sharedPlanItem = project.productionWorkspace.revisions[IDS.rev1].envelope.payload.items.find(i => i.itemId === IDS.itemShared);
  const startedShared = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemShared]);
  project = updateWorkItem(project, IDS.rev1, IDS.itemShared, () => startedShared);
  const readyShared = await confirmResult(project, startedShared, [{ id: startedShared.reservedProductId, projectId: project.id, title: 'Template Audit', type: 'template-pack', content: VALID_SAMPLES['template-pack'], createdAt: Date.now() }], sharedPlanItem);
  project = updateWorkItem(project, IDS.rev1, IDS.itemShared, () => readyShared);

  const bumpPlanItem = project.productionWorkspace.revisions[IDS.rev1].envelope.payload.items.find(i => i.itemId === IDS.itemBump);
  const startedBump = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemBump]);
  project = updateWorkItem(project, IDS.rev1, IDS.itemBump, () => startedBump);
  const readyBump = await confirmResult(project, startedBump, [{ id: startedBump.reservedProductId, projectId: project.id, title: 'Checklist Harian', type: 'checklist', content: VALID_SAMPLES.checklist, createdAt: Date.now() }], bumpPlanItem);
  project = updateWorkItem(project, IDS.rev1, IDS.itemBump, () => readyBump);

  const products = [
    {
      id: started.reservedProductId,
      projectId: project.id,
      title: 'Blueprint Bisnis',
      type: 'ebook',
      content: VALID_SAMPLES.ebook,
      createdAt: Date.now(),
    },
    {
      id: startedShared.reservedProductId,
      projectId: project.id,
      title: 'Template Audit',
      type: 'template-pack',
      content: VALID_SAMPLES['template-pack'],
      createdAt: Date.now(),
    },
    {
      id: startedBump.reservedProductId,
      projectId: project.id,
      title: 'Checklist Harian',
      type: 'checklist',
      content: VALID_SAMPLES.checklist,
      createdAt: Date.now(),
    },
  ];

  const ebook = products.find(p=>p.id===started.reservedProductId);
  const { runContentQC } = require('../src/lib/contentQuality.ts');
  const { editorialQCKey } = require('../src/lib/editorialQuality.ts');
  const qc = await runContentQC(ebook,project.brandIntelligence,planItem);
  const ready = await confirmResult(project, started, products, planItem, await editorialQCKey(ebook,project.brandIntelligence), {key:qc.key,accuracy:true,alignment:true,usefulness:true,evidenceNote:'Fixture synthetic; no external factual claims.'});
  project = updateWorkItem(project, IDS.rev1, IDS.itemMain, () => ready);

  const modifiedProducts = products.map(p => p.id === started.reservedProductId ? { ...p, content: '# Diubah\nKonten tidak sesuai ebook.' } : p);
  const activeRev = project.productionWorkspace.revisions[IDS.rev1];
  const pkgReadiness = getPackageReadiness(
    activeRev.envelope.payload.packages.find(pkg => pkg.packageId === IDS.pkgCore),
    activeRev,
    project.id,
    modifiedProducts
  );
  assert.equal(pkgReadiness.ready, false);
  const missingMain = pkgReadiness.missingItems.find(m => m.itemId === IDS.itemMain);
  assert.equal(missingMain.status, 'needs_review');
});

test('6. Draft remains safe and unmodified when QC confirmation fails', async () => {
  let project = await createBaseProject();
  const planItem = project.productionWorkspace.revisions[IDS.rev1].envelope.payload.items.find(i => i.itemId === IDS.itemMain);
  const started = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemMain]);
  project = updateWorkItem(project, IDS.rev1, IDS.itemMain, () => started);

  const products = [
    {
      id: started.reservedProductId,
      projectId: project.id,
      title: 'Blueprint Bisnis',
      type: 'ebook',
      content: '   \n   ',
      createdAt: Date.now(),
    },
  ];

  await assert.rejects(
    () => confirmResult(project, started, products, planItem),
    /Konten produk masih kosong/,
  );

  const currentWork = project.productionWorkspace.revisions[IDS.rev1].items[IDS.itemMain];
  assert.equal(currentWork.status, 'in_progress');
  assert.equal(products[0].content.trim(), '');
});

test('Configured product counts prevent structurally plausible but incomplete products from passing', () => {
  const { DEFAULT_PRODUCT_PROFILE_CONFIG } = require('../src/lib/productProfiles.ts');
  const samples = [
    ['checklist', '# Audit\n## Kategori 1: A\n- [ ] Satu\n- [ ] Dua\n## Kategori 2: B\n- [ ] Tiga\n- [ ] Empat\n## Rekap Pemeriksaan\nRingkasan hasil.', {checklistCategories:2,itemsPerCategory:3,includeFollowUp:false}],
    ['prompt-pack', '# Prompt\n## Tujuan\nCara pakai prompt ini.\n## Prompt 1: A\n### Variabel Input\nGunakan [TOPIK].\n### Prompt Siap Salin\n' + '```text\nTuliskan [TOPIK] dengan jelas.\n```' + '\n### Cara Pakai Singkat\nSalin prompt.\n## Batasan Penggunaan\nPeriksa hasil.', {promptCount:2,includePromptExamples:false}],
    ['ebook', VALID_SAMPLES.ebook, {chapters:6}],
    ['template-pack', VALID_SAMPLES['template-pack'], {templateCount:3}],
  ];
  for (const [type,content,config] of samples) {
    const product={id:'p',projectId:'project',title:'Test',type,content,productionConfig:{...DEFAULT_PRODUCT_PROFILE_CONFIG,...config}};
    const work={fulfillment:'produce_apf',productType:type,reservedProductId:'p',status:'in_progress'};
    const result=evaluateItemQuality({projectId:'project',work,products:[product]});
    assert.equal(result.readyAllowed,false,type);
    assert.ok(result.failureReasons.join(' ').includes('yang dikonfigurasi'),type);
  }
  const type='checklist';
  const product={id:'p',projectId:'project',title:'Test',type,content:samples[0][1],productionConfig:{...DEFAULT_PRODUCT_PROFILE_CONFIG,checklistCategories:2,itemsPerCategory:2,includeFollowUp:false}};
  const work={fulfillment:'produce_apf',productType:type,reservedProductId:'p',status:'in_progress'};
  assert.equal(evaluateItemQuality({projectId:'project',work,products:[product]}).readyAllowed,true);
});
