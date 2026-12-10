const assert = require('node:assert/strict');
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

const { productTypes } = require('../src/lib/productionWire.ts');
const {
  DEFAULT_PRODUCT_PROFILE_CONFIG,
  PRODUCT_PROFILES,
  buildProductPrompts,
} = require('../src/lib/productProfiles.ts');

const sampleBI = {
  project_name: 'Tidur Bayi Tenang',
  brand_name: 'Nala Parenting',
  niche: 'Pendampingan Tidur Bayi 0-12 Bulan',
  target_audience: 'Orang tua baru dengan bayi 0-12 bulan',
  pain_points: ['Bayi sering terbangun malam hari', 'Bingung menata kamar bayi yang aman'],
  goals: ['Rutinitas tidur lebih tenang dan aman'],
  usp: ['Pendekatan lembut berbasis keamanan tidur bayi'],
  positioning: 'Panduan praktis orang tua muda yang realistis',
  tone_of_voice: 'Hangat, tenang, dan praktis',
  offer: 'Paket Panduan Tidur Bayi Tenang',
  offer_blueprint: {
    product_title: 'Panduan Tidur Bayi Tenang',
    product_promise: 'Membantu orang tua menata rutinitas tidur bayi yang aman dan konsisten',
    mechanism_or_solution: 'Ritual malam bertahap + pencatatan pola tidur harian',
    price: 'IDR 149000',
    bonuses: ['Jurnal Tidur Bayi Harian', 'Checklist Kamar Bayi Aman'],
    upsell: 'Kelas Konsultasi Lanjutan 1-on-1',
    guarantee: 'Akses pembaruan materi',
    constraints: ['Tidak menjanjikan bayi tidur sepanjang malam dalam 7 hari'],
  },
};

test('all 8 ProductType entries define specialized profiles and relevant configurator controls', () => {
  for (const type of productTypes) {
    const profile = PRODUCT_PROFILES[type];
    assert.ok(profile, `Missing profile for ${type}`);
    assert.ok(profile.roleSummary.length > 10);
    assert.ok(profile.minimumSections.length >= 4);
    assert.ok(profile.controls.includes('language'));
  }
  assert.ok(!PRODUCT_PROFILES.checklist.controls.includes('chapters'));
  assert.ok(!PRODUCT_PROFILES.workbook.controls.includes('chapters'));
  assert.ok(!PRODUCT_PROFILES['template-pack'].controls.includes('chapters'));
  assert.ok(!PRODUCT_PROFILES['lead-magnet'].controls.includes('depthLevel'));
  assert.deepEqual(PRODUCT_PROFILES.checklist.controls, ['checklistCategories', 'itemsPerCategory', 'includeFollowUp', 'language']);
  assert.deepEqual(PRODUCT_PROFILES.workbook.controls, ['workbookExercises', 'exerciseType', 'answerSpaceSize', 'language']);
  assert.deepEqual(PRODUCT_PROFILES['template-pack'].controls, ['templateCount', 'templatePeriod', 'templateFormatStyle', 'templateFieldFocus', 'language']);
});

test('checklist, workbook, and template-pack prompts enforce type-specific structure instead of 6 generic chapters', () => {
  const checklist = buildProductPrompts({
    productType: 'checklist',
    brandIntelligence: sampleBI,
    titleIdea: 'Checklist Kamar Bayi Aman',
    config: {
      ...DEFAULT_PRODUCT_PROFILE_CONFIG,
      checklistCategories: 5,
      itemsPerCategory: 7,
      includeFollowUp: true,
    },
  });
  assert.match(checklist.userPrompt, /Audit Checklist/);
  assert.match(checklist.userPrompt, /5 kategori pemeriksaan/);
  assert.match(checklist.userPrompt, /7 butir pemeriksaan/);
  assert.match(checklist.userPrompt, /- \[ \]/);
  assert.match(checklist.userPrompt, /Tindak Lanjut & Catatan Perbaikan/);
  assert.match(checklist.userPrompt, /JANGAN menulisnya sebagai bab ebook/);

  const workbook = buildProductPrompts({
    productType: 'workbook',
    brandIntelligence: sampleBI,
    titleIdea: 'Workbook Rutinitas Malam Bayi',
    config: {
      ...DEFAULT_PRODUCT_PROFILE_CONFIG,
      workbookExercises: 4,
      exerciseType: 'rencana-aksi',
      answerSpaceSize: 'luas',
    },
  });
  assert.match(workbook.userPrompt, /4 latihan/);
  assert.match(workbook.userPrompt, /Contoh Pengerjaan/);
  assert.match(workbook.userPrompt, /Ruang Jawaban/);
  assert.match(workbook.userPrompt, /Refleksi & Evaluasi Mandiri/);
  assert.match(workbook.userPrompt, /rencana aksi/i);

  const templatePack = buildProductPrompts({
    productType: 'template-pack',
    brandIntelligence: sampleBI,
    titleIdea: 'Jurnal Tidur Bayi',
    config: {
      ...DEFAULT_PRODUCT_PROFILE_CONFIG,
      templateCount: 2,
      templatePeriod: 'harian',
      templateFieldFocus: 'waktu mulai/akhir tidur, durasi, catatan',
    },
  });
  assert.match(templatePack.userPrompt, /2 template/);
  assert.match(templatePack.userPrompt, /Template Kosong \(Siap Pakai\)/);
  assert.match(templatePack.userPrompt, /Contoh Terisi \(Terpisah\)/);
  assert.match(templatePack.userPrompt, /waktu mulai\/akhir tidur, durasi, catatan/);
  assert.doesNotMatch(templatePack.userPrompt, /6 bab detail/);
});

