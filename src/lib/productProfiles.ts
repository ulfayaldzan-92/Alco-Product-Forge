import type { BrandIntelligence, ProductType } from '../types';
import type { Role } from './productionWire';

export type ExerciseType = 'campuran' | 'refleksi-terpandu' | 'studi-kasus' | 'rencana-aksi';
export type AnswerSpaceSize = 'ringkas' | 'sedang' | 'luas';
export type SopRoleScope = 'individu' | 'tim-operasional' | 'lintas-divisi';
export type PromptScenario = 'umum' | 'konten-pemasaran' | 'operasional-bisnis' | 'riset-analisis';
export type TemplatePeriod = 'harian' | 'mingguan' | 'bulanan' | 'per-proyek';
export type TemplateFormatStyle = 'tabel-dan-formulir' | 'tabel-pelacakan' | 'formulir-terstruktur';
export type CourseEvaluationType = 'kuis-mandiri' | 'tugas-praktik' | 'gabungan';
export type LeadMagnetFocus = 'panduan-cepat' | 'kerangka-praktis' | 'studi-langkah';
export type LeadMagnetLength = 'ultra-ringkas' | 'standar-taktis';
export type DepthLevel = 'Fundamental' | 'Comprehensive' | 'Masterclass';

export interface ProductProfileConfig {
  language: 'id' | 'en';
  depthLevel: DepthLevel;
  chapters: number;
  modules: number;
  workbookExercises: number;
  exerciseType: ExerciseType;
  answerSpaceSize: AnswerSpaceSize;
  checklistCategories: number;
  itemsPerCategory: number;
  includeFollowUp: boolean;
  sopSteps: number;
  sopRoleScope: SopRoleScope;
  promptCount: number;
  promptScenario: PromptScenario;
  includePromptExamples: boolean;
  templateCount: number;
  templatePeriod: TemplatePeriod;
  templateFormatStyle: TemplateFormatStyle;
  templateFieldFocus: string;
  courseEvaluationType: CourseEvaluationType;
  leadMagnetFocus: LeadMagnetFocus;
  leadMagnetLength: LeadMagnetLength;
  toneIntensity: number;
  targetKeywords: string;
  excludedPhrases: string;
}

export const DEFAULT_PRODUCT_PROFILE_CONFIG: ProductProfileConfig = {
  language: 'id',
  depthLevel: 'Comprehensive',
  chapters: 6,
  modules: 5,
  workbookExercises: 5,
  exerciseType: 'campuran',
  answerSpaceSize: 'sedang',
  checklistCategories: 4,
  itemsPerCategory: 6,
  includeFollowUp: true,
  sopSteps: 5,
  sopRoleScope: 'tim-operasional',
  promptCount: 8,
  promptScenario: 'umum',
  includePromptExamples: true,
  templateCount: 3,
  templatePeriod: 'harian',
  templateFormatStyle: 'tabel-dan-formulir',
  templateFieldFocus: '',
  courseEvaluationType: 'gabungan',
  leadMagnetFocus: 'panduan-cepat',
  leadMagnetLength: 'standar-taktis',
  toneIntensity: 50,
  targetKeywords: '',
  excludedPhrases: '',
};

export type ConfigControlKey =
  | 'chapters'
  | 'modules'
  | 'depthLevel'
  | 'language'
  | 'workbookExercises'
  | 'exerciseType'
  | 'answerSpaceSize'
  | 'checklistCategories'
  | 'itemsPerCategory'
  | 'includeFollowUp'
  | 'sopSteps'
  | 'sopRoleScope'
  | 'promptCount'
  | 'promptScenario'
  | 'includePromptExamples'
  | 'templateCount'
  | 'templatePeriod'
  | 'templateFormatStyle'
  | 'templateFieldFocus'
  | 'courseEvaluationType'
  | 'leadMagnetFocus'
  | 'leadMagnetLength';

export interface ProductProfileDefinition {
  type: ProductType;
  label: string;
  roleSummary: string;
  minimumSections: string[];
  controls: ConfigControlKey[];
}

