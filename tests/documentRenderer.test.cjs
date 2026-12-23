const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { registerHooks } = require('node:module');
const { dirname, resolve } = require('node:path');
const { test } = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const zlib = require('node:zlib');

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

const ExcelJS = require('exceljs');
const { parseDocument, sanitizeExportFilename } = require('../src/lib/documentIr.ts');
const { generateProductPdf } = require('../src/lib/documentPdf.ts');
const {
  generateProductDocx,
  generatePromptPackText,
  generateTemplateXlsx,
} = require('../src/lib/documentExports.ts');
const { getProductLayoutProfile, PDF_TYPOGRAPHY } = require('../src/lib/documentLayout.ts');

// Tiny valid 2x2 PNG base64 for image tests
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQz0AEwMgIAAYAAf+0p21+AAAAAElFTkSuQmCC';

function extractPdfAsciiAndDecompressedText(bytes) {
  const raw = Buffer.from(bytes);
  const latin = raw.toString('latin1');
  const chunks = [latin];

  // Inflate compressed FlateDecode content streams to inspect actual PDF operators/text
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(latin)) !== null) {
    const startOffset = match.index + match[0].indexOf(match[1]);
    const endOffset = startOffset + match[1].length;
    const slice = raw.subarray(startOffset, endOffset);
    try {
      const inflated = zlib.inflateSync(slice).toString('utf8');
      chunks.push(inflated);
    } catch {
      // Non-deflated stream (e.g. raw image/font) - ignore safely
    }
  }
  return chunks.join('\n');
}

function makeProduct(partial) {
  return {
    id: partial.id || 'prod-test-1',
    projectId: 'proj-tidur-bayi',
    type: partial.type,
    title: partial.title,
    content: partial.content,
    coverImage: partial.coverImage,
    createdAt: Date.now(),
  };
}

test('Q3 IR parses full Markdown constructs, preserves nesting, strips XSS, and sanitizes filenames', () => {
  const md = `# Panduan Tidur Bayi 0–12 Bulan

Paragraf pengantar dengan **teks tebal**, *miring*, ~~coret~~, dan \`kode inline\`.

## Bagian 1: Daftar & Tugas
- [ ] Pastikan kasur rata & keras
- [x] Jauhkan bantal dan selimut tebal
  1. Sublangkah pertama bersarang
  2. Sublangkah kedua bersarang

## Bagian 2: Tabel & Kutipan
| Usia | Total Tidur | Catatan |
|:---|---:|---|
| 0–3 Bulan | 14–17 jam | Pola bertahap<br>Bangun menyusu |

> Selalu posisikan bayi terlentang saat tidur tanpa alas empuk.

\`\`\`text
Susun jadwal untuk [NAMA_BAYI] usia [USIA_BULAN].
\`\`\`

Nama Orang Tua: ....................................

............................................................

---

![Diagram Kamar Aman](${TINY_PNG_DATA_URL})
![Gambar Berbahaya](javascript:alert(1))
![SVG Berbahaya](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+)

<script>alert("xss")</script>
<img src="x" onerror="alert('xss')" />
`;

  const doc = parseDocument(md, { productType: 'workbook' });
  assert.equal(doc.title, 'Panduan Tidur Bayi 0–12 Bulan');

  const headings = doc.blocks.filter((b) => b.type === 'heading');
  assert.equal(headings.length, 3);

  const list = doc.blocks.find((b) => b.type === 'list');
  assert.ok(list);
  assert.equal(list.items[0].checked, false);
  assert.equal(list.items[1].checked, true);
  const nestedList = list.items[1].children.find((c) => c.type === 'list');
  assert.ok(nestedList && nestedList.ordered === true && nestedList.items.length === 2);

  const table = doc.blocks.find((b) => b.type === 'table');
  assert.ok(table);
  assert.deepEqual(table.align, ['left', 'right', null]);
  assert.equal(table.rows.length, 1);

  const blockquote = doc.blocks.find((b) => b.type === 'blockquote');
  assert.ok(blockquote);

  assert.equal(doc.promptBlocks.length, 1);
  assert.deepEqual(doc.promptBlocks[0].variables, ['[NAMA_BAYI]', '[USIA_BULAN]']);

  const answerSpaces = doc.blocks.filter((b) => b.type === 'answer_space');
  assert.equal(answerSpaces.length, 2);
  assert.equal(answerSpaces[0].label, 'Nama Orang Tua');

  const images = doc.blocks.filter((b) => b.type === 'image');
  assert.equal(images.length, 3);
  assert.equal(images[0].safe, true);
  assert.equal(images[1].safe, false);
  assert.equal(images[2].safe, false);

  const serialized = JSON.stringify(doc);
  assert.ok(!serialized.includes('alert('));
  assert.ok(!serialized.includes('<script'));

  assert.equal(
    sanitizeExportFilename('Checklist Kamar Bayi Aman: 0/6 Bulan?', 'pdf'),
    'Checklist_Kamar_Bayi_Aman_0_6_Bulan.pdf'
  );
});

