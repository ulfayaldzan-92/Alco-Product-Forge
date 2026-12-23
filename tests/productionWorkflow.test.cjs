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
  assignProductionFormat,
  confirmResult,
  fulfillmentDecision,
  previewPlan,
  startProduction,
  startReplacement,
  updateWorkItem,
  validateDecision,
} = require('../src/lib/productionWorkspace.ts');
const { prepareReport } = require('../src/lib/productionReport.ts');
const {
  PROVENANCE_STATUS_LABELS,
  findNextProductionItem,
  formatProvenanceLabel,
  getPackageReadiness,
  getProductionProgress,
  groupProductionItems,
} = require('../src/lib/productionUi.ts');

function wrap(envelope) {
  return {
    envelope,
    checksum: createHash('sha256').update(JSON.stringify(envelope)).digest('hex'),
  };
}

const IDS = {
  handoff1: '11111111-1111-4111-8111-111111111111',
  handoff2: '22222222-2222-4222-8222-222222222222',
  eco: '33333333-3333-4333-8333-333333333333',
  plan: '44444444-4444-4444-8444-444444444444',
  rev1: '55555555-5555-4555-8555-555555555555',
  rev2: '66666666-6666-4666-8666-666666666666',
  itemMain: '77777777-7777-4777-8777-777777777771',
  itemShared: '77777777-7777-4777-8777-777777777772',
  itemBump: '77777777-7777-4777-8777-777777777773',
  itemUpsell: '77777777-7777-4777-8777-777777777774',
  pkgCore: '88888888-8888-4888-8888-888888888881',
  pkgPro: '88888888-8888-4888-8888-888888888882',
};

