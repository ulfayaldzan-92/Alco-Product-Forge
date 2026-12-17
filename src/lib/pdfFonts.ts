/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { jsPDF } from 'jspdf';

interface FontAssetSpec {
  file: string;
  vfsName: string;
  family: string;
  style: 'normal' | 'bold' | 'italic' | 'bolditalic';
}

const FONT_SPECS: FontAssetSpec[] = [
  {
    file: 'DejaVuSans.ttf',
    vfsName: 'DejaVuSans.ttf',
    family: 'DejaVuSans',
    style: 'normal',
  },
  {
    file: 'DejaVuSans-Bold.ttf',
    vfsName: 'DejaVuSans-Bold.ttf',
    family: 'DejaVuSans',
    style: 'bold',
  },
  {
    file: 'DejaVuSansMono.ttf',
    vfsName: 'DejaVuSansMono.ttf',
    family: 'DejaVuSansMono',
    style: 'normal',
  },
  {
    file: 'DejaVuSansMono-Bold.ttf',
    vfsName: 'DejaVuSansMono-Bold.ttf',
    family: 'DejaVuSansMono',
    style: 'bold',
  },
  {
    file: 'LiberationSans-Italic.ttf',
    vfsName: 'LiberationSans-Italic.ttf',
    family: 'LiberationSans',
    style: 'italic',
  },
  {
    file: 'LiberationSans-BoldItalic.ttf',
    vfsName: 'LiberationSans-BoldItalic.ttf',
    family: 'LiberationSans',
    style: 'bolditalic',
  },
];

const cachedFontBase64 = new Map<string, string>();
const LORA_SPECS: FontAssetSpec[] = [
  { file: 'Lora-Regular.ttf', vfsName: 'Lora-Regular.ttf', family: 'Lora', style: 'normal' },
  { file: 'Lora-Bold.ttf', vfsName: 'Lora-Bold.ttf', family: 'Lora', style: 'bold' },
  { file: 'Lora-Italic.ttf', vfsName: 'Lora-Italic.ttf', family: 'Lora', style: 'italic' },
  { file: 'Lora-BoldItalic.ttf', vfsName: 'Lora-BoldItalic.ttf', family: 'Lora', style: 'bolditalic' },
];
let preloadPromise: Promise<void> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function loadFontBase64(fileName: string): Promise<string> {
  const existing = cachedFontBase64.get(fileName);
  if (existing) return existing;

  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    const fsModuleName = 'node:fs/promises';
    const pathModuleName = 'node:path';
    const fs = await import(/* @vite-ignore */ fsModuleName);
    const path = await import(/* @vite-ignore */ pathModuleName);
    const fontPath = path.resolve(process.cwd(), 'public', 'fonts', fileName);
    const buf = await fs.readFile(fontPath);
    const base64 = buf.toString('base64');
    cachedFontBase64.set(fileName, base64);
    return base64;
  }

  const candidateUrls = [`/fonts/${fileName}`, `./fonts/${fileName}`];
  let lastError: unknown;
  for (const url of candidateUrls) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }
      const buffer = await response.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      cachedFontBase64.set(fileName, base64);
      return base64;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Gagal memuat font PDF ${fileName}`);
}

export async function ensurePdfFontsLoaded(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all(FONT_SPECS.map((spec) => loadFontBase64(spec.file)))
      .then(() => undefined)
      .catch((err) => {
        preloadPromise = null;
        throw err;
      });
  }
  return preloadPromise;
}

export function registerPdfFonts(pdf: jsPDF): boolean {
  let registered = true;
  for (const spec of FONT_SPECS) {
    const base64 = cachedFontBase64.get(spec.file);
    if (!base64) {
      registered = false;
      continue;
    }
    pdf.addFileToVFS(spec.vfsName, base64);
    pdf.addFont(spec.vfsName, spec.family, spec.style);
  }
  if (registered) {
    pdf.setFont('DejaVuSans', 'normal');
  }
  return registered;
}

export async function registerPdfEditorialFonts(pdf: jsPDF): Promise<void> {
  const fonts = await Promise.all(LORA_SPECS.map((spec) => loadFontBase64(spec.file)));
  LORA_SPECS.forEach((spec, index) => {
    pdf.addFileToVFS(spec.vfsName, fonts[index]);
    pdf.addFont(spec.vfsName, spec.family, spec.style);
  });
}

export function applyPdfFontStyle(
  pdf: jsPDF,
  fontsReady: boolean,
  opts: { bold?: boolean; italic?: boolean; mono?: boolean; serif?: boolean }
): void {
  if (opts.serif && !opts.mono) {
    pdf.setFont('Lora', opts.italic ? (opts.bold ? 'bolditalic' : 'italic') : (opts.bold ? 'bold' : 'normal'));
    return;
  }
  if (!fontsReady) {
    const base = opts.mono ? 'courier' : 'helvetica';
    const style =
      opts.bold && opts.italic
        ? 'bolditalic'
        : opts.bold
        ? 'bold'
        : opts.italic
        ? 'italic'
        : 'normal';
    pdf.setFont(base, style);
    return;
  }

  if (opts.mono) {
    pdf.setFont('DejaVuSansMono', opts.bold ? 'bold' : 'normal');
    return;
  }

  if (opts.italic) {
    pdf.setFont('LiberationSans', opts.bold ? 'bolditalic' : 'italic');
    return;
  }

  pdf.setFont('DejaVuSans', opts.bold ? 'bold' : 'normal');
}

const PDF_EMOJI_FALLBACKS: Array<[RegExp, string]> = [
  [/✅/g, '✓'],
  [/☑/g, '☑'],
  [/☐/g, '☐'],
  [/❌/g, '✗'],
  [/⚠️?/g, '[!]'],
  [/👉/g, '→'],
  [/📌|💡|🔥|🎯|✨|📝|📋/g, '•'],
  [/\u00A0/g, ' '],
  [/\uFE0F/g, ''],
];

export function sanitizeTextForPdf(text: string): string {
  let out = text || '';
  for (const [pattern, replacement] of PDF_EMOJI_FALLBACKS) {
    out = out.replace(pattern, replacement);
  }
  // Strip astral surrogate pairs (SMP emoji not supported by BMP TrueType tables)
  out = out.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '');
  return out;
}