export const PRODUCT_PROFILES: Record<ProductType, ProductProfileDefinition> = {
  ebook: {
    type: 'ebook',
    label: 'Ebook Premium',
    roleSummary: 'Bacaan terstruktur dengan hierarki bab, contoh relevan, dan langkah penerapan.',
    minimumSections: ['Judul', 'Pengantar', 'Daftar Isi', 'Bab & Subbab', 'Contoh', 'Penutup'],
    controls: ['chapters', 'depthLevel', 'language'],
  },
  workbook: {
    type: 'workbook',
    label: 'Interactive Workbook',
    roleSummary: 'Lembar kerja praktis berisi latihan, contoh pengerjaan, ruang jawaban, dan refleksi.',
    minimumSections: ['Tujuan Workbook', 'Petunjuk Pengerjaan', 'Latihan Terpandu', 'Contoh Pengerjaan', 'Ruang Jawaban', 'Refleksi Mandiri'],
    controls: ['workbookExercises', 'exerciseType', 'answerSpaceSize', 'language'],
  },
  checklist: {
    type: 'checklist',
    label: 'Audit Checklist',
    roleSummary: 'Daftar periksa terukur per kategori dengan kotak centang nyata dan kolom tindak lanjut.',
    minimumSections: ['Tujuan', 'Petunjuk Penggunaan', 'Kategori & Butir Pemeriksaan', 'Tindak Lanjut', 'Rekap Pemeriksaan'],
    controls: ['checklistCategories', 'itemsPerCategory', 'includeFollowUp', 'language'],
  },
  sop: {
    type: 'sop',
    label: 'Enterprise SOP',
    roleSummary: 'Prosedur operasional berurutan dengan peran jelas, kontrol mutu, eskalasi, dan rekaman.',
    minimumSections: ['Kontrol Versi', 'Tujuan & Ruang Lingkup', 'Peran & Tanggung Jawab', 'Prasyarat', 'Prosedur Berurutan', 'Titik Kontrol', 'Pengecualian', 'Rekaman Kerja'],
    controls: ['sopSteps', 'sopRoleScope', 'depthLevel', 'language'],
  },
  'prompt-pack': {
    type: 'prompt-pack',
    label: 'Expert Prompt Pack',
    roleSummary: 'Kumpulan prompt siap salin lengkap dengan variabel konsisten, cara pakai, contoh, dan batasan.',
    minimumSections: ['Tujuan & Cara Pakai Umum', 'Indeks Prompt', 'Prompt Siap Salin', 'Variabel Input', 'Contoh Input/Output', 'Batasan'],
    controls: ['promptCount', 'promptScenario', 'includePromptExamples', 'language'],
  },
  'template-pack': {
    type: 'template-pack',
    label: 'Operational Templates',
    roleSummary: 'Tabel dan formulir fungsional dengan template kosong terpisah dari contoh terisi.',
    minimumSections: ['Tujuan & Petunjuk', 'Template Kosong (Siap Pakai)', 'Contoh Terisi (Terpisah)', 'Definisi Field & Unit'],
    controls: ['templateCount', 'templatePeriod', 'templateFormatStyle', 'templateFieldFocus', 'language'],
  },
  'mini-course': {
    type: 'mini-course',
    label: 'Mini Course Outline',
    roleSummary: 'Materi belajar mandiri per modul disertai aktivitas praktik, evaluasi, dan rangkuman.',
    minimumSections: ['Tujuan Belajar', 'Peta Kurikulum', 'Modul Mandiri', 'Aktivitas Praktis', 'Evaluasi', 'Rangkuman'],
    controls: ['modules', 'courseEvaluationType', 'depthLevel', 'language'],
  },
  'lead-magnet': {
    type: 'lead-magnet',
    label: 'Lead Magnet Product',
    roleSummary: 'Panduan cepat bernilai tinggi yang langsung menyelesaikan satu masalah spesifik tanpa bertele-tele.',
    minimumSections: ['Masalah Spesifik', 'Solusi Ringkas', 'Langkah Praktis', 'Contoh / Alat Bantu Ringkas'],
    controls: ['leadMagnetFocus', 'leadMagnetLength', 'language'],
  },
};

const ROLE_TEXT: Record<Role, string> = {
  main: 'Produk Utama',
  bonus: 'Bonus',
  bump: 'Order Bump',
  upsell: 'Upsell',
};

const EXERCISE_TYPE_LABELS: Record<ExerciseType, string> = {
  campuran: 'Campuran refleksi, analisis, dan rencana aksi',
  'refleksi-terpandu': 'Refleksi dan pemetaan kondisi pribadi/tim',
  'studi-kasus': 'Analisis skenario dan pemecahan masalah terapan',
  'rencana-aksi': 'Penyusunan rencana aksi dan jadwal eksekusi',
};

