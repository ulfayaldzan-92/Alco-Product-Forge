const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const { registerHooks } = require('node:module');
const path = require('node:path');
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
      const candidate = path.resolve(path.dirname(fileURLToPath(context.parentURL)), `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { generateProductPdf } = require('../src/lib/documentPdf.ts');

function readTtfMetadata(buf) {
  const numTables = buf.readUInt16BE(4);
  const tables = {};
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    tables[buf.toString('ascii', o, o + 4)] = {
      offset: buf.readUInt32BE(o + 8),
      length: buf.readUInt32BE(o + 12),
    };
  }
  const head = tables.head.offset;
  const hhea = tables.hhea.offset;
  const nameOffset = tables.name.offset;
  const count = buf.readUInt16BE(nameOffset + 2);
  const stringOffset = nameOffset + buf.readUInt16BE(nameOffset + 4);
  const names = {};
  for (let j = 0; j < count; j++) {
    const r = nameOffset + 6 + j * 12;
    const platformID = buf.readUInt16BE(r);
    const nameID = buf.readUInt16BE(r + 6);
    const len = buf.readUInt16BE(r + 8);
    const off = stringOffset + buf.readUInt16BE(r + 10);
    const raw = buf.subarray(off, off + len);
    let str = '';
    if (platformID === 3 || platformID === 0) {
      for (let k = 0; k + 1 < raw.length; k += 2) str += String.fromCharCode(raw.readUInt16BE(k));
    } else {
      str = raw.toString('latin1');
    }
    if (!names[nameID]) names[nameID] = str;
  }
  return {
    unitsPerEm: buf.readUInt16BE(head + 18),
    ascender: buf.readInt16BE(hhea + 4),
    descender: buf.readInt16BE(hhea + 6),
    lineGap: buf.readInt16BE(hhea + 8),
    names,
  };
}

function extractPdfAsciiAndStreams(bytes) {
  const raw = Buffer.from(bytes);
  const latin = raw.toString('latin1');
  const chunks = [latin];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(latin)) !== null) {
    const startOffset = match.index + match[0].indexOf(match[1]);
    const endOffset = startOffset + match[1].length;
    try {
      chunks.push(zlib.inflateSync(raw.subarray(startOffset, endOffset)).toString('utf8'));
    } catch {
      // ignore non-deflate streams
    }
  }
  return chunks.join('\n');
}

test('bundled fonts preserve DejaVu 2.37, replace Liberation with verified 2.1.5 SIL OFL 1.1, and include license docs', async () => {
  const fontsDir = path.resolve(process.cwd(), 'public', 'fonts');

  // Existing DejaVu v2.37 fonts remain byte-identical
  const expectedDejaVu = {
    'DejaVuSans.ttf': 'abdc775b21b1bc470d50c97e790d276f2054b7504e56e5bd3e64f48d68582322',
    'DejaVuSans-Bold.ttf': '0d977336a6d5fba34eab8e3199eb218327161b5143749f802982c2bc34df0c96',
    'DejaVuSansMono.ttf': '0f5db4f1749979d961019838b160bec74abdf7f9eca69553fe1aa856bbff49a4',
    'DejaVuSansMono-Bold.ttf': '2964f6dac8e6e9d71613928340f17bf868e9ea51692cca333c79e74962f02233',
  };
  for (const [file, expectedSha] of Object.entries(expectedDejaVu)) {
    const buf = await fs.readFile(path.join(fontsDir, file));
    assert.equal(createHash('sha256').update(buf).digest('hex'), expectedSha);
  }

  // Liberation Sans Italic & BoldItalic are verified 2.1.5 under SIL OFL 1.1 with unchanged line metrics
  for (const [file, style] of [
    ['LiberationSans-Italic.ttf', 'Italic'],
    ['LiberationSans-BoldItalic.ttf', 'Bold Italic'],
  ]) {
    const buf = await fs.readFile(path.join(fontsDir, file));
    const meta = readTtfMetadata(buf);
    assert.equal(meta.names[1], 'Liberation Sans');
    assert.equal(meta.names[2], style);
    assert.equal(meta.names[5], 'Version 2.1.5');
    assert.match(meta.names[13], /SIL Open Font License, Version 1\.1/);
    assert.equal(meta.names[14], 'http://scripts.sil.org/OFL');
    assert.equal(meta.unitsPerEm, 2048);
    assert.equal(meta.ascender, 1854);
    assert.equal(meta.descender, -434);
    assert.equal(meta.lineGap, 67);
  }

  // License files are bundled cleanly and GPL-2.txt is removed
  assert.equal(existsSync(path.join(fontsDir, 'GPL-2.txt')), false);
  const oflText = await fs.readFile(path.join(fontsDir, 'OFL-1.1.txt'), 'utf8');
  assert.match(oflText, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(oflText, /Digitized data copyright \(c\) 2010 Google Corporation/);
  assert.match(oflText, /Copyright \(c\) 2012 Red Hat, Inc\./);

  const noticesText = await fs.readFile(path.join(fontsDir, 'THIRD_PARTY_FONT_LICENSES.txt'), 'utf8');
  assert.match(noticesText, /Arev Fonts Copyright/);
  assert.match(noticesText, /Bitstream Vera Fonts License/);
  assert.match(noticesText, /LIBERATION FONTS \(Version 2\.1\.5\)/);
  assert.match(noticesText, /SIL OPEN FONT LICENSE Version 1\.1/);
});

test('PDF renderer embeds Liberation Sans 2.1.5 italic/bold-italic and renders Unicode italic text without regression', async () => {
  const product = {
    id: 'font-test-1',
    projectId: 'proj-font',
    title: 'Uji Font Italic & Unicode',
    type: 'checklist',
    createdAt: 1,
    content: [
      '# Daftar Periksa Harian',
      '',
      'Paragraf ini memuat *teks miring dengan tanda kutip “konsisten” — langkah → sukses €50* dan ***penekanan tebal miring ‘akurat’ & élan***.',
      '',
      '- [ ] Verifikasi catatan *italic singkat* dengan simbol • dan ✓',
      '- [x] Konfirmasi hasil ***bold-italic Indonesia***',
    ].join('\n'),
  };

  const result = await generateProductPdf({
    product,
    brandName: 'Brand Uji',
    niche: 'Produktivitas',
  });

  assert.equal(result.bytes.slice(0, 4).toString(), '37,80,68,70');
  assert.ok(result.pageCount >= 1);
  const rawPdf = extractPdfAsciiAndStreams(result.bytes);
  assert.match(rawPdf, /LiberationSans/);
  assert.match(rawPdf, /DejaVuSans/);
});