test('Q4 Checklist Kamar Bayi PDF starts on page 1, prints Unicode & checkboxes, without ALCO branding', async () => {
  const checklistMd = `# Checklist Kamar Bayi Aman

## Tujuan
Memastikan kamar tidur bayi memenuhi kriteria keamanan dasar sebelum digunakan.

## Kategori 1: Permukaan Tidur
- [ ] Kasur bayi datar, padat, dan pas dengan rangka boks (celah <= 2 jari).
- [ ] Tidak ada bantal, guling, selimut tebal, atau boneka di dalam area tidur.
- [x] Seprei terpasang kencang tanpa sudut longgar.

## Tindak Lanjut & Catatan Perbaikan
| No | Butir Perlu Tindak Lanjut | Tindakan Perbaikan | Penanggung Jawab | Target |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
`;

  const res = await generateProductPdf({
    product: makeProduct({
      type: 'checklist',
      title: 'Checklist Kamar Bayi Aman',
      content: checklistMd,
    }),
    brandName: 'Nala Parenting',
    niche: 'Tidur Bayi Aman',
  });

  assert.ok(res.bytes.length > 5000);
  assert.equal(Buffer.from(res.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');
  assert.equal(res.filename, 'Checklist_Kamar_Bayi_Aman.pdf');

  const inspected = extractPdfAsciiAndDecompressedText(res.bytes);
  assert.ok(inspected.includes('DejaVuSans'), 'Should embed DejaVuSans Unicode TTF font');
  assert.ok(!inspected.includes('ALCO Product Forge'), 'Must NOT force ALCO branding by default');
  assert.ok(!inspected.includes('## Tujuan'), 'Must NOT print raw Markdown headings');
  assert.ok(!inspected.includes('- [ ]'), 'Must NOT print raw task-list brackets');
});

test('Q4 Ebook Tidur Bayi PDF builds dedicated cover, accurate TOC page numbers, and Unicode text', async () => {
  const ebookMd = `# Panduan Tidur Bayi Tenang

## Pengantar
Panduan bertahap untuk membantu orang tua memahami pola tidur bayi 0–12 bulan dengan aman.

## Daftar Isi
- Bab 1: Ritme Tidur Bayi
- Bab 2: Menata Lingkungan Aman

## Bab 1: Ritme Tidur Bayi
Bayi baru lahir memiliki siklus tidur **lebih singkat** dibanding orang dewasa — sekitar 45–50 menit per siklus.

> Selalu konsultasikan kondisi khusus bayi kepada dokter anak bila muncul tanda gangguan napas.

## Bab 2: Menata Lingkungan Aman
Gunakan pakaian tidur yang nyaman dengan suhu ruangan **20–22°C** dan pencahayaan redup saat malam.
`;

  const res = await generateProductPdf({
    product: makeProduct({
      type: 'ebook',
      title: 'Panduan Tidur Bayi Tenang',
      content: ebookMd,
      coverImage: TINY_PNG_DATA_URL,
    }),
    brandName: 'Nala Parenting',
    niche: 'Pendampingan Orang Tua Baru',
    watermark: '',
  });

  assert.equal(Buffer.from(res.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');
  // Cover (1) + TOC (2) + Pengantar (3) + Bab 1 (4) + Bab 2 (5) => 5 pages
  assert.ok(res.pageCount >= 4, `Expected >= 4 pages for cover+TOC+chapters, got ${res.pageCount}`);
  assert.equal(res.tocEntriesCount, 3);

  // Verify legacy plain text product compatibility
  const legacyDoc = parseDocument('Paragraf produk lama tanpa heading atau tabel khusus.\n\nBaris kedua dengan istilah **tebal**.');
  assert.equal(legacyDoc.blocks.length, 2);
  const legacyPdf = await generateProductPdf({
    product: makeProduct({
      type: 'lead-magnet',
      title: 'Produk Lama Kompatibel',
      content: 'Paragraf produk lama tanpa heading atau tabel khusus.',
    }),
    brandName: 'Brand Lama',
  });
  assert.equal(Buffer.from(legacyPdf.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');
});

test('Q4 Operational Templates (Jurnal Tidur Bayi) generates valid PDF, multi-sheet XLSX with formulas, and editable DOCX', async () => {
  const templateMd = `# Jurnal Tidur Bayi Harian

## Tujuan & Petunjuk Penggunaan
Catat jam mulai tidur, jam bangun, durasi, dan catatan singkat setiap hari.

## Template 1: Log Tidur Harian
### Template Kosong (Siap Pakai)
| No | Tanggal | Waktu Mulai | Waktu Selesai | Durasi (Jam) | Kondisi Bangun | Catatan Orang Tua |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

### Contoh Terisi (Terpisah)
| No | Tanggal | Waktu Mulai | Waktu Selesai | Durasi (Jam) | Kondisi Bangun | Catatan Orang Tua |
|---|---|---|---|---|---|---|
| 1 | 2026-12-01 | 20:00 | 23:30 | 3.5 | Tenang | Menyusu sebentar lalu tidur kembali |
| 2 | 2026-12-02 | 00:15 | 04:00 | 3.75 | Nyaman | Tidur pulas |

## Daftar Field, Unit & Aturan Perhitungan
| Nama Field | Tipe / Unit | Wajib | Aturan Pengisian |
|---|---|---|---|
| Waktu Mulai | Jam (HH:MM) | Ya | Jam bayi mulai tertidur |
| Durasi (Jam) | Angka Desimal | Otomatis | Selisih waktu selesai dikurangi waktu mulai |
`;

  const product = makeProduct({
    type: 'template-pack',
    title: 'Jurnal Tidur Bayi Harian',
    content: templateMd,
  });

  // 1. PDF check (7 columns triggers landscape page cleanly!)
  const pdfRes = await generateProductPdf({
    product,
    brandName: 'Nala Parenting',
  });
  assert.equal(pdfRes.filename, 'Jurnal_Tidur_Bayi_Harian.pdf');
  assert.equal(Buffer.from(pdfRes.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');

  // 2. XLSX check — reload with ExcelJS and verify sheets, separated examples, formulas & printArea
  const xlsxPayload = await generateTemplateXlsx({
    product,
    brandName: 'Nala Parenting',
  });
  assert.equal(xlsxPayload.filename, 'Jurnal_Tidur_Bayi_Harian.xlsx');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxPayload.bytes);
  const sheetNames = wb.worksheets.map((s) => s.name);
  assert.ok(sheetNames.includes('Petunjuk'), 'Expected Petunjuk sheet');
  assert.ok(sheetNames.includes('Template 1'), 'Expected blank Template 1 sheet');
  assert.ok(sheetNames.includes('Contoh Terisi 1'), 'Expected separate Contoh Terisi 1 sheet');
  assert.ok(sheetNames.includes('Definisi Field'), 'Expected Definisi Field sheet');

  const blankSheet = wb.getWorksheet('Template 1');
  assert.ok(blankSheet.pageSetup.printArea, 'Expected printArea on Template 1');
  assert.equal(blankSheet.pageSetup.orientation, 'landscape');
  const durationCellBlank = blankSheet.getCell('E4');
  assert.ok(durationCellBlank.formula && durationCellBlank.formula.includes('MOD('));

  const exampleSheet = wb.getWorksheet('Contoh Terisi 1');
  const durationCellExample = exampleSheet.getCell('E4');
  assert.ok(durationCellExample.formula && durationCellExample.result === 3.5);

  // 3. DOCX check — verify genuine ZIP + word/document.xml
  const docxPayload = await generateProductDocx({
    product,
    brandName: 'Nala Parenting',
  });
  assert.equal(docxPayload.filename, 'Jurnal_Tidur_Bayi_Harian.docx');
  assert.equal(Buffer.from(docxPayload.bytes.subarray(0, 2)).toString('ascii'), 'PK');
  assert.ok(
    Buffer.from(docxPayload.bytes).toString('latin1').includes('word/document.xml'),
    'Expected valid DOCX archive containing word/document.xml'
  );
});

test('Q4 Prompt Pack generates PDF + untruncated copyable TXT, and stress tests cover long blocks/titles/Unicode', async () => {
  const longWord = 'SuperKalimatPanjangTanpaSpasiYangHarusTerbungkusRapiDiDalamMarginA4AgarTidakKeluarBatasKanan'.repeat(2);
  const longCodeLines = Array.from({ length: 75 }, (_, i) => `Baris instruksi ke-${i + 1}: Gunakan data [KONTEKS_${i + 1}]`).join('\n');

  const promptMd = `# Paket Prompt ${longWord}

## Indeks Prompt
| No | Nama Prompt | Variabel |
|---|---|---|
| 1 | Penyusun Rutinitas | [USIA_BAYI], [JAM_BANGUN] |

## Prompt 1: Penyusun Rutinitas Tidur
### Prompt Siap Salin
\`\`\`text
Bertindaklah sebagai asisten penyusun jadwal untuk [USIA_BAYI].
Jam bangun pagi: [JAM_BANGUN].
${longCodeLines}
\`\`\`
`;

  const product = makeProduct({
    type: 'prompt-pack',
    title: 'Paket Prompt Asisten Orang Tua',
    content: promptMd,
  });

  const txtPayload = generatePromptPackText({
    product,
    brandName: 'Nala Parenting',
  });
  const txtContent = Buffer.from(txtPayload.bytes).toString('utf8');
  assert.equal(txtPayload.filename, 'Paket_Prompt_Asisten_Orang_Tua.txt');
  assert.ok(txtContent.includes('Baris instruksi ke-75: Gunakan data [KONTEKS_75]'));
  assert.ok(txtContent.includes('[USIA_BAYI], [JAM_BANGUN]'));

  const pdfRes = await generateProductPdf({
    product,
    brandName: 'Nala Parenting',
    watermark: 'Lisensi Khusus Pembeli',
  });
  assert.ok(pdfRes.pageCount >= 2, 'Long prompt code block should split cleanly across pages');

  // Verify remaining ProductTypes (workbook, sop, mini-course, lead-magnet) export cleanly
  for (const type of ['workbook', 'sop', 'mini-course', 'lead-magnet']) {
    const sampleRes = await generateProductPdf({
      product: makeProduct({
        type,
        title: `Uji Format ${type.toUpperCase()} — Rp 150.000`,
        content: `# Uji Format ${type}\n\n## Bagian 1\nParagraf **uji** dengan karakter → ✓ ☑ ☐.\n\nPertanyaan refleksi: ..............................\n`,
      }),
      brandName: 'Brand Uji',
    });
    assert.equal(Buffer.from(sampleRes.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');
    assert.ok(sampleRes.pageCount >= 1);
  }
});

// Read the text-showing operators and embedded Unicode maps written by jsPDF.
function extractFixturePdfPages(bytes, onText) {
  const objects = new Map([...Buffer.from(bytes).toString('latin1')
    .matchAll(/^(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/gm)]
    .map(([, id, body]) => [id, body]));
  function stream(id) {
    const body = objects.get(id);
    const payload = body.match(/stream\r?\n([\s\S]*)\r?\nendstream/)[1];
    return body.includes('/FlateDecode')
      ? zlib.inflateSync(Buffer.from(payload, 'latin1')).toString('latin1')
      : payload;
  }

  const maps = new Map();
  for (const object of objects.values()) {
    for (const [, name, id] of object.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const cmap = objects.get(id).match(/\/ToUnicode (\d+) 0 R/);
      if (!cmap) continue;
      const pairs = [...stream(cmap[1]).matchAll(/beginbfchar\s+([\s\S]*?)endbfchar/g)]
        .flatMap(([, block]) => [...block.matchAll(/<([\da-f]{4})><([\da-f]{4})>/gi)]);
      maps.set(name, new Map(pairs.map(([, glyph, unicode]) =>
        [glyph.toLowerCase(), String.fromCharCode(parseInt(unicode, 16))])));
    }
  }

  return [...objects.values()].filter(object => /\/Type \/Page\b/.test(object))
    .map((object, pageIndex) => {
      const contents = stream(object.match(/\/Contents (\d+) 0 R/)[1]);
      return [...contents.matchAll(/\bBT\s+([\s\S]*?)\s+ET\b/g)].flatMap(([, text]) => {
        const [, font, size] = text.match(/\/(F\d+) ([\d.]+) Tf/) ?? [];
        const map = maps.get(font);
        return [...text.matchAll(/<([\da-f]+)> Tj/gi)].map(([, hex]) => {
          assert.ok(map, 'Embedded font must have a Unicode map');
          const decoded = hex.match(/.{4}/g).map(glyph => map.get(glyph.toLowerCase()) ?? '\uFFFD').join('');
          const position = text.match(/(-?[\d.]+) (-?[\d.]+) Td/);
          if (position) onText?.({ text: decoded, x: Number(position[1]), y: Number(position[2]), font, pageIndex, sizePt: Number(size) });
          return decoded;
        });
      }).join(' ').replace(/\s+/g, ' ').trim();
    });
}

test('A4 ebook PDF preserves opening blocks and removes only proven duplicate representations', async () => {
  const content = [
    '# IdentityFixture', '', '## Daftar Isi', '',
    '1. **Bab 1: Alpha**', '2. **Bab 2: Bravo**', '3. **Bab 4: Delta**', '',
    'INTROFIXTURE', '',
    '| TABLEHEADER |', '| --- |', '| TABLEFIXTURE |', '',
    'WORKSHEETFIXTURE: ........................', '',
    '> QUOTEFIXTURE', '',
    '- [ ] CHECKFIXTURE', '',
    '## OpeningFixture', '', 'OPENINGBODY', '',
    '## Bab 1: Alpha', '', '### Bab 1: Alpha', '', 'FIRSTBODY', '',
    '### LegitimateFixture', '', '## Bab 2: Bravo', '', '# BAB 2: Bravo', '',
    '### Bab 3: Bravo', '', '> ### BAB 2: Bravo', '', 'SECONDBODY', '',
    '## Bab 4: Delta', '', '## Bab 4: Delta', '', 'FINALBODY', '',
    '### Bab 4: Delta', '', 'REPEATEDSECTIONBODY',
  ].join('\n');
  const product = Object.freeze(makeProduct({ type: 'ebook', title: 'IdentityFixture', content }));
  const before = Buffer.from(product.content);
  const result = await generateProductPdf({ product, brandName: '' });
  const [cover, toc, ...bodyPages] = extractFixturePdfPages(result.bytes);
  const body = bodyPages.join(' ');
  assert.deepEqual(Buffer.from(product.content), before);
  assert.match(cover, /IdentityFixture/);
  assert.doesNotMatch(body.replace(/Ebook Premium IdentityFixture/g, ''), /IdentityFixture/);
  assert.match(toc, /Daftar Isi/);
  assert.doesNotMatch(body, /Daftar Isi/);
  for (const sentinel of ['INTROFIXTURE', 'TABLEHEADER', 'TABLEFIXTURE', 'WORKSHEETFIXTURE',
    'QUOTEFIXTURE', 'CHECKFIXTURE', 'OpeningFixture', 'OPENINGBODY', 'FIRSTBODY',
    'LegitimateFixture', 'SECONDBODY', 'FINALBODY', 'REPEATEDSECTIONBODY']) {
    assert.match(body, new RegExp(sentinel), sentinel);
  }
  assert.equal((body.match(/Bab 1: Alpha/gi) ?? []).length, 1);
  assert.equal((body.match(/Bab 2: Bravo/gi) ?? []).length, 2, 'Canonical chapter and quoted heading');
  assert.equal((body.match(/Bab 3: Bravo/gi) ?? []).length, 1);
  assert.equal((body.match(/Bab 4: Delta/gi) ?? []).length, 2, 'Canonical chapter and subsequent legitimate heading');
});

test('A4 ebook PDF retains ambiguous contents and inline chapter information', async () => {
  const content = '# AmbiguousFixture\n\n## Daftar Isi\n\n- AmbiguousNavigation\n\n' +
    '## Bab 1: Echo\n\n### Bab 1: [Echo](https://example.com/)\n\nEchoBody\n\n## ClosingFixture';
  const product = makeProduct({ type: 'ebook', title: 'AmbiguousFixture', content });
  const [, , ...pages] = extractFixturePdfPages((await generateProductPdf({ product, brandName: '' })).bytes);
  const body = pages.join(' ');
  assert.match(body, /Daftar Isi/);
  assert.match(body, /AmbiguousNavigation/);
  assert.equal((body.match(/Bab 1: Echo/gi) ?? []).length, 2);
});

test('A4 production-length ebook preserves every content block across six chapters', async () => {
  const titles = [
    'Memahami Ritme dan Sinyal Kelelahan Sebelum Memulai Rutinitas Malam',
    'Mendesain Ruang Tidur dan Menata Lingkungan untuk Rutinitas Keluarga',
    'Membangun Rutinitas Pengantar Tidur yang Nyaman dan Mudah Diikuti',
    'Peta Jalan Tujuh Hari untuk Mengamati dan Menyesuaikan Rutinitas',
    'Strategi Menyusun Catatan Saat Terbangun di Tengah Malam',
    'Menjaga Konsistensi Rutinitas dan Meninjau Perubahan Bersama Keluarga',
  ];
  const chapterHeadings = titles.map((title, index) => `Bab ${index + 1}: ${title}`);
  const bookTitle = 'Fixture Regresi Ebook A4';
  const sentinels = [];
  function marker(name) {
    const sentinel = `UJI${name}AKHIR`;
    sentinels.push(sentinel);
    return sentinel;
  }

  const sections = [
    `# ${bookTitle}`,
    `*Pembuka sebelum navigasi ${marker('PEMBUKA')}*`,
    '---',
    '## Daftar Isi',
    chapterHeadings.map((heading, index) => `${index + 1}. **${heading}**`).join('\n'),
    marker('PENGANTAR'),
    `| Kolom | Catatan |\n| --- | --- |\n| Pembuka | ${marker('TABELAWAL')} |`,
    `${marker('LEMBARAWAL')}: ........................`,
    `> ${marker('KUTIPANAWAL')}`,
    '---',
  ];

  for (const [index, heading] of chapterHeadings.entries()) {
    const chapter = index + 1;
    sections.push(`## ${heading}`);
    if (chapter === 1) sections.push(`## ${heading}`);
    if (chapter === 2) sections.push(`# ${heading.replace('Bab', 'BAB')}`);
    if (chapter === 4) sections.push(`### ${heading.replace('Bab', 'BAB')}`);
    for (let paragraph = 1; paragraph <= 66; paragraph++) {
      sections.push(
        `${marker(`BAB${chapter}PAR${paragraph}`)}. Keluarga mencatat kegiatan yang sudah dijalankan, ` +
        'membandingkan catatan dari beberapa hari, dan menuliskan pertanyaan untuk dibahas bersama. ' +
        'Catatan memuat waktu pengamatan, situasi di rumah, dan perubahan yang terlihat. ' +
        'Setiap catatan dibaca kembali untuk menentukan satu langkah yang bisa dicoba pada kesempatan berikutnya.'
      );
    }
    sections.push(
      `### Latihan Bab ${chapter}`,
      `| Kegiatan | Catatan |\n| --- | --- |\n| Tinjau | ${marker(`TABEL${chapter}`)} |`,
      `${marker(`LEMBAR${chapter}`)}: ........................`,
      `> ${marker(`KUTIPAN${chapter}`)}`,
      '---'
    );
  }

  sections.push('## Penutup & Langkah Penerapan', marker('PENUTUP'));
  const product = Object.freeze(makeProduct({ type: 'ebook', title: bookTitle, content: sections.join('\n\n') }));
  const before = Buffer.from(product.content);
  const result = await generateProductPdf({ product, brandName: 'Fixture APF' });
  const pages = extractFixturePdfPages(result.bytes);
  const [, toc, ...bodyPages] = pages;
  const body = bodyPages.join(' ');
  const words = new Set(body.match(/\bUJI[A-Z0-9]+AKHIR\b/g));
  assert.deepEqual(Buffer.from(product.content), before);
  assert.equal(pages.length, result.pageCount);
  assert.ok(pages.length >= 45, `Expected production-length output, got ${pages.length} pages`);
  assert.ok(Math.abs(result.pdf.internal.pageSize.getWidth() - 210) < 0.01);
  assert.ok(Math.abs(result.pdf.internal.pageSize.getHeight() - 297) < 0.01);
  assert.match(toc, /Daftar Isi/);
  assert.doesNotMatch(body, /Daftar Isi/);
  for (const heading of chapterHeadings) {
    assert.equal(body.toLowerCase().split(heading.toLowerCase()).length - 1, 1, heading);
  }
  assert.deepEqual(sentinels.filter(sentinel => !words.has(sentinel)), []);
  if (process.env.APF_REGRESSION_PDF_PATH) {
    require('node:fs').writeFileSync(process.env.APF_REGRESSION_PDF_PATH, result.bytes);
  }
  console.log(`A4 production fixture: ${pages.length} pages, ${sentinels.length}/${sentinels.length} sentinels, all six chapter headings appear once in body`);
});

test('justification fills A4 ebook body lines with bounded spacing and keeps final and non-ebook lines left aligned', async () => {
  const prose = Array(49).fill('kata').join(' ');
  const content = [
    prose,
    'HARDLEFT HARDRIGHT  \n' + prose,
    'SPARSELEFT SPARSERIGHT ' + 'W'.repeat(48),
    Array(12).fill('kata **TEBAL** *MIRING* [TAUTAN](https://example.com) `KODE`').join(' '),
  ].join('\n\n');
  const title = 'Fixture Perataan';
  for (const type of ['ebook', 'workbook']) {
    const result = await generateProductPdf({ product: makeProduct({ type, title, content }), brandName: '' });
    const runs = [];
    extractFixturePdfPages(result.bytes, run => runs.push(run));
    const words = runs.filter(run => run.text === 'kata').slice(0, 49);
    assert.equal(words.length, 49);
    const firstLine = words.filter(run => run.y === words[0].y);
    const lastLine = words.filter(run => run.y === words.at(-1).y);
    assert.notEqual(firstLine[0].y, lastLine[0].y);
    assert.ok(lastLine.length >= 2);
    const margin = type === 'ebook' ? 20 : 18;
    const pageWidthPt = result.pdf.internal.pageSize.getWidth() * result.pdf.internal.scaleFactor;
    const leftPt = margin * result.pdf.internal.scaleFactor;
    const rightPt = pageWidthPt - leftPt;
    result.pdf.setFont('DejaVuSans', 'normal');
    result.pdf.setFontSize(10.5);
    const wordWidth = result.pdf.getTextWidth('kata') * result.pdf.internal.scaleFactor;
    const spaceWidth = result.pdf.getTextWidth(' ') * result.pdf.internal.scaleFactor;
    const firstGap = firstLine[1].x - firstLine[0].x - wordWidth;
    const lastGap = lastLine[1].x - lastLine[0].x - wordWidth;
    assert.ok(Math.abs(firstLine[0].x - leftPt) < 0.01);
    assert.ok(Math.abs(lastGap - spaceWidth) < 0.01);
    assert.ok(words.every(run => run.x + wordWidth <= rightPt + 0.01));
    if (type === 'ebook') {
      assert.ok(Math.abs(firstLine.at(-1).x + wordWidth - rightPt) < 0.01);
      assert.ok(firstGap > spaceWidth && firstGap <= spaceWidth * 1.5 + 0.01);
    } else {
      assert.ok(Math.abs(firstGap - spaceWidth) < 0.01);
    }
    for (const [left, right] of [['HARDLEFT', 'HARDRIGHT'], ['SPARSELEFT', 'SPARSERIGHT']]) {
      const first = runs.find(run => run.text === left);
      const second = runs.find(run => run.text === right);
      const natural = result.pdf.getTextWidth(left + ' ') * result.pdf.internal.scaleFactor;
      assert.equal(first.y, second.y);
      assert.ok(Math.abs(second.x - first.x - natural) < 0.01);
    }
    const fonts = ['TEBAL', 'MIRING', 'TAUTAN', 'KODE'].map(word => {
      const run = runs.find(candidate => candidate.text === word);
      assert.ok(run, word);
      return run.font;
    });
    assert.equal(new Set(fonts).size, 4);
    assert.equal(fonts[2], words[0].font);
  }
});

test('PDF wrapping preserves inline punctuation across style boundaries', async () => {
  const prefix = 'kata '.repeat(12) + 'i'.repeat(21) + ' ';
  const content = [
    prefix + '**(Mirror Neurons**).',
    prefix + '*Miring*, [Tautan](https://example.com); `Kode`: **Tebal**? *Selesai*!',
    '**' + 'W'.repeat(90) + '**.',
  ].join('\n\n');
  const product = makeProduct({ type: 'ebook', title: 'Fixture Tanda Baca', content });
  const result = await generateProductPdf({ product, brandName: '' });
  const runs = [];
  extractFixturePdfPages(result.bytes, run => runs.push(run));
  for (const [word, punctuation] of [
    ['Neurons', ').'], ['Miring', ','], ['Tautan', ';'],
    ['Kode', ':'], ['Tebal', '?'], ['Selesai', '!'],
  ]) {
    const index = runs.findIndex(run => run.text === word);
    assert.ok(index >= 0, word);
    assert.equal(runs[index + 1].text, punctuation);
    assert.equal(runs[index + 1].y, runs[index].y, `${word}${punctuation}`);
  }
  const mirror = runs.find(run => run.text === '(Mirror');
  const neurons = runs.find(run => run.text === 'Neurons');
  assert.ok(neurons.y < mirror.y, 'Actual whitespace remains a wrap opportunity');
  assert.notEqual(neurons.font, runs.find(run => run.text === ').').font, 'Bold and normal runs keep their fonts');
  const chunks = runs.filter(run => /^W+$/.test(run.text));
  assert.equal(chunks.map(run => run.text).join('').length, 90);
  assert.ok(chunks.length > 1);
  const end = runs.indexOf(chunks.at(-1));
  assert.equal(runs[end + 1].text, '.');
  assert.equal(runs[end + 1].y, runs[end].y);
});

test('A4 ebook uses Lora for measured editorial headings and DejaVu Sans for body', async () => {
  const title = 'CoverFixture';
  const content = [
    '## Bab ChapterFixture *ItalicFixture* ' + Array(32).fill('WideFixture').join(' '),
    'BodyFixture',
    '### SubheadingFixture',
    '- ListFixture',
    '## Penutup',
  ].join('\n\n');
  const ebook = await generateProductPdf({ product: makeProduct({ type: 'ebook', title, content }), brandName: 'FooterFixture' });
  const runs = [];
  extractFixturePdfPages(ebook.bytes, run => runs.push(run));
  const fontId = (family, style) => ebook.pdf.internal.getFont(family, style).id;
  const fontFor = text => {
    const run = runs.findLast(candidate => candidate.text === text);
    assert.ok(run, text);
    return run.font;
  };
  const loraBold = fontId('Lora', 'bold');
  const sans = fontId('DejaVuSans', 'normal');
  assert.deepEqual(ebook.pdf.getFontList().Lora.slice().sort(), ['bold', 'bolditalic', 'italic', 'normal']);
  assert.equal(runs.find(run => run.text === title)?.font, loraBold);
  for (const label of ['Daftar Isi', 'ChapterFixture', 'SubheadingFixture']) {
    assert.equal(fontFor(label), loraBold, label);
  }
  assert.equal(fontFor('ItalicFixture'), fontId('Lora', 'bolditalic'));
  assert.equal(fontFor('BodyFixture'), sans);
  assert.equal(fontFor('ListFixture'), sans);
  assert.equal(runs.filter(run => run.text === 'FooterFixture').at(-1)?.font, sans);

  const headingRuns = runs.filter(run => run.text === 'WideFixture');
  assert.equal(headingRuns.length, 32);
  assert.ok(new Set(headingRuns.map(run => run.y)).size > 1);
  ebook.pdf.setFont('Lora', 'bold');
  ebook.pdf.setFontSize(14);
  const scale = ebook.pdf.internal.scaleFactor;
  const right = (ebook.pdf.internal.pageSize.getWidth() - 20) * scale;
  const wordWidth = ebook.pdf.getTextWidth('WideFixture') * scale;
  assert.ok(headingRuns.every(run => run.font === loraBold && run.x + wordWidth <= right + 0.01));
  const adjacent = headingRuns.findIndex((run, index) => run.y === headingRuns[index + 1]?.y);
  assert.ok(adjacent >= 0);
  const expectedAdvance = wordWidth + ebook.pdf.getTextWidth(' ') * scale;
  assert.ok(Math.abs(headingRuns[adjacent + 1].x - headingRuns[adjacent].x - expectedAdvance) < 0.01);
  const workbook = await generateProductPdf({ product: makeProduct({ type: 'workbook', title, content }), brandName: '' });
  assert.equal(workbook.pdf.getFontList().Lora, undefined);
});

test('A4 ebook avoids excessive justification and keeps long links and continued paragraphs inside the margins', async () => {
  const render = content => generateProductPdf({
    product: makeProduct({ type: 'ebook', title: 'Fixture Margin', content }),
    brandName: '',
  });
  const { pdf } = await render('Fixture');
  pdf.setFont('DejaVuSans', 'normal');
  pdf.setFontSize(10.5);
  const space = pdf.getTextWidth(' ');
  const [word, count] = ['kalimat', 'kata', 'naskah'].flatMap(label =>
    Array.from({ length: 30 }, (_, index) => [label, index + 2])
  ).find(([label, n]) => {
    const gap = (n - 1) * space;
    const remaining = 170 - n * pdf.getTextWidth(label) - gap;
    return remaining > gap * 1.8 && remaining < 40;
  }) ?? [];
  assert.ok(count, 'Fixture requires partial rather than full justification');
  const url = 'https://example.com/' + 'alamat'.repeat(100);
  const content = [
    Array(count).fill(word).join(' ') + ` [${url}](${url})`,
    '**Tebal** *Miring* ' + Array(1050).fill('lanjut').join(' '),
    'Pendek sekali.',
  ].join('\n\n');
  const result = await render(content);
  const runs = [];
  extractFixturePdfPages(result.bytes, run => runs.push(run));
  const scale = pdf.internal.scaleFactor;
  const left = 20 * scale;
  const right = 190 * scale;
  const partial = runs.filter(run => run.text === word);
  assert.equal(partial.length, count);
  assert.equal(new Set(partial.map(run => run.y)).size, 1);
  const cappedAdvance = (pdf.getTextWidth(word) + space) * scale;
  assert.ok(Math.abs(partial[1].x - partial[0].x - cappedAdvance) < 0.01);
  assert.ok(partial.at(-1).x + pdf.getTextWidth(word) * scale < right);

  const firstUrl = runs.findIndex(run => run.text.startsWith('https://'));
  const endUrl = runs.findIndex(run => run.text === 'Tebal');
  assert.ok(firstUrl > 0 && endUrl > firstUrl);
  const linkRuns = runs.slice(firstUrl, endUrl);
  assert.equal(linkRuns.map(run => run.text).join(''), url);
  const continuation = runs.filter(run => run.text === 'lanjut');
  assert.equal(continuation.length, 1050);
  assert.ok(new Set(continuation.map(run => run.pageIndex)).size > 1);
  const lines = [...Map.groupBy(continuation, run => `${run.pageIndex}:${run.y}`).values()].slice(1);
  assert.ok(lines.every(line => Math.abs(line[0].x - left) < 0.01));
  const advance = (pdf.getTextWidth('lanjut') + space) * scale;
  assert.ok(lines.at(-1).every((run, index) => Math.abs(run.x - left - index * advance) < 0.01));
  assert.ok(Math.abs(runs.find(run => run.text === 'Pendek').x - left) < 0.01);
  for (const run of [...partial, ...linkRuns, ...continuation]) {
    assert.ok(run.x >= left - 0.01 && run.x + pdf.getTextWidth(run.text) * scale <= right + 0.01);
  }
});

test('paragraph spacing comes from the typography profile and preserves ebook and workbook baselines', async () => {
  const content = 'Paragraf pertama.\n\nParagraf kedua.';
  for (const [type, spacingMm] of [['ebook', 3], ['workbook', 2.2]]) {
    const profile = getProductLayoutProfile(type);
    assert.equal((profile.typography ?? PDF_TYPOGRAPHY).paragraph.afterMm, spacingMm);
    const result = await generateProductPdf({
      product: makeProduct({ type, title: 'Fixture Spacing', content }),
      brandName: '',
    });
    const runs = [];
    extractFixturePdfPages(result.bytes, run => runs.push(run));
    const first = runs.find(run => run.text === 'Paragraf');
    const second = runs.findLast(run => run.text === 'Paragraf');
    assert.ok(first && second && first !== second);
    assert.equal(first.pageIndex, second.pageIndex);
    const expected = profile.bodyFontSizePt * profile.lineHeightMultiplier + spacingMm * result.pdf.internal.scaleFactor;
    assert.ok(Math.abs(first.y - second.y - expected) < 0.01, type);
  }
});

test('A4 heading depth, lists, quotes, table, worksheet, and code use the profile rhythm', async () => {
  const profile = getProductLayoutProfile('ebook');
  const typography = profile.typography;
  const headings = Array.from({ length: 6 }, (_, index) =>
    '#'.repeat(index + 1) + ` Depth${index + 1}\n\nAfter${index + 1}`
  );
  const content = [
    ...headings,
    '- ListFirst\n- ListSecond',
    '> QuoteFirst\n>\n> QuoteSecond',
    '| TableHead |\n| --- |\n| TableCell |',
    'WorksheetLabel: ........................',
    'AfterWorksheet',
    '~~~text\nMonoFixture\n~~~',
    '**Tebal** *Miring* ***Gabungan*** [Tautan](https://example.org).',
  ].join('\n\n');
  const { bytes, pdf } = await generateProductPdf({
    product: makeProduct({ type: 'ebook', title: 'Fixture Vertikal', content }), brandName: '',
  });
  const runs = [];
  extractFixturePdfPages(bytes, run => runs.push(run));
  const get = text => {
    const run = runs.findLast(candidate => candidate.text === text);
    assert.ok(run, text);
    return run;
  };
  const font = (family, style) => pdf.internal.getFont(family, style).id;
  const scale = pdf.internal.scaleFactor;
  const delta = (first, second, expected) => {
    assert.equal(first.pageIndex, second.pageIndex);
    assert.ok(Math.abs(first.y - second.y - expected) < 0.02, first.text + ' to ' + second.text);
  };
  for (let depth = 1; depth <= 6; depth++) {
    const heading = get(`Depth${depth}`);
    const after = get(`After${depth}`);
    const size = typography.heading.sizePt[depth];
    assert.equal(heading.sizePt, size);
    assert.equal(heading.font, font('Lora', 'bold'));
    const spacing = depth <= 2 ? typography.heading.majorAfterMm : typography.heading.minorAfterMm;
    delta(heading, after, size * typography.heading.lineHeight + spacing * scale);
    if (depth >= 3) {
      const previous = get(`After${depth - 1}`);
      delta(previous, heading, profile.bodyFontSizePt * profile.lineHeightMultiplier +
        (typography.paragraph.afterMm + typography.heading.minorBeforeMm) * scale);
    }
  }
  delta(get('ListFirst'), get('ListSecond'), profile.bodyFontSizePt * profile.lineHeightMultiplier +
    (typography.list.paragraphGapMm + typography.list.itemGapMm) * scale);
  delta(get('QuoteFirst'), get('QuoteSecond'),
    (profile.bodyFontSizePt - typography.quote.sizeReductionPt) * profile.lineHeightMultiplier +
    typography.quote.paragraphGapMm * scale);
  assert.equal(get('TableCell').sizePt, typography.table.sizePt);
  const worksheet = get('WorksheetLabel');
  const finalTableY = pdf.lastAutoTable.finalY;
  const pageHeight = pdf.internal.pageSize.getHeight();
  assert.ok(Math.abs(worksheet.y - (pageHeight - finalTableY - typography.table.afterMm) * scale) < 0.02);
  delta(worksheet, get('AfterWorksheet'), (typography.worksheet.labelLineMm + typography.worksheet.labelAfterMm +
    typography.worksheet.lineGapMm + typography.worksheet.afterMm) * scale);
  assert.equal(get('MonoFixture').font, font('DejaVuSansMono', 'normal'));
  assert.equal(get('Tebal').font, font('DejaVuSans', 'bold'));
  assert.equal(get('Miring').font, font('LiberationSans', 'italic'));
  assert.equal(get('Gabungan').font, font('LiberationSans', 'bolditalic'));
  assert.equal(get('Tautan').font, font('DejaVuSans', 'normal'));
});

test('A4 keeps an editorial heading with its following paragraph above the footer', async () => {
  const content = Array(41).fill('OrphanLead').join('  \n') + '\n\n### OrphanHeading\n\nOrphanBody';
  const result = await generateProductPdf({
    product: makeProduct({ type: 'ebook', title: 'Fixture Orphan', content }), brandName: '',
  });
  const runs = [];
  extractFixturePdfPages(result.bytes, run => runs.push(run));
  const lastLead = runs.findLast(run => run.text === 'OrphanLead');
  const heading = runs.findLast(run => run.text === 'OrphanHeading');
  const body = runs.findLast(run => run.text === 'OrphanBody');
  assert.ok(lastLead && heading && body);
  assert.ok(heading.pageIndex > lastLead.pageIndex);
  assert.equal(heading.pageIndex, body.pageIndex);
  assert.ok(heading.y > body.y && body.y > 20 * result.pdf.internal.scaleFactor);
});

test('A4 ebook PDF export falls back when fetching custom fonts fails', () => {
  const { execFileSync } = require('node:child_process');
  const probe = `
    const assert = require('node:assert/strict');
    const { registerHooks } = require('node:module');
    registerHooks({ resolve(specifier, context, next) {
      const needsExtension = context.parentURL?.endsWith('.ts') &&
        (specifier.startsWith('./') || specifier.startsWith('../')) && !specifier.endsWith('.ts');
      return next(needsExtension ? specifier + '.ts' : specifier, context);
    } });
    const { generateProductPdf } = require('./src/lib/documentPdf.ts');
    global.window = {};
    global.fetch = async () => { throw Error('Offline font fixture'); };
    generateProductPdf({
      product: { type: 'ebook', title: 'Offline fixture', content: '## Heading\\n\\nBody' },
      brandName: '',
    }).then(result => {
      assert.ok(Buffer.from(result.bytes).subarray(0, 5).equals(Buffer.from('%PDF-')));
      assert.equal(result.pdf.getFont().fontName, 'helvetica');
      assert.equal(result.pdf.getFontList().Lora, undefined);
    }).catch(error => { console.error(error); process.exitCode = 1; });
  `;
  execFileSync(process.execPath, ['-e', probe], { timeout: 20_000 });
});

test('preview and download share PDF bytes for the same saved snapshot and refresh on edits', async () => {
  const { createProductPdfArtifactLoader } = require('../src/lib/documentPdf.ts');
  const seen = [];
  const load = createProductPdfArtifactLoader(async options => {
    await Promise.resolve();
    seen.push(options);
    return { bytes: Uint8Array.from([seen.length]), filename: 'ebook.pdf', pageCount: 1 };
  });
  const options = {
    product: makeProduct({ type: 'ebook', title: 'Snapshot', content: 'Original' }),
    brandName: 'Fixture', watermark: 'Preview',
  };
  const preview = load(options);
  const download = load({ ...options, product: { ...options.product } });
  assert.equal(preview, download);
  options.product.content = 'Updated';
  const updated = load(options);
  assert.notEqual(updated, preview);
  assert.equal((await preview).bytes, (await download).bytes);
  assert.equal((await updated).bytes[0], 2);
  assert.equal(seen[0].product.content, 'Original');
  assert.equal(seen[1].product.content, 'Updated');
  assert.notEqual(load({ ...options, watermark: 'Different' }), updated);
  const a4 = load({ ...options, format: 'a4' });
  const mobile = load({ ...options, format: 'mobile' });
  assert.notEqual(mobile, a4);
  assert.equal(load({ ...options, format: 'mobile' }), mobile);
});

test('A4 and HP render the same saved ebook with full TOC and mobile table reflow', async () => {
  const chapterTitles = Array.from({length: 27}, (_,i) => 'Bab ' + (i+1) + ': Panduan praktik keluarga dengan penjelasan lengkap dan penanda BabPenanda' + (i+1));
  const content = ['# Uji Editorial', ...chapterTitles.flatMap((title,i) => ['## '+title, '', 'IsiUnik'+(i+1)+' untuk keluarga dan latihan harian.', '']), '| Nama | Waktu | Catatan | Hasil |', '| --- | --- | --- | --- |', '| DataSatu | DataDua | DataTiga | DataEmpat |', '', 'PenutupUnik'].join('\n');
  const product = makeProduct({type:'ebook', title:'Uji Editorial', content});
  for(const format of ['a4','mobile']){
    const result = await generateProductPdf({product, brandName:'Bunda Pintar', format});
    const pages = extractFixturePdfPages(result.bytes);
    const tocPages = pages.filter(page => page.includes('Daftar Isi'));
    assert.ok(tocPages.length > 1, format+' TOC must paginate');
    const toc = tocPages.join(' ');
    const body = pages.filter(page => !page.includes('Daftar Isi')).join(' ');
    for(let i=1;i<=27;i++){
      assert.ok(toc.includes('BabPenanda'+i), format+' missing TOC '+i);
      assert.ok(body.includes('IsiUnik'+i), format+' missing content '+i);
    }
    for(const word of ['DataSatu','DataDua','DataTiga','DataEmpat','PenutupUnik']) assert.ok(body.includes(word), format+' missing '+word);
    assert.equal(result.tocEntriesCount, 27);
    assert.equal(product.content, content);
    assert.equal(result.filename.endsWith('_HP.pdf'), format==='mobile');
    for(let p=1;p<=result.pageCount;p++){
      result.pdf.setPage(p);
      assert.ok(Math.abs(result.pdf.internal.pageSize.getWidth()-(format==='mobile'?108:210))<0.1);
      assert.ok(Math.abs(result.pdf.internal.pageSize.getHeight()-(format==='mobile'?192:297))<0.1);
    }
  }
});

test('premium ebook keeps chapter content, adds navigation, explicit flow and saved illustrations across A4/HP', async () => {
  const content = ['# Panduan Keluarga','## Bab 1: Persiapan','### SubBabUnik','ParagrafUtuh untuk praktik keluarga.','> CatatanPenting yang tetap utuh.', '| Kegiatan | Catatan | Hasil |', '| --- | --- | --- |', '| Latihan | Contoh | Selesai |','Nama: ....................','```diagram','Observasi -> Respons -> Evaluasi','```','## Bab 2: Evaluasi','### SubBabKedua','PenutupUtuh'].join('\n\n').replace(/```diagram\n\n/g,'```diagram\n').replace(/Evaluasi\n\n```/g,'Evaluasi\n```').replace(/(\|)\n\n(?=\|)/g,'$1\n');
  const { encode } = require('fast-png');
  const validImage = 'data:image/png;base64,' + Buffer.from(encode({width:80,height:50,channels:3,depth:8,data:new Uint8Array(80*50*3).fill(170)})).toString('base64');
  const product = {...makeProduct({type:'ebook',title:'Panduan Keluarga',content}), illustrations:[validImage,validImage]};
  for (const format of ['a4','mobile']) {
    const result = await generateProductPdf({product, brandName:'Bunda Pintar', niche:'Panduan keluarga', format});
    const pages=extractFixturePdfPages(result.bytes);
    const toc=pages.filter(page=>page.includes('Daftar Isi')).join(' ');
    const body=pages.filter(page=>!page.includes('Daftar Isi')).join(' ');
    assert.equal(product.content, content);
    assert.ok(toc.includes('Bab 1: Persiapan'));
    assert.equal(toc.includes('SubBabUnik'), format==='a4');
    for(const word of ['ParagrafUtuh','SubBabUnik','CatatanPenting','Latihan','Contoh','Selesai','Observasi','Respons','Evaluasi','PenutupUtuh','Ilustrasi Pendukung','Ilustrasi 1']) assert.ok(body.includes(word),format+' '+word);
    assert.ok(!body.includes('Ilustrasi 2'));
    const raw=Buffer.from(result.bytes).toString('latin1');
    assert.match(raw,/\/Outlines/);
    assert.ok(/\/Subtype\s*\/Image/.test(raw), 'PDF must actually embed the illustration');
    if(process.env.APF_EDITORIAL_FIXTURE_DIR) require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR, 'premium-'+format+'.pdf'),result.bytes);
  }
});

test('preview cache invalidates on illustration additions and removals', async () => {
  const {createProductPdfArtifactLoader}=require('../src/lib/documentPdf.ts');
  let count=0;
  const load=createProductPdfArtifactLoader(async()=>({bytes:Uint8Array.of(++count),filename:'x.pdf',pageCount:1}));
  const product={...makeProduct({type:'ebook',title:'Fixture',content:'Test'}),illustrations:[]};
  const opts={product,brandName:'Fixture'};
  const first=load(opts);
  product.illustrations.push(TINY_PNG_DATA_URL);
  const second=load(opts);
  assert.notEqual(first,second);
  assert.equal(load(opts),second);
  product.illustrations.length=0;
  assert.notEqual(load(opts),second);
  await first;await second;
});

test('production-style prose uses full eligible justification in A4 and HP, without stretching final lines', async () => {
  const paragraph = 'Suasana pusat perbelanjaan sedang ramai pada Sabtu sore. Anda berjalan melewati lorong supermarket membawa troli yang terisi separuh, sementara anak Anda yang berusia tiga tahun berjalan di samping Anda. Tiba-tiba, ia menunjuk sebuah mainan atau camilan berwarna mencolok di rak. Anda merespon dengan lembut, "Tidak untuk hari ini ya, Sayang."';
  for (const format of ['a4','mobile']) {
    const product = makeProduct({type:'ebook',title:'Panduan Tenang Menghadapi Tantrum: 7 Teknik Komunikasi untuk Anak yang Sering Membangkang',content:paragraph});
    const result = await generateProductPdf({product,brandName:'bundapintar.id',format});
    const runs=[]; extractFixturePdfPages(result.bytes,run=>runs.push(run));
    const start=runs.findIndex(run=>run.text==='Suasana');
    const end=runs.findIndex((run,index)=>index>=start && run.text==='Sayang."');
    assert.ok(start>=0 && end>=start);
    const scale=result.pdf.internal.scaleFactor, margin=format==='a4'?20:10;
    const width=(format==='a4'?210:108)-margin;
    result.pdf.setFont('DejaVuSans','normal');result.pdf.setFontSize(format==='a4'?10.5:12);
    const lines=[...Map.groupBy(runs.slice(start,end+1),run=>run.y).values()].map(line=>line.filter(run=>run.text.trim()));
    const right=line=>line.at(-1).x+result.pdf.getTextWidth(line.at(-1).text)*scale;
    const aligned=lines.slice(0,-1).filter(line=>Math.abs(right(line)-width*scale)<0.05);
    console.log(format+' full justified lines: '+aligned.length+'/'+(lines.length-1));
    assert.ok(aligned.length>=(format==='a4'?lines.length-1:Math.ceil((lines.length-1)*0.5)),format+' must justify ordinary A4 lines and most HP lines');
    assert.ok(lines.every(line=>right(line)<=width*scale+0.05));
    assert.ok(right(lines.at(-1))<width*scale-0.05);
    if(process.env.APF_EDITORIAL_FIXTURE_DIR) require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'prose-'+format+'.pdf'),result.bytes);
  }
});

test('complete ASCII grid tables reflow through real tables without losing cells; unknown code remains unchanged', async () => {
  const table = ['+----------+-----------+-----------+','| Kriteria | Emosional | Strategis |','+----------+-----------+-----------+','| Kendali  | OtakBawah | OtakAtas  |','|          | Involunter| Volunter  |','| Tujuan   | Pelepasan | Respons   |','+----------+-----------+-----------+'].join('\n');
  const content='# Panduan\n\n## Bab 1\n\n'+String.fromCharCode(96).repeat(3)+'text\n'+table+'\n'+String.fromCharCode(96).repeat(3)+'\n\n'+String.fromCharCode(96).repeat(3)+'\n[DiagramUnik] -> [ResponsUnik]\n'+String.fromCharCode(96).repeat(3);
  for(const format of ['a4','mobile']){
    const product=makeProduct({type:'ebook',title:'Panduan',content});
    const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
    const body=extractFixturePdfPages(result.bytes).join(' ');
    for(const word of ['Kriteria','Emosional','Strategis','Kendali','OtakBawah','OtakAtas','Involunter','Volunter','Tujuan','Pelepasan','Respons','DiagramUnik','ResponsUnik']) assert.ok(body.includes(word),format+' '+word);
    assert.ok(!body.includes('+----------+'));
    assert.equal(product.content,content);
    if(process.env.APF_EDITORIAL_FIXTURE_DIR) require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'ascii-'+format+'.pdf'),result.bytes);
  }
});

test('mobile ebook comparison keeps each normal record on the same PDF page without orphan numbers', async () => {
  const rows=Array.from({length:12},(_,i)=>'| Kriteria'+i+' | Emosi'+i+' penjelasan satu | Strategi'+i+' penjelasan dua |');
  const content='## Bab 1\n\n'+Array.from({length:25},()=> 'Paragraf pengantar sebelum tabel.').join(' ')+'\n\n| Kriteria | Emosional | Strategis |\n| --- | --- | --- |\n'+rows.join('\n');
  const product=makeProduct({type:'ebook',title:'Uji Perbandingan',content});
  const result=await generateProductPdf({product,brandName:'bundapintar.id',format:'mobile'});
  const pages=extractFixturePdfPages(result.bytes);
  for(let i=0;i<12;i++){
    const page=pages.find(page=>new RegExp('Kriteria'+i+'(?![0-9])').test(page));
    assert.ok(page && new RegExp('Emosi'+i+'(?![0-9])').test(page) && new RegExp('Strategi'+i+'(?![0-9])').test(page),'record '+i+' split');
  }
  assert.ok(!pages.join(' ').includes('#1'));
  assert.equal(product.content,content);
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'record-mobile.pdf'),result.bytes);
});

test('sectioned ASCII diagram renders the original labels and bullets as editorial panels, unknown diagrams stay intact', async () => {
  const fence=String.fromCharCode(96).repeat(3);
  const diagram=['====================','STRUKTUR PROSES','====================','[ BAGIAN ATAS ] <--- CatatanAtas','* LogikaUnik','* PerencanaanUnik','--------------------','--- HubunganEksplisit ---','--------------------','[ BAGIAN BAWAH ] <--- CatatanBawah','* ResponsUnik','* PemulihanUnik','===================='].join('\n');
  const unknown='[ GrafikA ] [ GrafikB ]\n  ======>  \n [ GrafikC ]';
  const content='## Bab 1\n\n'+fence+'text\n'+diagram+'\n'+fence+'\n\n'+fence+'text\n'+unknown+'\n'+fence;
  for(const format of ['a4','mobile']){
    const product=makeProduct({type:'ebook',title:'Uji Diagram',content});
    const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
    const body=extractFixturePdfPages(result.bytes).join(' ');
    for(const word of ['STRUKTUR PROSES','BAGIAN ATAS','CatatanAtas','LogikaUnik','PerencanaanUnik','HubunganEksplisit','BAGIAN BAWAH','CatatanBawah','ResponsUnik','PemulihanUnik','GrafikA','GrafikB','GrafikC']) assert.ok(body.includes(word),format+' '+word);
    assert.ok(!body.includes('===================='));
    assert.equal(product.content,content);
    if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'section-'+format+'.pdf'),result.bytes);
  }
});

test('legacy cascading and directed two-column ASCII diagrams reflow into ordered vectors without changing the source', async () => {
  const fence=String.fromCharCode(96).repeat(3);
  const cascade=['[ AwalUnik ]','    ---> TahapSatu','        ---> TahapDua','            ---> TahapTiga','                ---> TahapEmpat'].join('\n');
  const pair=['[ SumberUnik ]                [ TujuanUnik ]',
      '   (BESAR)       =======>         (TERBATAS)',
      '   DetailKiriSatu                 DetailKananSatu',
      '   DetailKiriDua                  DetailKananDua',
      '                                     ||',
      '                                     \\/',
      '                             [ PenghubungUnik ]',
      '                                     ||',
      '                                     \\/',
      '                             [ HasilUnik ]'].join('\n');
  const ambiguous='[ CabangA ]       [ CabangB ]\n       ?????\n[ CabangC ]';
  const content='## Bab Visual\n\n'+[cascade,pair,ambiguous].map(value=>fence+'text\n'+value+'\n'+fence).join('\n\n');
  for(const format of ['a4','mobile']){
    const product=makeProduct({type:'ebook',title:'Diagram Alur',content});
    const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
    const body=extractFixturePdfPages(result.bytes).join(' ');
    for(const word of ['AwalUnik','TahapSatu','TahapDua','TahapTiga','TahapEmpat','SumberUnik','TujuanUnik','BESAR','TERBATAS','DetailKiriSatu','DetailKananSatu','DetailKiriDua','DetailKananDua','PenghubungUnik','HasilUnik','CabangA','CabangB','CabangC']) assert.ok(body.includes(word),format+' '+word);
    assert.ok(!body.includes('--->'));
    assert.ok(!body.includes('=======>'));
    assert.ok(body.includes('?????'),'unknown content must survive');
    assert.ok(body.indexOf('DetailKiriSatu')<body.indexOf('TujuanUnik'));
    assert.ok(body.indexOf('DetailKananDua')<body.indexOf('PenghubungUnik'));
    assert.equal(product.content,content);
    if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'legacy-flow-'+format+'.pdf'),result.bytes);
  }
});

test('contextual illustration is saved once and placed in the matching chapter in A4 and HP; stale assets are not rendered',async()=>{
  const {getIllustrationTargets,buildIllustrationPrompt,withEditorialIllustration,applyEditorialIllustrationUpdate}=require('../src/lib/editorialIllustration.ts');
  const paragraph='Ini adalah uraian panjang yang berisi konteks materi untuk membuat ilustrasi yang relevan dengan bab yang sedang dibaca.';
  const content='## Bab A\n\nAwalUnik '+paragraph+'\n\n## Bab B\n\nAkhirUnik '+paragraph;
  const product=makeProduct({type:'ebook',title:'Ilustrasi Kontekstual',content});
  const targets=getIllustrationTargets(product);assert.equal(targets.length,2);
  assert.ok(buildIllustrationPrompt(product,{brand_name:'bundapintar.id',target_audience:'keluarga'},targets[0]).includes('sage green'));
  const {encode}=require('fast-png');
  const dataUrl='data:image/png;base64,'+Buffer.from(encode({width:80,height:50,channels:3,depth:8,data:new Uint8Array(80*50*3).fill(170)})).toString('base64');
  const asset={anchorId:targets[0].anchorId,contextKey:targets[0].contextKey,caption:'IlustrasiBabUnik',dataUrl};
  const updated=withEditorialIllustration(product,asset);
  assert.equal(updated.content,content);
  assert.equal(withEditorialIllustration(updated,asset).editorialIllustrations.length,1);
  assert.equal(applyEditorialIllustrationUpdate({...product,marketingKit:'baru'},product,updated).marketingKit,'baru');
  assert.throws(()=>applyEditorialIllustrationUpdate({...product,content:content+' berubah'},product,updated),/berubah/);
  for(const format of ['a4','mobile']){
    const result=await generateProductPdf({product:updated,brandName:'bundapintar.id',format});
    const body=extractFixturePdfPages(result.bytes).filter(page=>!page.includes('Daftar Isi')).join(' ');
    assert.ok(body.indexOf('AwalUnik')<body.indexOf('IlustrasiBabUnik'));
    assert.ok(body.indexOf('IlustrasiBabUnik')<body.indexOf('AkhirUnik'));
    assert.equal(body.split('IlustrasiBabUnik').length-1,1);
    assert.ok(!body.includes('Ilustrasi Pendukung'));
    const stale={...updated,content:content.replace('AwalUnik','AwalBerubah')};
    const staleResult=await generateProductPdf({product:stale,brandName:'bundapintar.id',format});
    assert.ok(!extractFixturePdfPages(staleResult.bytes).join(' ').includes('IlustrasiBabUnik'));
  }
  const {createProductPdfArtifactLoader}=require('../src/lib/documentPdf.ts');
  let n=0;const loader=createProductPdfArtifactLoader(async()=>({bytes:Uint8Array.of(++n),filename:'x.pdf',pageCount:1}));
  const opts={product:updated,brandName:'Bunda Pintar'};
  const a=loader(opts); const b=loader(opts);assert.equal(a,b);
  updated.editorialIllustrations[0].caption='Caption Baru';
  assert.notEqual(loader(opts),a);
});

test('one validated editorial kit controls palette, visual prompt and cache', async () => {
  const {EDITORIAL_PRESETS,resolveEditorialKit,validEditorialKit,editorialVisualPrompt}=require('../src/lib/editorialBrandKit.ts');
  const {createProductPdfArtifactLoader}=require('../src/lib/documentPdf.ts');
  assert.equal(resolveEditorialKit('bundapintar.id').accent,'#315b4b');
  assert.equal(resolveEditorialKit('other').accent,'#744c2e');
  const custom={...EDITORIAL_PRESETS.navy,direction:'Warm family'};
  assert.ok(validEditorialKit(custom));
  assert.ok(!validEditorialKit({...custom,accent:'#ffffff'}));
  assert.equal(resolveEditorialKit('other',{...custom,accent:'#ffffff'}).accent,'#744c2e');
  assert.match(editorialVisualPrompt('other',custom),/#253e64/);
  assert.match(editorialVisualPrompt('other',custom),/Warm family/);
  let count=0;
  const load=createProductPdfArtifactLoader(async()=>({bytes:Uint8Array.of(++count),filename:'x.pdf',pageCount:1}));
  const product={id:'kit',title:'Kit',type:'ebook',content:'Original content',illustrations:[]};
  const options={product,brandName:'other',brandKit:custom};
  const first=load(options);
  assert.equal(first,load({...options,brandKit:{...custom}}));
  assert.notEqual(first,load({...options,brandKit:EDITORIAL_PRESETS.sage}));
  assert.equal(product.content,'Original content');
  await first;
});

test('custom editorial accent appears in actual A4 and mobile PDF cover', async () => {
  const product={id:'kit-render',projectId:'p',title:'Judul Kit',type:'ebook',content:'# Judul Kit\n\n## Bab 1\n\nMateri asli tidak berubah.',createdAt:1,coverImage:null,audioUrl:null,videoUrl:null,marketingKit:null,illustrations:[]};
  const original=product.content;
  const brandKit={accent:'#253e64',accentSoft:'#e8eef5',paper:'#f8f9fc',style:'editorial'};
  for(const format of ['a4','mobile']){
    const result=await generateProductPdf({product,brandName:'Demo',brandKit,format});
    const page=result.pdf.internal.pages[1].join('\n');
    const fills=[...page.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)];
    assert.ok(fills.some(m=>Math.abs(Number(m[1])-37/255)<.015&&Math.abs(Number(m[2])-62/255)<.015&&Math.abs(Number(m[3])-100/255)<.015),'custom cover accent absent in '+format);
    assert.equal(product.content,original);
  }
});

test('Editorial QC inspects actual A4 and HP, rejects failures and invalidates review', async () => {
  const {runEditorialQC,approveEditorialReport,isEditorialReportCurrent,inspectPdfResult}=require('../src/lib/editorialQuality.ts');
  const product={id:'qc',projectId:'p',title:'Judul',type:'ebook',content:'# Judul\n\n## Bab 1\n\n'+'Materi lengkap untuk pembaca. '.repeat(20)+'\n\n## Bab 2\n\n'+'Pembahasan berikutnya. '.repeat(20),createdAt:1,coverImage:null,audioUrl:null,videoUrl:null,marketingKit:null,illustrations:[]};
  const brand={brand_name:'bundapintar.id',niche:'Parenting'};
  const {report,artifacts}=await runEditorialQC(product,brand);
  assert.equal(report.status,'REVIEW',JSON.stringify(report));
  assert.equal(report.formats.length,2);
  assert.ok(artifacts.a4.bytes.length>0 && artifacts.mobile.bytes.length>0);
  assert.throws(()=>approveEditorialReport(report,undefined),/konfirmasi/i);
  const approved=approveEditorialReport(report,report.key);
  assert.equal(await isEditorialReportCurrent(approved,product,brand),true);
  assert.equal(await isEditorialReportCurrent(approved,{...product,content:product.content+'changed'},brand),false);
  assert.equal(await isEditorialReportCurrent(approved,product,{...brand,niche:'Changed'}),false);
  const actual=await generateProductPdf({product,brandName:brand.brand_name,format:'a4'});
  const corrupt=inspectPdfResult('a4',{...actual,bytes:Uint8Array.of(1,2,3)});
  assert.equal(corrupt.status,'FAIL');
  assert.ok(corrupt.findings.some(f=>f.code==='PDF_CONTAINER'));
  const wrong=inspectPdfResult('mobile',actual);
  assert.equal(wrong.status,'FAIL');
  const blank=inspectPdfResult('a4',{...actual,editorialDiagnostics:{...actual.editorialDiagnostics,pages:actual.editorialDiagnostics.pages.map((p,i)=>i===1?{...p,hasBody:false}:p)}});
  assert.ok(blank.findings.some(f=>f.code==='EMPTY_PAGE'));
  assert.throws(()=>approveEditorialReport({...report,formats:[corrupt,report.formats[1]]},report.key),/gagal QC/i);
});

test('Editorial QC production confirmation requires current reviewed ebook; non-ebook path remains unchanged', async () => {
  const {confirmResult}=require('../src/lib/productionWorkspace.ts');
  const {editorialQCKey,isEditorialReportCurrent}=require('../src/lib/editorialQuality.ts');
  const brand={brand_name:'bundapintar.id',niche:'Parenting'};
  const project={id:'project-qc',brandIntelligence:brand};
  const product={id:'production-qc',projectId:project.id,title:'Ebook',type:'ebook',content:'# Ebook\n\n## Bab 1\n\n'+'Materi lengkap untuk pembaca. '.repeat(30)+'\n\n## Bab 2\n\n'+'Pembahasan berikutnya. '.repeat(30),createdAt:1,coverImage:null,audioUrl:null,videoUrl:null,marketingKit:null,illustrations:[]};
  const item={fulfillment:'produce_apf',productType:'ebook',reservedProductId:product.id,status:'needs_review'};
  const {contentQCKey}=require("../src/lib/contentQuality.ts");
  const contentApproval={key:await contentQCKey(product,brand),accuracy:true,alignment:true,usefulness:true,evidenceNote:""};
  await assert.rejects(confirmResult(project,item,[product]),/Content QC/);
  await assert.rejects(confirmResult(project,item,[product],undefined,undefined,contentApproval),/Editorial QC/);
  const key=await editorialQCKey(product,brand);
  const approved=await confirmResult(project,item,[product],undefined,key,contentApproval);
  assert.equal(approved.status,'ready');
  assert.equal(await isEditorialReportCurrent(approved.editorialQC,product,brand),true);
  await assert.rejects(confirmResult(project,approved,[{...product,content:product.content+' revised'}],undefined,key,contentApproval),/Content QC/);
  const external=await confirmResult(project,{fulfillment:'external',status:'needs_review',externalNote:'Bukti tersedia'},[]);
  assert.equal(external.status,'ready');
  assert.equal(external.editorialQC,undefined);
});

test('Content QC detects empty chapters, duplication and evidence candidates; no automatic accuracy pass', async()=>{
 const {runContentQC,approveContentReport,isContentReportCurrent}=require('../src/lib/contentQuality.ts');
 const p={id:'cqc',title:'Ebook',type:'ebook',content:'# Ebook\n\n## Bab 1\n\n'+('Materi latihan yang berguna untuk keluarga dan pembaca. '.repeat(6))+'\n\n## Bab 2\n\n'+('Materi latihan yang berguna untuk keluarga dan pembaca. '.repeat(6))+'\n\nPenelitian menunjukkan 50 persen hasil.\n\n## Bab 3\n\n[TODO]',illustrations:[]};
 const brand={brand_name:'Bunda Pintar',offer:'Panduan latihan'};
 const report=await runContentQC(p,brand,{title:'Item',description:'Latihan'});
 assert.equal(report.status,'FAIL');
 assert.ok(report.findings.some(f=>f.code==='PLACEHOLDER'));
 assert.ok(report.findings.some(f=>f.code==='REPEATED_PARAGRAPH'));
 assert.ok(report.findings.some(f=>f.code==='EVIDENCE_CHECK'));
 const empty=await runContentQC({...p,content:p.content.replace('[TODO]','')},brand);
 assert.ok(empty.findings.some(f=>f.code==='EMPTY_CHAPTER'));
 const fixed={...p,content:p.content.replace('## Bab 3\n\n[TODO]','')};
 const r=await runContentQC(fixed,brand);
 assert.equal(r.status,'REVIEW');
 const approval={key:r.key,accuracy:true,alignment:true,usefulness:true,evidenceNote:''};
 assert.throws(()=>approveContentReport(r,approval),/sumber/);
 const approved=approveContentReport(r,{...approval,evidenceNote:'Reviewer mencatat rujukan dan hasil pemeriksaan.'});
 assert.equal(await isContentReportCurrent(approved,fixed,brand),true);
 assert.equal(await isContentReportCurrent(approved,fixed,{...brand,offer:'Changed'}),false);
 assert.equal(await isContentReportCurrent(approved,fixed,brand,{title:'Other'}),false);
 assert.equal(p.content.includes('[TODO]'),true);
});

test('center-connected two-column flow and horizontal three-column flow render without ASCII artifacts; mobile TOC uses explicit chapters',async()=>{
 const fence=String.fromCharCode(96).repeat(3);
 const pair=['[ SumberUnik ]                 [ TujuanUnik ]','   (BESAR)      =======>        (TERBATAS)','   DetailKiriSatu               DetailKananSatu','   DetailKiriDua                DetailKananDua','                     ||','                     \\/','             [ PenghubungUnik ]','                     ||','                     \\/','              [ HasilUnik ]'].join('\n');
 const triple=['[ StimulusUnik ]         [ EskalasiUnik ]         [ ManifestasiUnik ]','LampuTerang               AmigdalaPenuh            LedakanEmosi','SuaraBising    ===>       ProsesTengah    ===>     ResponsAkhir','LelahLapar                DetailTengah             DetailAkhir'].join('\n');
 const content=['# Buku','## Bab 1: Awal','## SubbagianUnik','Materi pembuka.','## ContohUnik',fence+'text\n'+pair+'\n'+fence,fence+'text\n'+triple+'\n'+fence,'## Bab 2: Akhir','## LatihanUnik','Materi akhir.'].join('\n\n');
 for(const format of ['a4','mobile']){
  const product=makeProduct({type:'ebook',title:'Buku',content});
  const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
  const pages=extractFixturePdfPages(result.bytes),body=pages.join(' '),toc=pages.filter(p=>p.includes('Daftar Isi')).join(' ');
  for(const word of ['SumberUnik','TujuanUnik','DetailKiriSatu','DetailKananDua','PenghubungUnik','HasilUnik','StimulusUnik','EskalasiUnik','ManifestasiUnik','LampuTerang','DetailTengah','ResponsAkhir'])assert.ok(body.includes(word),format+' missing '+word);
  assert.ok(!body.includes('=======>'));assert.ok(!body.includes('===>'));
  assert.ok(toc.includes('Bab 1: Awal'));assert.ok(toc.includes('Bab 2: Akhir'));
  assert.equal(toc.includes('SubbagianUnik'),format==='a4');
  assert.equal(toc.includes('LatihanUnik'),format==='a4');
  assert.ok(body.includes('LatihanUnik'));assert.equal(product.content,content);
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'hardening-'+format+'.pdf'),result.bytes);
 }
});

test('premium microtracking stays bounded, preserves justify and never changes final or sparse lines',async()=>{
 const paragraph='Suasana pusat perbelanjaan sedang ramai pada Sabtu sore. Anda berjalan melewati lorong supermarket membawa troli yang terisi separuh, sementara anak Anda yang berusia tiga tahun berjalan di samping Anda. Tiba-tiba, ia menunjuk sebuah mainan atau camilan berwarna mencolok di rak. Anda merespon dengan lembut, "Tidak untuk hari ini ya, Sayang."';
 const content=paragraph+'\n\nHARDLEFT HARDRIGHT  \n'+paragraph+'\n\nAkhir paragraf pendek.';
 for(const format of ['a4','mobile']){
  const result=await generateProductPdf({product:makeProduct({type:'ebook',title:'Fixture Tipografi',content}),brandName:'bundapintar.id',format});
  const raw=result.pdf.internal.pages.flat().join('\n');
  const tracking=[...raw.matchAll(/([\d.]+) Tc/g)].map(m=>Number(m[1])).filter(x=>x>0);
  assert.ok(tracking.length>0,format+' needs nonzero microtracking');
  assert.ok(tracking.every(x=>x<=(format==='a4'?10.5:12)*.015+.001),'tracking exceeds 1.5% of em');
  assert.match(extractFixturePdfPages(result.bytes).join(' '),/Akhir paragraf pendek\./);
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'typography-v3-'+format+'.pdf'),result.bytes);
 }
});
test('explicit chapter headings keep subsection on same A4 page; long paragraphs avoid isolated continuation lines',async()=>{
 for(const format of ['a4','mobile']){
   const words=Array(489).fill('ParagrafSentinel').join(' ');
   const content=['# Buku','## Bab 1: Awal','## SubbagianUnik','Materi pembuka yang cukup.','## PembahasanUnik',words,'## Bab 2: Akhir','Materi penutup.'].join('\n\n');
   const product=makeProduct({type:'ebook',title:'Buku',content});
   const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
   const runs=[];extractFixturePdfPages(result.bytes,r=>runs.push(r));
   const chapter=runs.filter(r=>r.text==='Bab 1: Awal'||r.text==='Bab').at(-1);
   const subsection=runs.filter(r=>r.text==='SubbagianUnik').at(-1);
   const pembahasan=runs.filter(r=>r.text==='PembahasanUnik').at(-1);
   assert.ok(subsection&&pembahasan);
   assert.equal(subsection.pageIndex,pembahasan.pageIndex,format+' subsection forced to new page');
   const sentinel=runs.filter(r=>r.text==='ParagrafSentinel');
   assert.equal(sentinel.length,489);
   const groups=Map.groupBy(sentinel,r=>r.pageIndex);
   assert.ok(groups.size>1);
   for(const g of groups.values())assert.ok(new Set(g.map(r=>r.y)).size>=2,format+' isolated continuation line');
   assert.equal(product.content,content);
 }
});

test('premium cover art is below complete typeset title, proportional, and reusable in A4 and HP',async()=>{
  const {encode}=require('fast-png');
  const {buildCoverArtPrompt,applyEditorialIllustrationUpdate}=require('../src/lib/editorialIllustration.ts');
  const pixels=new Uint8Array(120*90*3);
  for(let y=0;y<90;y++)for(let x=0;x<120;x++){
    const i=(y*120+x)*3; pixels[i]=x<60?114:220;pixels[i+1]=y<45?154:202;pixels[i+2]=132;
  }
  const art='data:image/png;base64,'+Buffer.from(encode({width:120,height:90,channels:3,depth:8,data:pixels})).toString('base64');
  const title='Panduan Tenang Menghadapi Tantrum: 7 Teknik Komunikasi untuk Anak yang Sering Membangkang';
  const content='## Bab 1\n\nMateri asli tetap lengkap. '.repeat(12);
  const before=makeProduct({type:'ebook',title,content,coverImage:null});
  const brand={brand_name:'bundapintar.id',niche:'Manajemen Perilaku Anak',target_audience:'Orang tua'};
  const prompt=buildCoverArtPrompt(before,brand);
  assert.match(prompt,/4:3 landscape/);assert.match(prompt,/artwork|Artwork/);assert.match(prompt,/no printed text/);assert.match(prompt,/Orang tua/);assert.match(prompt,/#315b4b/);
  const updated=applyEditorialIllustrationUpdate({...before,marketingKit:'unchanged'},before,{...before,coverImage:art});
  assert.equal(updated.content,content);assert.equal(updated.marketingKit,'unchanged');
  assert.throws(()=>applyEditorialIllustrationUpdate({...before,coverImage:art},before,{...before,coverImage:null}),/berubah/);
  assert.throws(()=>applyEditorialIllustrationUpdate(before,before,{...before,coverImage:'https://example.com/image.png'}),/Cover tidak valid/);
  assert.equal(applyEditorialIllustrationUpdate(updated,updated,{...updated,coverImage:null}).coverImage,null);
  for(const format of ['a4','mobile']){
    for(const product of [before,updated]){
      const result=await generateProductPdf({product,brandName:brand.brand_name,niche:brand.niche,format});
      const runs=[];const [cover]=extractFixturePdfPages(result.bytes,r=>runs.push(r));
      assert.ok(cover.includes(title),format+' title not preserved: '+cover);
      assert.ok(cover.includes(brand.niche));
      assert.equal(product.content,content);
      const coverRaw=result.pdf.internal.pages[1].join('\n');
      const matrix=coverRaw.match(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\s+\/I\d+ Do/);
      if(product.coverImage){
        assert.ok(matrix,format+' no cover artwork');
        const [,w,h,x,y]=matrix.map(Number);
        const pw=(format==='a4'?210:108)*72/25.4,ph=(format==='a4'?297:192)*72/25.4;
        assert.ok(Math.abs(w/h-4/3)<.01,'art stretched');
        assert.ok(x>=0&&x+w<=pw+.01&&y>=0&&y+h<=ph+.01,'art outside page');
        const niche=runs.filter(r=>r.pageIndex===0&&r.text.includes('Manajemen')).at(-1);
        assert.ok(niche&&niche.y>y+h,'art overlaps text');
      }else assert.ok(!matrix,'no artwork must remain intentional text-only cover');
      assert.equal(result.editorialDiagnostics.imageFallbacks,0);
      if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'cover-'+format+(product.coverImage?'-art':'-text')+'.pdf'),result.bytes);
    }
  }
});
test('premium illustration and multi-line caption stay on the same page',async()=>{
  const {encode}=require('fast-png');
  const {getIllustrationTargets,withEditorialIllustration}=require('../src/lib/editorialIllustration.ts');
  const art='data:image/png;base64,'+Buffer.from(encode({width:80,height:100,channels:3,depth:8,data:new Uint8Array(80*100*3).fill(170)})).toString('base64');
  const product=makeProduct({type:'ebook',title:'Gambar',content:'## Bab 1\n\n'+('Paragraf pendahuluan yang cukup panjang untuk pengujian. '.repeat(19))+'\n\n## Bab 2\n\nMateri penutup.'});
  const [target]=getIllustrationTargets(product);
  const caption='KeteranganAwal '+('Keterangan gambar yang perlu dibaca secara utuh. '.repeat(8))+'KeteranganAkhir';
  const updated=withEditorialIllustration(product,{anchorId:target.anchorId,contextKey:target.contextKey,caption,dataUrl:art});
  for(const format of ['a4','mobile']){
    const result=await generateProductPdf({product:updated,brandName:'Bunda Pintar',format});
    const pages=extractFixturePdfPages(result.bytes);
    const imageIndex=result.pdf.internal.pages.findIndex((page,i)=>i>1&&page.join('\n').match(/\/I\d+ Do/));
    assert.ok(imageIndex>1);
    assert.ok(pages[imageIndex-1].includes('KeteranganAwal')&&pages[imageIndex-1].includes('KeteranganAkhir'),format+' caption detached from art');
    assert.equal(updated.content,product.content);
  }
});

test('structured visual parses production sparse horizontal and framed flows without losing labels',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const sparse=['[ STIMULUS ]              [ EKSALASI NEUROLOGIS ]            [ MANIFESTASI ]','Lampu Terang                                                ','Suara Bising        ===>  Amigdala Penuh (Overload)   ===>  Emotional Meltdown','Kelelahan & Lapar         Korteks Prefrontal OFF            (Bukan Manipulasi)'].join('\n');
 const framed=['+-----------------------------------------------------------------------+','|                         SISTEM NEURON CERMIN                          |','|                                                                       |','|  [ Otak Orang Tua ]  ======( Sinyal Emosi )======>  [ Otak Anak ]      |','|  - Panik / Marah                                   - Semakin Tantrum  |','|  - Tenang / Stabil                                 - Mulai Mereda     |','+-----------------------------------------------------------------------+'].join('\n');
 const four=['+-----------------------------------------------------------------------+',"|                   THE PARENT'S PAUSE PROTOCOL                         |",'|                                                                       |','|  [Langkah 1]  ===>  [Langkah 2]  ===>  [Langkah 3]  ===>  [Langkah 4] |','|  STOP & FISIK       NAPAS DEEP        RE-FRAMING          TOLAK       |','|  (Grounding)        (Sistem Saraf)    (Otak Logis)        NARASI LINGK.|','+-----------------------------------------------------------------------+'].join('\n');
 const a=parseStructuredVisual(sparse), b=parseStructuredVisual(framed), c=parseStructuredVisual(four);
 assert.deepEqual(a?.nodes.map(n=>n.details),[['Lampu Terang','Suara Bising','Kelelahan & Lapar'],['Amigdala Penuh (Overload)','Korteks Prefrontal OFF'],['Emotional Meltdown','(Bukan Manipulasi)']]);
 assert.equal(b?.title,'SISTEM NEURON CERMIN');assert.equal(b?.nodes[1].connectorLabel,'Sinyal Emosi');
 assert.deepEqual(c?.nodes.map(n=>n.details),[['STOP & FISIK','(Grounding)'],['NAPAS DEEP','(Sistem Saraf)'],['RE-FRAMING','(Otak Logis)'],['TOLAK','NARASI LINGK.']]);
 const fence=String.fromCharCode(96).repeat(3);
 const content=[sparse,framed,four].map(d=>fence+'text\n'+d+'\n'+fence).join('\n\n');
 const product=makeProduct({type:'ebook',title:'Diagram Produksi',content});
 for(const format of ['a4','mobile']){
  const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
  const pages=extractFixturePdfPages(result.bytes);const all=pages.join(' ');
  for(const text of ['Lampu Terang','Suara Bising','Amigdala Penuh (Overload)','Emotional Meltdown','Sinyal Emosi','Semakin Tantrum','Mulai Mereda','NARASI LINGK.'])assert.ok(all.includes(text),format+' missing '+text);
  assert.equal(result.editorialDiagnostics.diagramFallbacks,0);
  assert.ok(!all.includes('===>'));assert.equal(product.content,content);
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'structured-v2-'+format+'.pdf'),result.bytes);
 }
});
test('structured visual preserves vertical connector labels, comparison and explicit fork topology',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const vertical=['[ A ] DetailAlpha','  \u2502 (HubunganUnik)','[ B ] DetailBeta','  \u2502','  \u25bc','[ C ] DetailGamma'].join('\n');
 const boxed=['[ Fase ]','\u250c\u2500\u2500\u2500\u2510','\u2502 AlphaUnik \u2502','\u2502 DetailAlpha \u2502','\u2514\u2500\u2500\u2500\u2518','  \u2502','  \u25bc (JedaUnik)','\u250c\u2500\u2500\u2500\u2510','\u2502 BetaUnik \u2502','\u2514\u2500\u2500\u2500\u2518'].join('\n');
 const fork=['[ AwalUnik ]','       \u2502','\u250c\u2500\u2500\u2534\u2500\u2500\u2510','\u25bc                 \u25bc','[ CabangKiri ]    [ CabangKanan ]','KiriDetail        KananDetail','\u2502                 \u2502','\u2514\u2500\u2500\u252c\u2500\u2500\u2518','       \u25bc','[ AkhirUnik ]'].join('\n');
 const comparison=['[ Lama ]           [ Baru ]','LamaDetail         BaruDetail','LamaKedua          BaruKedua'].join('\n');
 const a=parseStructuredVisual(vertical),b=parseStructuredVisual(boxed),c=parseStructuredVisual(fork),d=parseStructuredVisual(comparison);
 assert.equal(a?.nodes[1].edgeBefore,'line');assert.equal(a?.nodes[1].connectorLabel,'HubunganUnik');
 assert.equal(a?.nodes[2].edgeBefore,'arrow');assert.equal(b?.nodes[1].connectorLabel,'JedaUnik');
 assert.equal(c?.nodes[1].parallel,true);assert.equal(c?.nodes[1].grouped.length,2);assert.equal(c?.nodes[2].title,'AkhirUnik');
 assert.equal(d?.nodes[0].parallel,true);
 const ambiguous='[ A ]     [ B ]\n   Salah    Bukan ?\nA  ==> B [C]';
 assert.equal(parseStructuredVisual(ambiguous),undefined);
 const fence=String.fromCharCode(96).repeat(3);
 const content=[vertical,boxed,fork,comparison].map(x=>fence+'text\n'+x+'\n'+fence).join('\n\n');
 for(const format of ['a4','mobile']){
  const result=await generateProductPdf({product:makeProduct({type:'ebook',title:'Alur',content}),brandName:'bundapintar.id',format});
  const all=extractFixturePdfPages(result.bytes).join(' ');
  for(const word of ['HubunganUnik','JedaUnik','CabangKiri','CabangKanan','KiriDetail','KananDetail','AkhirUnik','LamaDetail','BaruDetail'])assert.ok(all.includes(word),format+' '+word);
  assert.equal(result.editorialDiagnostics.diagramFallbacks,0);
 }
});
test('unknown diagram is preserved and broken mobile geometry fails editorial QC',async()=>{
 const {inspectPdfResult}=require('../src/lib/editorialQuality.ts');
 const fence=String.fromCharCode(96).repeat(3);
 const unknown='[ Start ] '+('='.repeat(95))+'(Unparsed Connector)====> [ End ]\nUnparsed content with [additional] [ambiguous] columns.';
 const content=fence+'text\n'+unknown+'\n'+fence;
 const result=await generateProductPdf({product:makeProduct({type:'ebook',title:'Fallback',content}),brandName:'Demo',format:'mobile'});
 assert.equal(result.editorialDiagnostics.brokenDiagramFallbacks,1);
 assert.ok(inspectPdfResult('mobile',result).findings.some(f=>f.code==='DIAGRAM_REFLOW'&&f.severity==='FAIL'));
 assert.ok(extractFixturePdfPages(result.bytes).join(' ').includes('Unparsed Connector'));
});

test('V3 production paired comparison preserves both columns, continuation and order',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const sample="================================================================================\n                    PERUBAHAN POLA PIKIR ORANG TUA (MINDSET SHIFT)\n================================================================================\n   POLA PIKIR LAMA (KORBAN & REAKTIF)          POLA PIKIR BARU (PEMIMPIN & PROAKTIF)\n   -----------------------------------         -------------------------------------\n * \"Anakku sengaja merusak hariku.\"        ==> * \"Anakku sedang mengalami kesulitan\n                                                 memproses emosinya.\"\n * \"Bagaimana cara MENGHENTIKAN ini        ==> * \"Bagaimana cara MENJADI PELAMPUNG\n    secepatnya agar tak malu?\"                   aman bagi anak saya saat ini?\"\n * \"Pandangan orang asing mendefinisikan  ==> * \"Kepemimpinan emosional saya jauh\n    kualitas pengasuhan saya.\"                    lebih berharga dari penghakiman\n                                                 orang asing.\"\n================================================================================";
 const parsed=parseStructuredVisual(sample);assert.equal(parsed?.title,'PERUBAHAN POLA PIKIR ORANG TUA (MINDSET SHIFT)');assert.equal(parsed?.nodes.length,3);
 assert.match(parsed.nodes[1].grouped[0].details.join(' '),/MENGHENTIKAN ini secepatnya agar tak malu/);
 assert.match(parsed.nodes[1].grouped[1].details.join(' '),/MENJADI PELAMPUNG aman bagi anak saya saat ini/);
 assert.match(parsed.nodes[2].grouped[1].details.join(' '),/penghakiman orang asing/);
 const fence=String.fromCharCode(96).repeat(3);const content='## Bab 1\n\n'+fence+'text\n'+sample+'\n'+fence;
 const product=makeProduct({type:'ebook',title:'Perbandingan',content});
 for(const format of ['a4','mobile']){const result=await generateProductPdf({product,brandName:'bundapintar.id',format});const all=extractFixturePdfPages(result.bytes).join(' ');for(const word of ['MINDSET SHIFT','merusak hariku','memproses emosinya','secepatnya agar tak malu','aman bagi anak saya saat ini','orang asing'])assert.ok(all.includes(word),format+' '+word);assert.equal(result.editorialDiagnostics.diagramFallbacks,0);assert.ok(!all.includes('==>'));assert.equal(product.content,content);if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'structured-v3-'+format+'.pdf'),result.bytes);}
});
test('V3 detects connector junctions, labelled ASCII frames and trees',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const boxed=['[ Fase ]','\u250c\u2500\u2500\u2500\u2510','\u2502 AlphaUnik \u2502','\u2514\u2500\u252c\u2500\u2518','  \u2502','  \u25bc','\u250c\u2500\u2500\u2500\u2510','\u2502 BetaUnik \u2502','\u2514\u2500\u2500\u2500\u2518'].join('\n');
 const framed=['+----------------------+','| ANALISIS RESPON |','| [Skenario A] |','| Alpha ===> Beta |','| [Skenario B] |','| Gamma ===> Delta |','+----------------------+'].join('\n');
 const tree=['[ Awal ]','\u2502','\u251c\u2500\u2500 CabangAlpha \u2500\u2500\u25ba AkhirAlpha','\u2502','\u2514\u2500\u2500 CabangBeta \u2500\u2500\u25ba AkhirBeta'].join('\n');
 const acronym=['A ---> Alpha','B ---> Beta','C ---> Gamma'].join('\n');
 assert.equal(parseStructuredVisual(boxed)?.nodes.length,2);assert.equal(parseStructuredVisual(framed)?.nodes.length,2);assert.equal(parseStructuredVisual(tree)?.nodes[1].grouped.length,2);assert.equal(parseStructuredVisual(acronym)?.nodes.length,3);
 const fence=String.fromCharCode(96).repeat(3);const content=[boxed,framed,tree,acronym].map(d=>fence+'text\n'+d+'\n'+fence).join('\n\n');
 for(const format of ['a4','mobile']){const result=await generateProductPdf({product:makeProduct({type:'ebook',title:'Struktur',content}),format});const all=extractFixturePdfPages(result.bytes).join(' ');for(const word of ['AlphaUnik','BetaUnik','Skenario A','Skenario B','CabangAlpha','AkhirAlpha','CabangBeta','AkhirBeta','Gamma'])assert.ok(all.includes(word),format+' '+word);assert.equal(result.editorialDiagnostics.diagramFallbacks,0);}
});


test('V4 unbracketed titles, ASCII stage boxes and independent arrow lanes reflow in A4 and HP',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const box=(title,...details)=>['\u250c'+ '\u2500'.repeat(58)+'\u2510',...([title,...details].map(t=>'\u2502 '+t+' \u2502')),'\u2514'+'\u2500'.repeat(58)+'\u2518'].join('\n');
 const chain=['PERKEMBANGAN JAM BIOLOGIS BAYI',box('Usia 0 - 8 Minggu','\u2022 Jam biologis BELUM terbentuk','\u2022 Produksi Melatonin & Kartisol belum teratur','\u2022 Tidur didorong penuh oleh rasa lapar & lelah fisik'),'\u2502','\u25bc',box('Usia 9 - 16 Minggu (3-4 Bulan)','\u2022 Kelenjar pineal mulai memproduksi Melatonin mandiri','\u2022 Ritme Sirkadian mulai terbentuk','\u2022 Responsif terhadap ritme Terang (siang) & Gelap (malam)'),'\u2502','\u25bc',box('Usia 5 - 12 Bulan','\u2022 Ritme biologis makin matang & stabil','\u2022 Arsitektur tidur makin menyerupai orang dewasa')].join('\n');
 const fatigue=['TIGA TAHAPAN SINYAL KELELAHAN BAYI',box('1. SINYAL AWAL (The Golden Window - Rebah sekarang!)','\u2022 Tatapan mata kosong / berpaling dari mainan'),'\u2502','\u25bc',box('2. SINYAL MENENGAH (Waktu Mendesak - Siapkan Tidur)','\u2022 Menguap berulang kali'),'\u2502','\u25bc',box('3. SINYAL TERLAMBAT (Overtired Meltdown - Badai Kortisol)','\u2022 Menangis melengking, menolak disusui tapi butuh nipple')].join('\n');
 const lane=['Kamar Sunyi Senyap + Suara Tiba-tiba (Pintu/Klakson) \u2500\u2500\u25ba Lonjakan Otak \u2500\u2500\u25ba Bayi Terbangun Kaget','Kamar dengan White Noise + Suara Tiba-tiba         \u2500\u2500\u25ba Teredam Smooth \u2500\u2500\u25ba Bayi Tetap Lelelap'].join('\n');
 const border='+------------------------------+';
 const ascii=[border,'| STRATEGI TIGA FASE |',border,'| FASE 1: Alpha |','| -> DetailAlpha |',border,' |',' v',border,'| FASE 2: Beta |','| -> DetailBeta |',border,' |',' v',border,'| FASE 3: Gamma |','| -> DetailGamma |',border].join('\n');
 const compare=['[Pilihan A] \u2500\u2500\u25ba AkhirAlpha',' VS','[Pilihan B] \u2500\u2500\u25ba AkhirBeta'].join('\n');
 assert.equal(parseStructuredVisual(chain)?.title,'PERKEMBANGAN JAM BIOLOGIS BAYI');assert.equal(parseStructuredVisual(chain)?.nodes.length,3);
 assert.equal(parseStructuredVisual(fatigue)?.nodes.length,3);
 const lanes=parseStructuredVisual(lane);assert.equal(lanes?.nodes.length,2);assert.equal(lanes?.nodes[1].edgeBefore,'none');assert.deepEqual(lanes?.nodes[0].grouped.map(n=>n.title),['Kamar Sunyi Senyap + Suara Tiba-tiba (Pintu/Klakson)','Lonjakan Otak','Bayi Terbangun Kaget']);
 assert.equal(parseStructuredVisual(ascii)?.title,'STRATEGI TIGA FASE');assert.equal(parseStructuredVisual(ascii)?.nodes.length,3);
 assert.equal(parseStructuredVisual(compare)?.nodes[1].title,'VS');assert.equal(parseStructuredVisual('A --> B --> C\nD --> E'),undefined);
 const fence=String.fromCharCode(96).repeat(3);
 const content='## Bab 1\n\n'+[chain,fatigue,lane,ascii,compare].map(d=>fence+'text\n'+d+'\n'+fence).join('\n\n');
 const product=makeProduct({type:'ebook',title:'Editorial lintas ebook',content});
 for(const format of ['a4','mobile']){
   const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
   const pages=extractFixturePdfPages(result.bytes), all=pages.join(' ');
   for(const word of ['PERKEMBANGAN JAM BIOLOGIS BAYI','Jam biologis BELUM terbentuk','Arsitektur tidur makin menyerupai orang dewasa','TIGA TAHAPAN SINYAL KELELAHAN BAYI','Tatapan mata kosong','Bayi Terbangun Kaget','Bayi Tetap Lelelap','DetailAlpha','DetailBeta','DetailGamma','AkhirAlpha','AkhirBeta'])assert.ok(all.includes(word),format+' missing '+word);
   assert.equal(result.editorialDiagnostics.diagramFallbacks,0);assert.equal(product.content,content);
   assert.ok(pages.some(page=>page.includes('PERKEMBANGAN JAM BIOLOGIS BAYI')&&page.includes('Usia 0 - 8 Minggu')),format+' orphaned title');
   assert.ok(pages.some(page=>page.includes('Bab 1')&&page.includes('Usia 0 - 8 Minggu')),format+' chapter left alone before diagram');
   assert.ok(pages.some(page=>page.includes('Bayi Terbangun Kaget')&&page.includes('Lonjakan Otak')),format+' split scenario');
   if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'structured-v4-'+format+'.pdf'),result.bytes);
 }
});


test('V5 editorial classification, scenario worksheets, labelled connections, and dialogue',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const {parseDocument}=require('../src/lib/documentIr.ts');
 const border='+-----------------------------------------------------------------+';
 const comparison=[border,'| GEOMETRI BAHASA TUBUH |',border,'|  [SALAH]                                  [BENAR]               |','|  - Berdiri tegak berkacak pinggang        - Menurunkan level    |','|  - Duduk/Berlutut sejajar mata            - Mata tidak menantang|','|  - Tatapan mata tajam & mengunci          - Bahu rileks         |','|  - Bahu terangkat & tegang                - Telapak tangan      |','|  - Tangan mengepal/menunjuk               terbuka & santai      |',border].join('\n');
 const dialog=['ILUSTRASI SIMULASI: PENANGANAN TANTRUM DI SUPERMARKET','[Rian] : (Menjerit, berguling) "MAU MOBIL INI!"','[Dina] : (Langkah 1: Menarik napas dalam, merilekskan rahang)','    (Langkah 2: Berlutut di samping Rian, menurunkan level mata)','[Rian] : "Tapi Rian mau..."','[Dina] : "Ibu tahu kamu kecewa."'].join('\n');
 const worksheet=[border,'| SKENARIO 1: Tantrum di Tempat Umum (Mall/Supermarket) |',border,'| Frasa Salah: "Jangan bikin malu dong!" |','| Frasa Jangkar Anda (Nada Rendah): |','| 1. "'+'_'.repeat(85)+'" |','| 2. "'+'_'.repeat(85)+'" |',border,border,'| SKENARIO 2: Penolakan Fisik |',border,'| Frasa Jangkar Anda: |','| 1. "'+'_'.repeat(85)+'" |',border].join('\n');
 const annotated=['[Dunia Luar / Penonton] ----(Dinding Otentisitas)----> [Orang Tua & Anak]','          \u2502                                                     \u2502','          \u2514\u2500\u2500\u2500 (Abaikan Penilaian / Suara Luar) \u2500\u2500\u2500\u2518'].join('\n');
 const fork=['[ TIPE PENONTON ]','                         \u2502','\u250c\u2500\u2500\u2534\u2500\u2500\u2510','\u25bc                                           \u25bc','[ TATAPAN MENGHAKIMI ]                       [ KOMENTAR TIDAK DIMINTA ]','\u2502                                           \u2502','\u25bc                                           \u25bc','Taktik: Kacamata Kuda                        Taktik: Respon Pintu Tertutup','(Fokus visual 100% pada anak)                ("Terima kasih, kami baik-baik saja")'].join('\n');
 const fence=String.fromCharCode(96).repeat(3);
 const content='## Bab 1\n\n'+[comparison,dialog,worksheet,annotated,fork].map(d=>fence+'text\n'+d+'\n'+fence).join('\n\n');
 const product=makeProduct({type:'ebook',title:'Editorial lintas blok',content});
 const cp=parseStructuredVisual(comparison);assert.equal(cp?.title,'GEOMETRI BAHASA TUBUH');assert.equal(cp?.nodes[0].grouped.length,2);assert.ok(cp.nodes[0].grouped[1].details.includes('terbuka & santai'));
 assert.equal(parseStructuredVisual(annotated)?.nodes[1].connectorLabel,'Dinding Otentisitas');assert.equal(parseStructuredVisual(fork)?.nodes[1].grouped.length,2);
 for(const format of ['a4','mobile']){
  const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
  const pages=extractFixturePdfPages(result.bytes),all=pages.join(' ');
  for(const word of ['GEOMETRI BAHASA TUBUH','SALAH','BENAR','terbuka & santai','MAU MOBIL INI','menurunkan level mata','Ibu tahu kamu kecewa','SKENARIO 1: Tantrum','SKENARIO 2: Penolakan Fisik','Frasa Jangkar Anda','Dinding Otentisitas','Abaikan Penilaian','Taktik: Kacamata Kuda','Taktik: Respon Pintu Tertutup'])assert.ok(all.includes(word),format+' missing '+word);
  assert.ok(!all.includes('Variabel: [SALAH]'));assert.equal(result.editorialDiagnostics.diagramFallbacks,0);assert.equal(product.content,content);
  assert.ok(pages.some(p=>p.includes('Rian:')&&p.includes('MAU MOBIL INI')),format+' split speaker');
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'structured-v5-'+format+'.pdf'),result.bytes);
 }
});


test('Semantic Visual V1 preserves explicit bidirectional, paired rows and rhythm structure',async()=>{
 const {parseStructuredVisual}=require('../src/lib/documentPdf.ts');
 const {inspectPdfResult}=require('../src/lib/editorialQuality.ts');
 const border='+-----------------------------------------------------------------------+';
 const mutual=['[Otak Anak yang Terancam / Amigdala Aktif]','                       ▲','                       │ (Menyerap Sinyal Tubuh & Suara)','                       ▼','   [Sistem Saraf Otak Orang Tua (Jangkar)]','   ├── Nada Suara Rendah & Berjarak (Akal Sehat)','   └── Postur Tubuh Terbuka & Rendah (Keamanan)'].join('\n');
 const rhythm=['Pola Bicara Normal:  [Kata]-[Kata]-[Kata]-[Kata] (Cepat)','Pola Nada Rendah:    [Kata] ... [Kata] ... [Napas] ... [Kata] (Terkontrol)'].join('\n');
 const mirror=[border,'| SISTEM NEURON CERMIN |','|  [ Otak Orang Tua ]  ======( Sinyal Emosi )======>  [ Otak Anak ]      |','|  - Panik / Marah                                   - Semakin Tantrum  |','|  - Tenang / Stabil                                 - Mulai Mereda     |',border].join('\n');
 const comparison=[border,'| GEOMETRI BAHASA TUBUH |',border,'|  [SALAH]                                  [BENAR]               |','|  - Berdiri tegak berkacak pinggang        - Menurunkan level    |','|  - Duduk/Berlutut sejajar mata            - Mata tidak menantang|','|  - Tatapan mata tajam & mengunci          - Bahu rileks         |',border].join('\n');
 const fork=['[ TIPE PENONTON ]','                         │','┌──┴──┐','▼                                           ▼','[ TATAPAN MENGHAKIMI ]                       [ KOMENTAR TIDAK DIMINTA ]','│                                           │','▼                                           ▼','Taktik: Kacamata Kuda                        Taktik: Respon Pintu Tertutup','(Fokus visual 100% pada anak)                ("Terima kasih, kami baik-baik saja")'].join('\n');
 const m=parseStructuredVisual(mutual), r=parseStructuredVisual(rhythm), p=parseStructuredVisual(mirror), b=parseStructuredVisual(fork);
 assert.equal(m?.nodes[1].edgeBefore,'both');
 assert.equal(m?.nodes[1].connectorLabel,'Menyerap Sinyal Tubuh & Suara');
 assert.equal(m?.nodes[1].details.length,2);
 assert.deepEqual(r?.nodes.map(n=>n.rhythmGaps),[[1,1,1],[3,3,3]]);
 assert.deepEqual(r?.nodes[1].grouped.map(n=>n.title),['Kata','Kata','Napas','Kata']);
 assert.equal(p?.nodes[1].pairedRows,true);
 assert.deepEqual(p?.nodes.map(n=>n.details),[['- Panik / Marah','- Tenang / Stabil'],['- Semakin Tantrum','- Mulai Mereda']]);
 assert.equal(b?.nodes[1].kind,'branch');
 assert.equal(parseStructuredVisual(mutual.replace('└──','├──')),undefined);
 const fence=String.fromCharCode(96).repeat(3);
 const content='## Bab 1\n\n'+[mutual,rhythm,mirror,comparison,fork].map(x=>fence+'text\n'+x+'\n'+fence).join('\n\n');
 for(const format of ['a4','mobile']){
  const product=makeProduct({type:'ebook',title:'Semantik Visual',content});
  const result=await generateProductPdf({product,brandName:'bundapintar.id',format});
  const pages=extractFixturePdfPages(result.bytes),all=pages.join(' ');
  for(const word of ['Menyerap Sinyal','Jangkar','Nada Suara Rendah','Postur Tubuh Terbuka','Pola Bicara Normal','Pola Nada Rendah','Napas','Cepat','Terkontrol','Sinyal Emosi','Panik / Marah','Semakin Tantrum','Tenang / Stabil','Mulai Mereda','Duduk/Berlutut','Taktik: Kacamata Kuda','Taktik: Respon Pintu Tertutup'])assert.ok(all.includes(word),format+' missing '+word);
  assert.ok(pages.some(page=>page.includes('Panik / Marah')&&page.includes('Semakin Tantrum')),format+' split pair');
  assert.equal(result.editorialDiagnostics.diagramFallbacks,0);
  assert.equal(result.editorialDiagnostics.semanticReviewCount,1);
  assert.ok(inspectPdfResult(format,result).findings.some(f=>f.code==='VISUAL_SEMANTIC_REVIEW'));
  assert.equal(product.content,content);
  if(process.env.APF_EDITORIAL_FIXTURE_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.APF_EDITORIAL_FIXTURE_DIR,'semantic-v1-'+format+'.pdf'),result.bytes);
 }
});

test('Semantic Visual V1 TOC keeps ordinary multi-line entries on the same page',async()=>{
 const titles=Array.from({length:12},(_,i)=>'Bab '+(i+1)+': MulaiUnik'+i+' Komunikasi yang Menenangkan Anak dalam Situasi Tekanan Tinggi dan Tantangan Sehari-hari AkhirUnik'+i);
 const content=titles.map(t=>'## '+t+'\n\nMateri pembelajaran untuk orang tua.').join('\n\n');
 const result=await generateProductPdf({product:makeProduct({type:'ebook',title:'TOC Utuh',content}),brandName:'bundapintar.id',format:'mobile'});
 const toc=extractFixturePdfPages(result.bytes).filter(p=>p.includes('Daftar Isi'));
 assert.ok(toc.length>1);
 for(let i=0;i<titles.length;i++)assert.ok(toc.some(p=>p.includes('MulaiUnik'+i+' ')&&p.includes('AkhirUnik'+i+' ')),'split TOC '+i);
});


test('Universal Visual V1 renders the seven specialized formats in A4 and HP without losing source content', async () => {
  const fixtures = {
    workbook: ['Latihan Refleksi Harian','## Latihan 1: Mulai dari tujuan','### Instruksi','Tuliskan satu tujuan dan alasan Anda memilihnya.','### Contoh Pengerjaan','Contoh: membaca selama lima menit setiap pagi.','### Ruang Jawaban','Tujuan: ........................','........................','........................','## Refleksi','Apa yang akan Anda lakukan besok?'],
    checklist: ['Audit Ruang Kerja','## Kategori 1: Persiapan','- [ ] Alat tulis tersedia','- [ ] Area kerja bersih','- [x] Jadwal tersedia','## Rekap Pemeriksaan','| Kategori | Hasil | Catatan |','| --- | --- | --- |','| Persiapan | | |'],
    sop: ['SOP Pemeriksaan Dokumen','## Informasi Dokumen','| Kode | Versi | Pemilik |','| --- | --- | --- |','| SOP-01 | 1.0 | Admin |','## Prosedur Kerja','### Langkah 1: Penerimaan','1. Catat tanggal dokumen.','2. Cocokkan informasi utama.','## Jalur Eskalasi','> Hubungi penanggung jawab apabila data tidak lengkap.'],
    'prompt-pack': ['Prompt Untuk Rencana Kerja','## Prompt 1: Rencana Mingguan','### Tujuan dan Variabel Input','Isi variabel [TOPIK] dengan konteks Anda.','### Prompt Siap Salin','FENCEtext','Buat rencana mingguan sesuai [TOPIK].','Sertakan tiga langkah yang dapat diukur.','FENCE','### Cara Pakai','Salin dan ganti variabel sesuai kebutuhan.'],
    'template-pack': ['Jurnal Rencana Mingguan','## Template Kosong','| Hari | Fokus | Catatan |','| --- | --- | --- |','| Senin | | |','| Selasa | | |','| Rabu | | |','## Contoh Terisi','| Hari | Fokus | Catatan |','| --- | --- | --- |','| Senin | Membaca | Selesai |'],
    'mini-course': ['Kursus Mini Rencana Kerja','## Tujuan Belajar','Pahami cara menyusun tujuan yang terukur.','## Modul 1: Menentukan Prioritas','### Aktivitas Praktis','Buat tiga prioritas untuk minggu ini.','## Modul 2: Evaluasi','Tinjau kemajuan Anda pada akhir pekan.'],
    'lead-magnet': ['Panduan Cepat Menata Hari','## Masalah Spesifik','Daftar tugas yang terlalu panjang membuat fokus mudah terpecah.','## Solusi Ringkas','Pilih satu prioritas sebelum membuka daftar tugas.','## Langkah Praktis','1. Tulis tugas yang ingin selesai.','2. Pilih satu prioritas.','3. Tentukan waktu untuk mengerjakannya.'],
  };
  for (const [type, lines] of Object.entries(fixtures)) {
    const title=lines[0];
    const content=['# '+title, '', 'BODYSENTINEL', '', ...lines.slice(1)].join('\n').replaceAll('FENCE',String.fromCharCode(96).repeat(3))
      .replace(/\n(#{2,3} )/g,'\n\n$1').replace(/\n(\|[^\n]+\|)\n(#{2,3} )/g,'\n$1\n\n$2');
    const product=Object.freeze(makeProduct({type,title,content}));
    for (const format of ['a4','mobile']) {
      const output=await generateProductPdf({product,brandName:'Studio Rencana',format});
      const pages=extractFixturePdfPages(output.bytes);
      assert.equal(pages.length,output.pageCount);
      assert.ok(output.editorialDiagnostics.pages.every(p=>p.hasBody),type+' '+format+' blank page');
      assert.equal((pages.join(' ').match(/BODYSENTINEL/g)||[]).length,1,type+' '+format);
      assert.ok(pages.join(' ').includes(title.split(' ')[0]),type+' '+format+' title');
      assert.equal(product.content,content);
      if(type==='mini-course') assert.ok(output.tocEntriesCount>=2,format+' course TOC');
      if(type==='prompt-pack') assert.match(pages.join(' '),/\[TOPIK\]/);
      if (process.env.APF_VISUAL_SAMPLE_DIR) require('node:fs').writeFileSync(resolve(process.env.APF_VISUAL_SAMPLE_DIR,type+'-'+format+'.pdf'),output.bytes);
    }
  }
});

test('Universal Visual V1 converts consecutive labeled worksheet lines without swallowing prose', () => {
  const model = parseDocument('Tujuan: ........................\n........................\n........................\n\nKalimat berikut tetap utuh.', { productType: 'workbook' });
  assert.deepEqual(model.blocks[0], { type:'answer_space', label:'Tujuan', lines:3, style:'lines' });
  assert.equal(model.blocks[1].type, 'paragraph');
});
test('Universal Visual V1 preserves every table record across multiple A4 and mobile pages', async () => {
  const records=Array.from({length:48},(_,i)=>'ROW'+String(i+1).padStart(3,'0')+'END');
  const content=['# Tracker panjang','','## Data audit','','| Nomor | Aktivitas | Catatan |','| --- | --- | --- |',...records.map((id,i)=>'| '+id+' | Tugas '+(i+1)+' | Catatan untuk pemeriksaan |')].join('\n');
  for(const format of ['a4','mobile']){
    const product=makeProduct({type:'template-pack',title:'Tracker panjang',content});
    const output=await generateProductPdf({product,brandName:'Studio Rencana',format});
    const pages=extractFixturePdfPages(output.bytes);
    assert.ok(pages.length>1,format);
    assert.ok(output.editorialDiagnostics.pages.every(p=>p.hasBody),format);
    const full=pages.join(' ');
    for(const id of records)assert.equal((full.match(new RegExp(id,'g'))||[]).length,1,format+' '+id);
  }
});