const ANSWER_SPACE_LABELS: Record<AnswerSpaceSize, string> = {
  ringkas: 'Ringkas (2–3 baris atau tabel pendek per pertanyaan)',
  sedang: 'Sedang (4–6 baris atau tabel 4 baris siap tulis)',
  luas: 'Luas (blok ruang tulis bertingkat atau tabel 6 baris terstruktur)',
};

const SOP_ROLE_LABELS: Record<SopRoleScope, string> = {
  individu: 'Pelaksana tunggal / pemilik peran mandiri',
  'tim-operasional': 'Tim operasional kecil–menengah (Pelaksana, Pemeriksa, Penanggung Jawab)',
  'lintas-divisi': 'Lintas divisi / organisasi terstruktur dengan eskalasi berjenjang',
};

const PROMPT_SCENARIO_LABELS: Record<PromptScenario, string> = {
  umum: 'Umum sesuai topik & kebutuhan audiens utama',
  'konten-pemasaran': 'Pembuatan materi komunikasi, edukasi, dan copywriting praktis',
  'operasional-bisnis': 'Perencanaan, dokumentasi kerja, evaluasi, dan pengambilan keputusan',
  'riset-analisis': 'Analisis kebutuhan, audit data kualitatif, dan penyusunan sintesis',
};

const TEMPLATE_PERIOD_LABELS: Record<TemplatePeriod, string> = {
  harian: 'Harian (per tanggal / jam / sesi)',
  mingguan: 'Mingguan (rekap 7 hari / target mingguan)',
  bulanan: 'Bulanan (rekap siklus bulanan)',
  'per-proyek': 'Per Proyek / Per Kasus (berbasis tahapan atau transaksi)',
};

const TEMPLATE_FORMAT_LABELS: Record<TemplateFormatStyle, string> = {
  'tabel-dan-formulir': 'Kombinasi tabel pencatatan Markdown dan formulir field terstruktur',
  'tabel-pelacakan': 'Dominan tabel pelacakan terstruktur dengan unit dan periode eksplisit',
  'formulir-terstruktur': 'Dominan formulir isian per item dengan bagian field dan ringkasan',
};

const COURSE_EVALUATION_LABELS: Record<CourseEvaluationType, string> = {
  'kuis-mandiri': 'Kuis pemahaman mandiri dengan kunci jawaban singkat',
  'tugas-praktik': 'Tugas praktik langsung dengan kriteria keberhasilan',
  gabungan: 'Gabungan kuis pemahaman singkat dan tugas praktik per modul',
};

const LEAD_MAGNET_FOCUS_LABELS: Record<LeadMagnetFocus, string> = {
  'panduan-cepat': 'Panduan cepat langkah demi langkah yang langsung bisa dipraktikkan hari ini',
  'kerangka-praktis': 'Kerangka kerja ringkas dan alat bantu pengambilan keputusan cepat',
  'studi-langkah': 'Contoh penerapan konkret beserta langkah penyesuaiannya',
};

const LEAD_MAGNET_LENGTH_LABELS: Record<LeadMagnetLength, string> = {
  'ultra-ringkas': 'Ultra-ringkas (padat, langsung ke inti dalam 3–5 bagian pendek)',
  'standar-taktis': 'Standar taktis (fokus pada solusi praktis tanpa pembahasan panjang ala ebook)',
};

export interface ProductionPromptContext {
  title: string;
  description: string;
  primaryRole?: Role;
}