test('remaining 5 ProductType prompts enforce specialized structures and quality boundaries', () => {
  const sop = buildProductPrompts({
    productType: 'sop',
    brandIntelligence: sampleBI,
    titleIdea: 'SOP Sterilisasi Perlengkapan Bayi',
    config: { ...DEFAULT_PRODUCT_PROFILE_CONFIG, sopSteps: 6, sopRoleScope: 'tim-operasional' },
  });
  assert.match(sop.userPrompt, /6 tahap berurutan/);
  assert.match(sop.userPrompt, /Titik Kontrol & Verifikasi Kualitas/);
  assert.match(sop.userPrompt, /Pengecualian & Jalur Eskalasi/);

  const promptPack = buildProductPrompts({
    productType: 'prompt-pack',
    brandIntelligence: sampleBI,
    titleIdea: 'Prompt Evaluasi Pola Tidur',
    config: { ...DEFAULT_PRODUCT_PROFILE_CONFIG, promptCount: 5, includePromptExamples: true },
  });
  assert.match(promptPack.userPrompt, /5 prompt/);
  assert.match(promptPack.userPrompt, /Prompt Siap Salin/);
  assert.match(promptPack.userPrompt, /```text/);

  const miniCourse = buildProductPrompts({
    productType: 'mini-course',
    brandIntelligence: sampleBI,
    titleIdea: 'Mini Course Tidur Bayi Mandiri',
    config: { ...DEFAULT_PRODUCT_PROFILE_CONFIG, modules: 4, courseEvaluationType: 'kuis-mandiri' },
  });
  assert.match(miniCourse.userPrompt, /4 modul/);
  assert.match(miniCourse.userPrompt, /Evaluasi Pemahaman/);

  const leadMagnet = buildProductPrompts({
    productType: 'lead-magnet',
    brandIntelligence: sampleBI,
    titleIdea: 'Panduan Cepat Atasi Bingung Puting',
    config: { ...DEFAULT_PRODUCT_PROFILE_CONFIG, leadMagnetLength: 'ultra-ringkas' },
  });
  assert.match(leadMagnet.userPrompt, /JANGAN memanjangkan Lead Magnet menjadi ebook multi-bab/);

  const ebook = buildProductPrompts({
    productType: 'ebook',
    brandIntelligence: sampleBI,
    titleIdea: 'Panduan Lengkap Tidur Bayi',
    config: { ...DEFAULT_PRODUCT_PROFILE_CONFIG, chapters: 7 },
  });
  assert.match(ebook.userPrompt, /7 bab/);
  assert.match(ebook.userPrompt, /JANGAN menyisipkan kelangkaan palsu/);
  assert.doesNotMatch(ebook.userPrompt, /mengambil kuota terbatas/i);
});

test('productionContext enforces strict item isolation without mixing other bonuses or upsells', () => {
  const bonusPrompt = buildProductPrompts({
    productType: 'checklist',
    brandIntelligence: sampleBI,
    titleIdea: 'Checklist Kamar Bayi Aman',
    config: DEFAULT_PRODUCT_PROFILE_CONFIG,
    productionContext: {
      title: 'Checklist Kamar Bayi Aman',
      description: 'Pemeriksaan keamanan boks tidur, suhu ruang, pencahayaan, dan posisi tidur aman.',
      primaryRole: 'bonus',
    },
  });

  assert.match(bonusPrompt.systemInstruction, /Peran Item dalam Paket: Bonus/);
  assert.match(bonusPrompt.systemInstruction, /JANGAN mencampurkan isi produk utama lain, bonus lain, atau materi upsell lain/);
  assert.doesNotMatch(bonusPrompt.systemInstruction, /Kelas Konsultasi Lanjutan 1-on-1/);
  assert.doesNotMatch(bonusPrompt.systemInstruction, /Jurnal Tidur Bayi Harian/);
  assert.match(bonusPrompt.systemInstruction, /Tidak menjanjikan bayi tidur sepanjang malam dalam 7 hari/);
  assert.match(bonusPrompt.systemInstruction, /JANGAN menyisipkan CTA penjualan/);
});