function makePlanEnvelope({ handoffId, revId, createdAt, mainDescription = 'Panduan utama bisnis' }) {
  const items = [
    { itemId: IDS.itemMain, title: 'Blueprint Bisnis', description: mainDescription, suggestedType: 'ebook' },
    { itemId: IDS.itemShared, title: 'Template Audit', description: 'Template audit bersama' },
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

test('validateDecision permits produce_apf without productType while keeping existing_apf and external strict', () => {
  assert.deepEqual(validateDecision({ fulfillment: 'produce_apf' }, []), { fulfillment: 'produce_apf' });
  assert.deepEqual(
    validateDecision({ fulfillment: 'produce_apf', productType: 'ebook' }, []),
    { fulfillment: 'produce_apf', productType: 'ebook' },
  );
  assert.throws(() => validateDecision({ fulfillment: 'produce_apf', productId: 'p1' }, []), /Format produk APF/);
  assert.throws(() => validateDecision({ fulfillment: 'existing_apf' }, []), /Pilih format produk APF/);
  assert.throws(() => validateDecision({ fulfillment: 'external', externalNote: '   ' }, []), /catatan/);

  const existingProd = {
    id: 'prod-existing',
    projectId: 'proj-other',
    title: 'Produk Lama',
    type: 'checklist',
    content: 'Isi checklist valid',
    createdAt: Date.now(),
  };
  assert.deepEqual(
    validateDecision({ fulfillment: 'existing_apf', productType: 'checklist', productId: 'prod-existing' }, [existingProd]),
    { fulfillment: 'existing_apf', productType: 'checklist', productId: 'prod-existing' },
  );
});

test('groupProductionItems deduplicates shared items by priority role and orders groups properly', async () => {
  const preview = await previewPlan(JSON.stringify(wrap(makePlanEnvelope({
    handoffId: IDS.handoff1,
    revId: IDS.rev1,
    createdAt: '2026-12-09T10:00:00Z',
  }))));
  const groups = groupProductionItems(preview.envelope.payload);
  assert.deepEqual(groups.map(g => g.role), ['main', 'bonus', 'bump', 'upsell']);
  assert.deepEqual(groups.map(g => g.label), ['Produk Utama', 'Bonus', 'Order Bump', 'Upsell']);

  // itemShared appears in Paket Core (bonus) and Paket Pro (upsell) -> must only appear once under bonus
  const allGroupedIds = groups.flatMap(g => g.items.map(entry => entry.item.itemId));
  assert.equal(allGroupedIds.length, 4);
  assert.equal(new Set(allGroupedIds).size, 4);

  const bonusItem = groups.find(g => g.role === 'bonus').items[0];
  assert.equal(bonusItem.item.itemId, IDS.itemShared);
  assert.equal(bonusItem.placements.length, 2);

  // Provenance formatting hides UUIDs and technical status codes
  assert.equal(
    formatProvenanceLabel(`items.${IDS.itemShared}.description`, preview.envelope.payload),
    'Brief Item: Template Audit',
  );
  assert.equal(PROVENANCE_STATUS_LABELS.fallback, 'Nilai bawaan');
});

test('assignProductionFormat persists format before startProduction and blocks changes after saving', async () => {
  const preview = await previewPlan(JSON.stringify(wrap(makePlanEnvelope({
    handoffId: IDS.handoff1,
    revId: IDS.rev1,
    createdAt: '2026-12-09T10:00:00Z',
  }))));

  const decisions = {
    [IDS.itemMain]: { fulfillment: 'produce_apf', productType: 'ebook' },
    [IDS.itemShared]: { fulfillment: 'produce_apf' }, // format chosen later in Product Configurator
    [IDS.itemBump]: { fulfillment: 'produce_apf', productType: 'checklist' },
    [IDS.itemUpsell]: { fulfillment: 'external', externalNote: 'Video di portal member' },
  };

  let project = acceptPlan(preview, [], [], decisions);
  const products = [];

  const rev = project.productionWorkspace.revisions[IDS.rev1];
  assert.equal(rev.items[IDS.itemShared].productType, undefined);

  // Assign format via Product Configurator helper before running generator
  const assigned = assignProductionFormat(rev.items[IDS.itemShared], 'template-pack', products, project.id);
  const started = startProduction(assigned);
  assert.equal(started.status, 'in_progress');
  assert.ok(started.reservedProductId);

  project = updateWorkItem(project, IDS.rev1, IDS.itemShared, () => started);

  // Save product to library linked with reservedProductId
  const savedTemplate = {
    id: started.reservedProductId,
    projectId: project.id,
    title: 'Template Audit',
    type: 'template-pack',
    content: [
      '# Template Audit Lengkap',
      '## Tujuan & Petunjuk Penggunaan',
      'Gunakan template ini untuk audit.',
      '### Template Kosong (Siap Pakai)',
      '| No | Kategori | Status |',
      '|---|---|---|',
      '| 1 | | |',
      '### Contoh Terisi (Terpisah)',
      '| No | Kategori | Status |',
      '|---|---|---|',
      '| 1 | Keuangan | Lulus |',
    ].join('\n'),
    createdAt: Date.now(),
  };
  products.push(savedTemplate);

  // Changing format after product is saved must throw
  assert.throws(
    () => assignProductionFormat(started, 'sop', products, project.id),
    /sebelum hasil tersimpan/,
  );

  const readyWork = await confirmResult(project, started, products);
  assert.equal(readyWork.status, 'ready');
  project = updateWorkItem(project, IDS.rev1, IDS.itemShared, () => readyWork);

  // Progress & next item helper
  const updatedRev = project.productionWorkspace.revisions[IDS.rev1];
  const progress = getProductionProgress(preview.envelope.payload, updatedRev.items);
  assert.deepEqual(progress, { ready: 1, total: 4, percent: 25 });

  const groups = groupProductionItems(preview.envelope.payload);
  const nextAfterMain = findNextProductionItem(groups, IDS.itemMain, updatedRev.items);
  assert.equal(nextAfterMain.itemId, IDS.itemBump);
});

test('revision preserves existing item decisions, keeps old product, and prepares validated V1.1 report', async () => {
  const preview1 = await previewPlan(JSON.stringify(wrap(makePlanEnvelope({
    handoffId: IDS.handoff1,
    revId: IDS.rev1,
    createdAt: '2026-12-09T10:00:00Z',
    mainDescription: 'Versi 1',
  }))));
  const decisions1 = {
    [IDS.itemMain]: { fulfillment: 'produce_apf', productType: 'ebook' },
    [IDS.itemShared]: { fulfillment: 'produce_apf', productType: 'template-pack' },
    [IDS.itemBump]: { fulfillment: 'produce_apf', productType: 'checklist' },
    [IDS.itemUpsell]: { fulfillment: 'external', externalNote: 'Portal eksternal' },
  };
  let project = acceptPlan(preview1, [], [], decisions1);
  const products = [];

  // Complete itemMain and itemShared (making Paket Core ready)
  const sampleContentMap = {
    ebook: [
      '# Blueprint Bisnis',
      '## Pengantar',
      'Panduan praktis untuk membangun sistem kerja yang terukur, efisien, dan berkelanjutan bagi pemilik usaha.',
      '## Bab 1: Fondasi Sistem',
      'Pembahasan mendalam tentang penyusunan SOP langkah demi langkah, pembagian peran operasional secara jelas, dan teknik pendelegasian tugas harian.',
      '## Bab 2: Evaluasi Berkala',
      'Cara meninjau metrik kinerja mingguan secara objektif. Catat tugas yang selesai, diskusikan hambatan bersama tim, lalu tetapkan langkah berikutnya dan orang yang bertanggung jawab. Gunakan catatan evaluasi sebagai bahan refleksi dan perencanaan pekerjaan.',
    ].join('\n'),
    'template-pack': [
      '# Template Audit',
      '## Tujuan & Petunjuk Penggunaan',
      'Gunakan tabel di bawah untuk pencatatan audit harian.',
      '### Template Kosong (Siap Pakai)',
      '| No | Parameter | Status |',
      '|---|---|---|',
      '| 1 | | |',
      '### Contoh Terisi (Terpisah)',
      '| No | Parameter | Status |',
      '|---|---|---|',
      '| 1 | Kualitas | Lulus |',
    ].join('\n'),
  };
  for (const [itemId, type, title] of [
    [IDS.itemMain, 'ebook', 'Blueprint Bisnis'],
    [IDS.itemShared, 'template-pack', 'Template Audit'],
  ]) {
    const started = startProduction(project.productionWorkspace.revisions[IDS.rev1].items[itemId]);
    const prod = {
      id: started.reservedProductId,
      projectId: project.id,
      title,
      type,
      content: sampleContentMap[type],
      createdAt: Date.now(),
    };
    products.push(prod);
    const scope = preview1.envelope.payload.items.find(i=>i.itemId===itemId);
    const { runContentQC } = require('../src/lib/contentQuality.ts');
    const { editorialQCKey } = require('../src/lib/editorialQuality.ts');
    const qc = type === 'ebook' ? await runContentQC(prod, project.brandIntelligence, scope) : undefined;
    const ready = await confirmResult(project, started, products, scope, qc ? await editorialQCKey(prod,project.brandIntelligence) : undefined, qc ? {key:qc.key,accuracy:true,alignment:true,usefulness:true,evidenceNote:'Fixture synthetic; no external factual claims.'} : undefined);
    project = updateWorkItem(project, IDS.rev1, itemId, () => ready);
  }

  // Verify Paket Core is ready while Paket Pro is not ready (missing itemUpsell confirmation)
  const activeRev1 = project.productionWorkspace.revisions[IDS.rev1];
  assert.equal(getPackageReadiness(preview1.envelope.payload.packages[0], activeRev1, project.id, products).ready, true);
  assert.equal(getPackageReadiness(preview1.envelope.payload.packages[1], activeRev1, project.id, products).ready, false);

  // Export report for Paket Core
  const reportOut = await prepareReport(project, products, [IDS.pkgCore]);
  const validated = validateReport(JSON.parse(reportOut.raw).envelope.payload);
  assert.deepEqual(validated.selectedPackageIds, [IDS.pkgCore]);

  // Now import Revision 2 where only itemMain brief changed
  const preview2 = await previewPlan(JSON.stringify(wrap(makePlanEnvelope({
    handoffId: IDS.handoff2,
    revId: IDS.rev2,
    createdAt: '2026-12-09T11:00:00Z',
    mainDescription: 'Versi 2 dengan revisi brief',
  }))));
  const preservedDecisions = Object.fromEntries(
    preview2.envelope.payload.items.map(item => [
      item.itemId,
      fulfillmentDecision(project.productionWorkspace.revisions[IDS.rev1].items[item.itemId]),
    ]),
  );
  const revisedProject = acceptPlan(preview2, [project], products, preservedDecisions);
  const rev2Items = revisedProject.productionWorkspace.revisions[IDS.rev2].items;

  // Changed item becomes needs_review while preserving old saved product reference; unchanged item stays ready
  assert.equal(rev2Items[IDS.itemMain].status, 'needs_review');
  assert.equal(rev2Items[IDS.itemShared].status, 'ready');
  const oldMainProductId = rev2Items[IDS.itemMain].reservedProductId;
  assert.ok(products.some(p => p.id === oldMainProductId));

  // Starting replacement reserves a new product ID without deleting the old product
  const replacement = startReplacement(rev2Items[IDS.itemMain]);
  assert.equal(replacement.status, 'in_progress');
  assert.notEqual(replacement.reservedProductId, oldMainProductId);
  assert.ok(products.some(p => p.id === oldMainProductId));
});