export function buildProductPrompts({
  productType,
  brandIntelligence: bi,
  titleIdea,
  config,
  productionContext,
}: {
  productType: ProductType;
  brandIntelligence: BrandIntelligence;
  titleIdea: string;
  config: ProductProfileConfig;
  productionContext?: ProductionPromptContext;
}): { systemInstruction: string; userPrompt: string } {
  const profile = PRODUCT_PROFILES[productType];
  const intensityLabel =
    config.toneIntensity < 30
      ? 'Sangat kasual, mengalir, penuh empati dan bahasa sehari-hari yang jernih'
      : config.toneIntensity > 70
      ? 'Sangat formal, terstruktur, dan berstandar profesional korporasi'
      : 'Profesional, hangat, lugas, dan mudah langsung diterapkan';

  const resolvedTitle = (productionContext?.title || titleIdea || '').trim();
  const blueprint = bi.offer_blueprint;
  const constraints = (blueprint?.constraints || []).filter(Boolean);

  const isolationBlock = productionContext
    ? `BATASAN RUANG LINGKUP ITEM PRODUKSI (WAJIB DIPATUHI):
- Judul Item Aktif: "${productionContext.title}"
- Peran Item dalam Paket: ${productionContext.primaryRole ? ROLE_TEXT[productionContext.primaryRole] : 'Item Produksi'}
- Brief Item Aktif: ${productionContext.description || 'Ikuti judul item aktif secara fokus dan relevan.'}
- Fokuslah 100% hanya pada fungsi dan cakupan item ini. JANGAN mencampurkan isi produk utama lain, bonus lain, atau materi upsell lain ke dalam dokumen ini.`
    : `KONTEKS PENAWARAN PROYEK:
- Core Offer: ${bi.offer || '-'}
- Janji Produk: ${blueprint?.product_promise || 'Pastikan isi produk relevan dan dapat langsung diterapkan pembeli.'}
- Mekanisme Solusi: ${blueprint?.mechanism_or_solution || 'Berikan langkah nyata yang dapat dijalankan audiens.'}`;

  const systemInstruction = `Anda adalah Product Creation Director di Aladzan Corpora Ecosystem yang memproduksi aset digital bernilai pakai tinggi dalam format "${profile.label}".

KONTEKS BRAND INTELLIGENCE:
- Brand Name: ${bi.brand_name}
- Niche: ${bi.niche || '-'}
- Target Audience: ${bi.target_audience || '-'}
- Pain Points Audiens: ${bi.pain_points.join(', ') || '-'}
- Goals Audiens: ${bi.goals.join(', ') || '-'}
- Tone of Voice: ${bi.tone_of_voice || 'Direct, professional, practical'}
- Positioning: ${bi.positioning || '-'}
- USP: ${bi.usp.join(', ') || '-'}
${constraints.length > 0 ? `- Batasan Penawaran: ${constraints.join(' | ')}` : ''}

${isolationBlock}

ATURAN KUALITAS WAJIB (STANDARD V1):
1. Jenis produk ini adalah "${profile.label}" (${profile.roleSummary}). JANGAN mengubah formatnya menjadi buku 6 bab generik.
2. Pembeli/pengguna menginginkan produk yang langsung siap digunakan sesuai fungsinya tanpa perbaikan struktural.
3. JANGAN menyisipkan CTA penjualan produk yang sudah dibeli, kalimat promosi agresif, kelangkaan palsu ("kuota terbatas", "promo berakhir"), atau menjanjikan bonus baru yang tidak tercantum.
4. JANGAN mengarang referensi ilmiah, kutipan buku, data statistik palsu, studi kasus faktual fiktif, atau jaminan hasil mutlak (khusus topik kesehatan, bayi/anak, keselamatan, hukum, atau keuangan, berikan panduan praktis yang aman serta anjurkan verifikasi tenaga profesional bila relevan).
5. JANGAN mengklaim fitur yang tidak tersedia pada dokumen Markdown/PDF ini (misalnya jangan menyebut "file Excel otomatis" atau "PDF interaktif digital yang bisa diketik langsung di layar" kecuali hanya sebagai formulir siap cetak).
6. Gunakan Markdown standar yang bersih dan konsisten agar mudah dirender ke preview maupun PDF:
   - Gunakan heading ATX (#, ##, ###) secara berurutan tanpa melompati level.
   - Gunakan tabel Markdown valid (| Kolom | ... | dengan baris pemisah |---|---|).
   - Gunakan task list (- [ ]) untuk daftar centang nyata.
   - Gunakan fenced code block (\`\`\`text ... \`\`\`) untuk prompt yang disalin.
   - Hindari kotak ASCII art yang berantakan atau tag HTML mentah.

GAYA BAHASA & KONFIGURASI:
- Gaya penulisan: ${intensityLabel}
- Kedalaman materi: ${config.depthLevel}
- Bahasa output: ${config.language === 'id' ? 'Bahasa Indonesia yang jernih, akurat, alami, dan siap pakai' : 'Clear, accurate, actionable English'}
- Kata kunci target: ${config.targetKeywords.trim() || 'Tidak ada target khusus'}
- Frasa yang dilarang digunakan: ${config.excludedPhrases.trim() || 'Tidak ada'}`;

  const structurePrompt = buildTypeSpecificPrompt({
    productType,
    resolvedTitle,
    config,
    brandName: bi.brand_name,
    targetAudience: bi.target_audience,
    productionContext,
  });

  return {
    systemInstruction,
    userPrompt: structurePrompt,
  };
}

function buildTypeSpecificPrompt({
  productType,
  resolvedTitle,
  config,
  brandName,
  targetAudience,
  productionContext,
}: {
  productType: ProductType;
  resolvedTitle: string;
  config: ProductProfileConfig;
  brandName: string;
  targetAudience: string;
  productionContext?: ProductionPromptContext;
}): string {
  const titleLine = resolvedTitle
    ? `Judul Produk: "${resolvedTitle}"`
    : `Judul Produk: Tentukan judul yang spesifik, jelas fungsinya, dan relevan dengan kebutuhan ${targetAudience || 'audiens'}.`;

  const briefNote = productionContext?.description
    ? `\nBrief Khusus Item:\n${productionContext.description}\n`
    : '';

  switch (productType) {
    case 'checklist':
      return `Buatkan **Audit Checklist** siap cetak yang sangat praktis dan terukur.
${titleLine}${briefNote}
STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Checklist]\` diikuti ringkasan 1–2 kalimat.
2. \`## Tujuan\` — jelaskan secara ringkas hasil verifikasi yang ingin dicapai dan kapan checklist ini dipakai.
3. \`## Petunjuk Penggunaan\` — jelaskan cara memeriksa, menandai kotak centang saat cetak, dan menentukan status selesai.
4. Buat tepat **${config.checklistCategories} kategori pemeriksaan** (\`## Kategori 1: [Nama Kategori]\`, dst.).
   - Di setiap kategori, buat tepat **${config.itemsPerCategory} butir pemeriksaan** menggunakan sintaks Markdown task list \`- [ ] ...\`.
   - Setiap butir WAJIB berupa **satu tindakan atau kondisi spesifik yang dapat diperiksa langsung (ya/tidak)**, bukan penjelasan teori atau paragraf panjang.
   - Bila perlu batas ukuran atau kriteria aman, sebutkan secara konkret di dalam butirnya tanpa membuat klaim medis/keamanan palsu.
5. ${
        config.includeFollowUp
          ? `\`## Tindak Lanjut & Catatan Perbaikan\` — sediakan tabel Markdown kosong siap cetak dengan kolom:\n| No | Kategori / Butir yang Perlu Tindak Lanjut | Tindakan Perbaikan | Penanggung Jawab | Target Selesai |\n|---|---|---|---|---| (isi 6 baris kosong berpenomoran 1–6 agar siap diisi saat audit).`
          : `\`## Catatan Pemeriksaan\` — sediakan ruang catatan singkat dalam bentuk daftar bernomor untuk mencatat temuan lapangan.`
      }
6. \`## Rekap Pemeriksaan\` — tabel ringkas persentase/jumlah butir lulus per kategori untuk mengecek kesiapan akhir.

LARANGAN KHUSUS:
- JANGAN menulisnya sebagai bab ebook (jangan ada "Bab 1", "Bab 2", atau esai panjang).
- JANGAN menyisipkan CTA penjualan, promosi produk lain, atau bonus.`;

    case 'workbook':
      return `Buatkan **Workbook Latihan Praktis** yang siap cetak dan langsung dapat dikerjakan mandiri oleh ${targetAudience || 'pembaca'}.
${titleLine}${briefNote}
KONFIGURASI WORKBOOK:
- Jumlah bagian latihan: **${config.workbookExercises} latihan**
- Jenis latihan utama: **${EXERCISE_TYPE_LABELS[config.exerciseType]}**
- Ukuran ruang jawaban: **${ANSWER_SPACE_LABELS[config.answerSpaceSize]}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Workbook]\`
2. \`## Tujuan Workbook\` — hasil konkret yang akan didapatkan pembaca setelah menyelesaikan seluruh latihan.
3. \`## Petunjuk Pengerjaan\` — instruksi langkah demi langkah agar latihan dapat dikerjakan mandiri tanpa memerlukan aplikasi atau materi eksternal tambahan yang tidak dijanjikan. (Catatan: jangan menyebut PDF ini dapat diketik interaktif secara digital).
4. Buat **${config.workbookExercises} bagian latihan** (\`## Latihan 1: [Judul Latihan]\`, dst.). Setiap latihan WAJIB memiliki subbagian berurutan:
   - \`### Tujuan & Instruksi Latihan\` — pertanyaan atau instruksi kerja spesifik.
   - \`### Contoh Pengerjaan (Ilustrasi)\` — 1 contoh nyata yang sudah diisi secara realistis sebagai panduan cara menjawab (tandai jelas sebagai ilustrasi).
   - \`### Ruang Jawaban\` — gunakan representasi terstruktur yang konsisten dan proporsional sesuai ukuran "${config.answerSpaceSize}": gunakan baris isian bernomor/berlabel dengan garis titik (\`............................................................\`) dan/atau tabel Markdown kosong berkolom jelas agar mudah diisi saat dicetak.
5. \`## Refleksi & Evaluasi Mandiri\` — berisi 3–5 pertanyaan evaluasi kemajuan beserta ruang jawaban penutup dan ringkasan komitmen aksi.

LARANGAN KHUSUS:
- JANGAN hanya berisi teori bacaan panjang tanpa instruksi latihan, contoh pengerjaan, dan ruang jawaban nyata.
- JANGAN menyisipkan CTA penjualan produk lain atau janji hasil instan.`;

    case 'template-pack':
      return `Buatkan **Operational Templates** siap pakai untuk kebutuhan pencatatan dan eksekusi nyata.
${titleLine}${briefNote}
KONFIGURASI TEMPLATE:
- Jumlah template berbeda yang saling melengkapi: **${config.templateCount} template**
- Periode pencatatan utama: **${TEMPLATE_PERIOD_LABELS[config.templatePeriod]}**
- Gaya struktur: **${TEMPLATE_FORMAT_LABELS[config.templateFormatStyle]}**
- Fokus kolom/field khusus: **${config.templateFieldFocus.trim() || 'Sesuaikan secara logis dengan judul, brief, unit ukur, dan periode'}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Paket Template]\`
2. \`## Tujuan & Petunjuk Penggunaan\` — jelaskan fungsi paket template, periode (${config.templatePeriod}), unit pengukuran yang digunakan (misal: jam/menit, tanggal, IDR, jumlah, status), serta aturan pengisian singkat.
3. Buat **${config.templateCount} template** (\`## Template 1: [Nama Template]\`, dst.). Setiap template WAJIB memisahkan kedua bagian ini secara tegas:
   - \`### Template Kosong (Siap Pakai)\` — tabel Markdown dan/atau formulir terstruktur yang **BENAR-BENAR KOSONG** (hanya berisi header kolom jelas lengkap dengan unit/format input, serta minimal 6–8 baris isian kosong siap pakai atau ruang field berlabel). JANGAN mencampurkan data contoh di dalam bagian template kosong!
   - \`### Contoh Terisi (Terpisah)\` — bagian tersendiri tepat setelah template kosong yang menampilkan 2–4 baris atau 1 formulir terisi secara realistis sesuai konteks audiens agar pembeli paham cara mengisinya.
4. \`## Daftar Field, Unit & Aturan Perhitungan\` — tabel Markdown yang menjelaskan tiap kolom/field (Nama Field | Tipe / Unit | Wajib/Opsional | Cara Mengisi atau Rumus Manual bila ada).
   - Bila ada total/durasi/selisih, tuliskan cara menghitung manualnya dengan jelas. JANGAN mengklaim file ini otomatis menghitung rumus Excel atau berbentuk file XLSX jika tidak disediakan.

LARANGAN KHUSUS:
- JANGAN menulisnya seperti bab ebook atau artikel opini.
- JANGAN mencampurkan isi contoh terisi ke dalam tabel template kosong.
- JANGAN menyisipkan CTA penjualan atau bonus lain.`;

    case 'sop':
      return `Buatkan **Standard Operating Procedure (SOP)** operasional yang presisi, siap diaudit, dan langsung dapat dijalankan oleh tim.
${titleLine}${briefNote}
KONFIGURASI SOP:
- Jumlah tahapan prosedur inti: **${config.sopSteps} tahap berurutan**
- Cakupan peran: **${SOP_ROLE_LABELS[config.sopRoleScope]}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul SOP]\`
2. \`## Informasi Dokumen & Kontrol Versi\` — tabel Markdown metadata SOP (Nama SOP, Kode Dokumen, Versi 1.0, Pemilik Proses / Brand \`${brandName}\`, Cakupan Peran, Frekuensi Review).
3. \`## Tujuan & Ruang Lingkup\` — apa yang diatur, batasan proses mulai hingga selesai, dan kondisi penerapan.
4. \`## Peran & Tanggung Jawab\` — tabel Markdown (\`Peran | Tanggung Jawab Utama | Wewenang Keputusan\`).
5. \`## Prasyarat & Peralatan\` — dokumen, akses, bahan, atau kondisi awal yang harus siap sebelum prosedur dimulai.
6. \`## Prosedur Kerja\` — bagi menjadi **${config.sopSteps} langkah berurutan** (\`### Langkah 1: [Nama Tahap]\`, dst.), masing-masing memuat:
   - Pelaksana & input yang diterima
   - Instruksi tindakan berurutan (1, 2, 3...)
   - **Kriteria Selesai** (standar konkret bahwa tahap ini tuntas)
7. \`## Titik Kontrol & Verifikasi Kualitas\` — tabel checkpoint untuk memastikan tidak ada kesalahan sebelum lanjut/selesai.
8. \`## Pengecualian & Jalur Eskalasi\` — kondisi darurat/tidak normal dan siapa yang harus dihubungi.
9. \`## Rekaman & Bukti Kerja\` — daftar log/catatan/artefak yang wajib disimpan sebagai bukti pelaksanaan SOP.

LARANGAN KHUSUS:
- JANGAN mengarang regulasi atau nomor ISO/standar fiktif yang tidak diminta.
- JANGAN menyisipkan CTA penjualan.`;

    case 'prompt-pack':
      return `Buatkan **Expert Prompt Pack** berisi prompt AI teruji secara struktural yang langsung bisa disalin dan dipakai.
${titleLine}${briefNote}
KONFIGURASI PROMPT PACK:
- Jumlah prompt: **${config.promptCount} prompt**
- Fokus skenario: **${PROMPT_SCENARIO_LABELS[config.promptScenario]}**
- Contoh input/output: **${config.includePromptExamples ? 'Wajib sertakan contoh ilustratif per prompt' : 'Fokus pada prompt dan variabel tanpa contoh panjang'}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Prompt Pack]\`
2. \`## Tujuan & Cara Pakai Umum\` — jelaskan tujuan paket prompt, aturan mengganti placeholder \`[NAMA_VARIABEL]\` dengan huruf kapital yang konsisten, serta catatan bahwa kualitas output tetap bergantung pada konteks input pengguna (tanpa janji hasil pasti).
3. \`## Indeks Prompt\` — tabel Markdown daftar **${config.promptCount} prompt** (\`No | Nama Prompt | Kegunaan Utama | Variabel Kunci\`).
4. Buat **${config.promptCount} prompt** (\`## Prompt 1: [Nama Prompt]\`, dst.). Setiap prompt WAJIB memuat:
   - \`### Tujuan & Variabel Input\` — jelaskan kapan dipakai dan daftar seluruh placeholder \`[VARIABEL]\` yang muncul di dalam prompt.
   - \`### Prompt Siap Salin\` — tulis prompt lengkap di dalam blok kode Markdown \`\`\`text ... \`\`\` agar mudah disalin utuh tanpa tercampur penjelasan lain.
   - \`### Cara Pakai Singkat\` — 2–3 langkah menempelkan dan menyesuaikan input.
   ${config.includePromptExamples ? `- \`### Contoh Input & Output (Ilustrasi)\` — tampilkan 1 set contoh input variabel beserta ringkasan contoh output realistis (tandai sebagai ilustrasi).` : ''}
5. \`## Batasan Penggunaan\` — hal yang perlu diperiksa manusia sebelum memakai hasil AI (fakta, nada bahasa, kepatuhan).

LARANGAN KHUSUS:
- Pastikan setiap \`[VARIABEL]\` di blok prompt tercatat konsisten pada daftar variabel.
- JANGAN menyisipkan CTA penjualan produk lain.`;

    case 'mini-course':
      return `Buatkan materi lengkap **Mini Course** pembelajaran mandiri untuk ${targetAudience || 'peserta'}.
${titleLine}${briefNote}
KONFIGURASI MINI COURSE:
- Jumlah modul berurutan: **${config.modules} modul**
- Bentuk evaluasi: **${COURSE_EVALUATION_LABELS[config.courseEvaluationType]}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Mini Course]\`
2. \`## Tujuan Belajar\` — 3–5 capaian belajar konkret dan terukur setelah menyelesaikan seluruh modul.
3. \`## Peta Kurikulum\` — tabel/daftar ringkas **${config.modules} modul** dan fokus masing-masing.
4. Buat **${config.modules} modul berurutan** (\`## Modul 1: [Judul Modul]\`, dst.). Setiap modul BUKAN sekadar kerangka atau daftar poin kosong, melainkan berisi:
   - \`### Tujuan Modul\`
   - \`### Materi Inti\` (penjelasan sistematis dan contoh penerapan yang dapat dipelajari secara mandiri)
   - \`### Aktivitas Praktis\` (latihan konkret yang langsung dikerjakan peserta setelah membaca modul)
5. \`## Evaluasi Pemahaman\` — ${COURSE_EVALUATION_LABELS[config.courseEvaluationType]} yang selaras langsung dengan tujuan belajar di awal, lengkap dengan panduan cek mandiri atau rubrik ringkas.
6. \`## Rangkuman & Rencana Penerapan\` — intisari seluruh modul dan langkah tindak lanjut belajar mandiri.

LARANGAN KHUSUS:
- JANGAN mengklaim adanya rekaman video, portal membership, atau sesi live jika hanya berupa dokumen materi ini.
- JANGAN menyisipkan kelangkaan palsu atau CTA penjualan agresif.`;

    case 'lead-magnet':
      return `Buatkan **Lead Magnet** yang fokus, ringkas, dan memberikan kemenangan cepat (quick win) bagi ${targetAudience || 'pembaca'}.
${titleLine}${briefNote}
KONFIGURASI LEAD MAGNET:
- Fokus manfaat utama: **${LEAD_MAGNET_FOCUS_LABELS[config.leadMagnetFocus]}**
- Panjang konten: **${LEAD_MAGNET_LENGTH_LABELS[config.leadMagnetLength]}**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Lead Magnet]\`
2. \`## Masalah Spesifik\` — jelaskan secara tajam satu hambatan utama yang sedang dialami pembaca.
3. \`## Solusi Ringkas\` — inti pendekatan yang mematahkan masalah tersebut tanpa bertele-tele.
4. \`## Langkah Praktis\` — langkah bernomor (3–6 langkah konkret) yang dapat langsung dipraktikkan dalam waktu singkat.
5. \`## Contoh / Alat Bantu Ringkas\` — sertakan 1 contoh terapan singkat ATAU mini checklist/tabel bantu ringkas siap pakai.
6. \`## Catatan Penerapan\` — 1 paragraf penutup yang memicu eksekusi langsung${!productionContext ? ` dan dapat menyebutkan secara singkat langkah lanjutan bersama ${brandName} tanpa bahasa promosi agresif atau kelangkaan palsu` : ' tanpa promosi penjualan produk lain'}.

LARANGAN KHUSUS:
- JANGAN memanjangkan Lead Magnet menjadi ebook multi-bab yang bertele-tele.
- JANGAN menyisipkan kelangkaan palsu ("kuota terbatas"), klaim hasil bombastis, atau referensi palsu.`;

    case 'ebook':
    default:
      return `Buatkan **Ebook Premium** yang sistematis, mendalam, akurat, dan nyaman dibaca dari awal hingga akhir.
${titleLine}${briefNote}
KONFIGURASI EBOOK:
- Jumlah bab utama: **${config.chapters} bab**

STRUKTUR WAJIB (IKUTI URUTAN INI DENGAN TEPAT):
1. Heading utama \`# [Judul Ebook]\`
2. \`## Pengantar\` — ikat pembaca melalui tantangan nyata mereka dan jelaskan peta bacaan buku ini.
3. \`## Daftar Isi\` — daftar **${config.chapters} bab** berurutan.
4. Buat tepat **${config.chapters} bab** (\`## Bab 1: [Judul Bab]\`, dst.). Setiap bab wajib berisi:
   - Pembahasan mendalam dan terstruktur dengan subbab (\`###\`) yang logis
   - Minimal 1 contoh penerapan atau ilustrasi studi kasus yang realistis (tandai sebagai ilustrasi bila bersifat simulasi)
   - Panduan langkah praktis di akhir bab agar materi dapat diterapkan pembaca
5. \`## Penutup\` — intisari perjalanan pembaca dan langkah penerapan selanjutnya yang relevan tanpa kelangkaan palsu atau sales pitch berulang.
6. \`## Catatan & Sumber Rujukan\` — cantumkan hanya bila benar-benar relevan; JANGAN mengarang judul buku, jurnal, lembaga, atau statistik fiktif.

LARANGAN KHUSUS:
- JANGAN membiarkan ada bab kosong atau judul bab berulang.
- JANGAN menyisipkan kelangkaan palsu ("kuota terbatas") atau janji hasil instan yang tidak berdasar.`;
  }
}
