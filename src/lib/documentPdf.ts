/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Product } from '../types';
import {
  inlinesToPlainText,
  parseDocument,
  sanitizeExportFilename,
  sanitizeImageUrl,
  type DocumentBlock,
  type InlineNode,
  type ListItemNode,
} from './documentIr';
import { getPdfLayoutProfile, MOBILE_PAGE_MM, PDF_TYPOGRAPHY, type PdfEditorialFormat, type ProductLayoutProfile } from './documentLayout';
import {
  applyPdfFontStyle,
  registerPdfEditorialFonts,
  ensurePdfFontsLoaded,
  registerPdfFonts,
  sanitizeTextForPdf,
} from './pdfFonts';

export interface PdfExportOptions {
  product: Product;
  brandName: string;
  niche?: string;
  watermark?: string;
  format?: PdfEditorialFormat;
}

export interface PdfBuildResult {
  pdf: jsPDF;
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  tocEntriesCount: number;
}

interface InlineRunToken {
  text: string;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  strike: boolean;
  link: boolean;
  serif?: boolean;
  isWhitespace: boolean;
  isBreak?: boolean;
}

interface WrappedRunLine {
  tokens: InlineRunToken[];
  height: number;
  wrapped?: boolean;
}

interface RenderedTocItem {
  text: string;
  depth: number;
  pageNumber: number;
}

interface ColorRgb {
  r: number;
  g: number;
  b: number;
}

const COLORS = {
  ink: { r: 28, g: 25, b: 23 } as ColorRgb,
  muted: { r: 100, g: 94, b: 86 } as ColorRgb,
  subtle: { r: 148, g: 142, b: 134 } as ColorRgb,
  accent: { r: 161, g: 112, b: 54 } as ColorRgb,
  accentSoft: { r: 247, g: 242, b: 235 } as ColorRgb,
  border: { r: 214, g: 208, b: 199 } as ColorRgb,
  surface: { r: 248, g: 246, b: 242 } as ColorRgb,
  white: { r: 255, g: 255, b: 255 } as ColorRgb,
  codeBg: { r: 243, g: 244, b: 246 } as ColorRgb,
  link: { r: 29, g: 78, b: 216 } as ColorRgb,
};

function setTextColor(pdf: jsPDF, c: ColorRgb) {
  pdf.setTextColor(c.r, c.g, c.b);
}

function setDrawColor(pdf: jsPDF, c: ColorRgb) {
  pdf.setDrawColor(c.r, c.g, c.b);
}

function setFillColor(pdf: jsPDF, c: ColorRgb) {
  pdf.setFillColor(c.r, c.g, c.b);
}

function ptToMm(pt: number): number {
  return pt * 0.352778;
}

function normalizeHeading(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isTextLabel(inlines: InlineNode[]): boolean {
  return inlines.every((node) => node.type === 'text' ||
    ((node.type === 'strong' || node.type === 'emphasis') && isTextLabel(node.children)));
}

function chapterIdentity(text: string): string | undefined {
  const match = normalizeHeading(text).match(/^bab (\d+)\s*:\s*(.+)$/);
  return match && match[2] ? `${match[1]}:${match[2]}` : undefined;
}

function selectEbookBody(blocks: DocumentBlock[], title: string): DocumentBlock[] {
  return blocks.filter((block, index) => {
    if (block.type !== 'heading' || !isTextLabel(block.inlines)) return true;
    if (index === 0 && block.depth === 1 && normalizeHeading(block.plainText) === normalizeHeading(title)) {
      return false;
    }

    const previous = blocks[index - 1];
    if (previous?.type !== 'heading' || previous.depth !== 2) return true;
    // Only the first block of a chapter can repeat its generated H2.
    // Preserve runs of three or more headings because their roles are unclear.
    const identity = chapterIdentity(previous.plainText);
    const earlier = blocks[index - 2];
    const next = blocks[index + 1];
    return !identity || chapterIdentity(block.plainText) !== identity ||
      (earlier?.type === 'heading' && chapterIdentity(earlier.plainText) === identity) ||
      (next?.type === 'heading' && chapterIdentity(next.plainText) === identity);
  });
}

function removeStaticNavigation(blocks: DocumentBlock[]): DocumentBlock[] {
  const navIndex = blocks.findIndex((block) => block.type === 'heading' && block.depth === 2 &&
    isTextLabel(block.inlines) && /^(daftar isi|table of contents)$/.test(normalizeHeading(block.plainText)));
  const list = blocks[navIndex + 1];
  if (navIndex < 0 || list?.type !== 'list' || !list.items.length) return blocks;

  const targets = blocks.slice(navIndex + 2).flatMap((block) =>
    block.type === 'heading' && block.depth === 2 ? [normalizeHeading(block.plainText)] : []);
  let previousTarget = -1;
  for (const item of list.items) {
    const [label] = item.children;
    if (item.checked !== null || item.children.length !== 1 ||
        label?.type !== 'paragraph' || !isTextLabel(label.inlines)) return blocks;
    const text = normalizeHeading(inlinesToPlainText(label.inlines));
    const target = targets.indexOf(text);
    if (target <= previousTarget || target !== targets.lastIndexOf(text)) return blocks;
    previousTarget = target;
  }

  return [...blocks.slice(0, navIndex), ...blocks.slice(navIndex + 2)];
}

function flattenInlinesToTokens(
  inlines: InlineNode[],
  style: { bold: boolean; italic: boolean; mono: boolean; strike: boolean; link: boolean; serif?: boolean }
): InlineRunToken[] {
  const out: InlineRunToken[] = [];

  for (const node of inlines) {
    switch (node.type) {
      case 'text': {
        const clean = sanitizeTextForPdf(node.value);
        const parts = clean.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            out.push({
              text: part.includes('\n') ? ' ' : part,
              ...style,
              isWhitespace: true,
            });
          } else {
            out.push({
              text: part,
              ...style,
              isWhitespace: false,
            });
          }
        }
        break;
      }
      case 'inlineCode': {
        const clean = sanitizeTextForPdf(node.value);
        const parts = clean.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          out.push({
            text: part,
            ...style,
            mono: true,
            isWhitespace: /^\s+$/.test(part),
          });
        }
        break;
      }
      case 'strong':
        out.push(...flattenInlinesToTokens(node.children, { ...style, bold: true }));
        break;
      case 'emphasis':
        out.push(...flattenInlinesToTokens(node.children, { ...style, italic: true }));
        break;
      case 'delete':
        out.push(...flattenInlinesToTokens(node.children, { ...style, strike: true }));
        break;
      case 'link':
        out.push(
          ...flattenInlinesToTokens(node.children, {
            ...style,
            link: node.safe,
          })
        );
        break;
      case 'image':
        if (node.alt) {
          out.push({
            text: `[${sanitizeTextForPdf(node.alt)}]`,
            ...style,
            italic: true,
            isWhitespace: false,
          });
        }
        break;
      case 'break':
        out.push({
          text: '',
          ...style,
          isWhitespace: false,
          isBreak: true,
        });
        break;
    }
  }

  return out;
}

function splitWordToFit(
  pdf: jsPDF,
  fontsReady: boolean,
  token: InlineRunToken,
  maxWidthMm: number
): InlineRunToken[] {
  applyPdfFontStyle(pdf, fontsReady, token);
  if (pdf.getTextWidth(token.text) <= maxWidthMm) {
    return [token];
  }
  const chunks: InlineRunToken[] = [];
  let current = '';
  for (const ch of token.text) {
    const next = current + ch;
    if (current && pdf.getTextWidth(next) > maxWidthMm) {
      chunks.push({ ...token, text: current });
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) {
    chunks.push({ ...token, text: current });
  }
  return chunks;
}

function wrapInlineNodes(
  pdf: jsPDF,
  fontsReady: boolean,
  inlines: InlineNode[],
  maxWidthMm: number,
  fontSizePt: number,
  lineHeightMultiplier: number,
  baseStyle: { bold?: boolean; italic?: boolean; serif?: boolean } = {},
  justifyBody = false
): WrappedRunLine[] {
  const rawTokens = flattenInlinesToTokens(inlines, {
    bold: Boolean(baseStyle.bold),
    serif: baseStyle.serif,
    italic: Boolean(baseStyle.italic),
    mono: false,
    strike: false,
    link: false,
  });

  const lineHeightMm = ptToMm(fontSizePt) * lineHeightMultiplier;
  pdf.setFontSize(fontSizePt);

  const lines: WrappedRunLine[] = [];
  let currentTokens: InlineRunToken[] = [];
  let currentWidth = 0;

  const pushCurrentLine = (wrapped = false) => {
    while (currentTokens.length > 0 && currentTokens[currentTokens.length - 1].isWhitespace) {
      currentTokens.pop();
    }
    lines.push({ tokens: currentTokens, height: lineHeightMm, wrapped });
    currentTokens = [];
    currentWidth = 0;
  };

  const measureToken = (token: InlineRunToken) => {
    applyPdfFontStyle(pdf, fontsReady, token);
    return pdf.getTextWidth(token.text) + (token.mono && !token.isWhitespace ? 1.2 : 0);
  };

  for (let index = 0; index < rawTokens.length;) {
    const first = rawTokens[index++];
    if (first.isBreak) {
      pushCurrentLine();
      continue;
    }

    if (first.isWhitespace) {
      if (currentTokens.length > 0) {
        currentTokens.push(first);
        currentWidth += measureToken(first);
      }
      continue;
    }

    // Source whitespace and hard breaks separate words. Style changes only
    // create separate drawing runs inside the same word.
    const word = [first];
    while (index < rawTokens.length && !rawTokens[index].isWhitespace && !rawTokens[index].isBreak) {
      word.push(rawTokens[index++]);
    }
    const wordWidth = word.reduce((width, token) => width + measureToken(token), 0);
    if (currentTokens.length > 0 && currentWidth + wordWidth > maxWidthMm) {
      pushCurrentLine(true);
    }
    if (wordWidth <= maxWidthMm) {
      currentTokens.push(...word);
      currentWidth += wordWidth;
      continue;
    }

    // Overlong words still split. Keep a separate punctuation suffix with
    // the final chunk of the preceding run.
    let suffixStart = word.length;
    while (suffixStart > 1 && /^[).,;:?!]+$/.test(word[suffixStart - 1].text)) suffixStart--;
    const suffix = word.slice(suffixStart);
    const suffixWidth = suffix.reduce((width, token) => width + measureToken(token), 0);
    for (const [partIndex, part] of word.slice(0, suffixStart).entries()) {
      const reserve = partIndex === suffixStart - 1 ? suffixWidth : 0;
      const pieces = splitWordToFit(pdf, fontsReady, part, Math.max(12, maxWidthMm - reserve -
        (justifyBody && part.mono ? 1.2 : 0)));
      for (const [pieceIndex, token] of pieces.entries()) {
        const tokenWidth = measureToken(token);
        const tailWidth = pieceIndex === pieces.length - 1 ? reserve : 0;
        if (currentTokens.length > 0 && currentWidth + tokenWidth + tailWidth > maxWidthMm) {
          pushCurrentLine(true);
        }
        currentTokens.push(token);
        currentWidth += tokenWidth;
      }
    }
    currentTokens.push(...suffix);
    currentWidth += suffixWidth;
  }

  if (currentTokens.length > 0 || lines.length === 0) {
    pushCurrentLine();
  }

  return lines;
}

function drawWrappedLines(
  pdf: jsPDF,
  fontsReady: boolean,
  lines: WrappedRunLine[],
  x: number,
  y: number,
  fontSizePt: number,
  color: ColorRgb,
  justification?: { width: number; maximumSpaceExpansion: number; minimumFillForPartialJustify: number }
): number {
  pdf.setFontSize(fontSizePt);
  let cursorY = y;

  for (const line of lines) {
    let gapExpansion = 0;
    if (justification && line.wrapped) {
      const { width: justifyWidth, maximumSpaceExpansion, minimumFillForPartialJustify } = justification;
      let lineWidth = 0;
      let gapWidth = 0;
      for (const token of line.tokens) {
        applyPdfFontStyle(pdf, fontsReady, token);
        const width = pdf.getTextWidth(token.text);
        lineWidth += width + (token.mono && !token.isWhitespace ? 1.2 : 0);
        if (token.isWhitespace && !token.mono) gapWidth += width;
      }
      const remaining = justifyWidth - lineWidth;
      // Nearly full lines can move toward the margin without exceeding the spacing cap.
      if (remaining > 0.05 && gapWidth > 0 &&
          (remaining <= gapWidth * maximumSpaceExpansion || lineWidth >= justifyWidth * minimumFillForPartialJustify)) {
        gapExpansion = Math.min(remaining / gapWidth, maximumSpaceExpansion);
      }
    }
    let cursorX = x;
    for (const token of line.tokens) {
      applyPdfFontStyle(pdf, fontsReady, token);
      const textWidth = pdf.getTextWidth(token.text);

      if (token.mono && !token.isWhitespace) {
        setFillColor(pdf, COLORS.codeBg);
        pdf.rect(cursorX, cursorY - ptToMm(fontSizePt) * 0.85, textWidth + 1.2, ptToMm(fontSizePt) * 1.05, 'F');
        setTextColor(pdf, COLORS.accent);
        pdf.text(token.text, cursorX + 0.6, cursorY);
        cursorX += textWidth + 1.2;
      } else {
        setTextColor(pdf, token.link ? COLORS.link : color);
        pdf.text(token.text, cursorX, cursorY);
        if (token.link && !token.isWhitespace) {
          setDrawColor(pdf, COLORS.link);
          pdf.setLineWidth(0.2);
          pdf.line(cursorX, cursorY + 0.6, cursorX + textWidth, cursorY + 0.6);
        }
        if (token.strike && !token.isWhitespace) {
          setDrawColor(pdf, color);
          pdf.setLineWidth(0.25);
          const strikeY = cursorY - ptToMm(fontSizePt) * 0.32;
          pdf.line(cursorX, strikeY, cursorX + textWidth, strikeY);
        }
        cursorX += textWidth;
        if (token.isWhitespace && !token.mono) cursorX += textWidth * gapExpansion;
      }
    }
    cursorY += line.height;
  }

  return cursorY;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function readImageDimensionsFromBytes(bytes: Uint8Array): { width: number; height: number; format: 'PNG' | 'JPEG' } | null {
  // PNG signature: 89 50 4E 47
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
    const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
    if (width > 0 && height > 0) {
      return { width: width >>> 0, height: height >>> 0, format: 'PNG' };
    }
  }
  // JPEG signature: FF D8
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        if (width > 0 && height > 0) {
          return { width, height, format: 'JPEG' };
        }
        break;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    return { width: 4, height: 3, format: 'JPEG' };
  }
  return null;
}

function decodeDataUrlImage(dataUrl: string): { dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number } | null {
  const safe = sanitizeImageUrl(dataUrl);
  if (!safe.safe) return null;
  const match = safe.url.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  try {
    const bytes = base64ToUint8Array(match[2]);
    const dims = readImageDimensionsFromBytes(bytes);
    if (!dims) {
      return {
        dataUrl: safe.url,
        format: match[1].toLowerCase() === 'png' ? 'PNG' : 'JPEG',
        width: 4,
        height: 3,
      };
    }
    return {
      dataUrl: safe.url,
      format: dims.format,
      width: dims.width,
      height: dims.height,
    };
  } catch {
    return null;
  }
}

export async function generateProductPdf({
  product,
  brandName,
  niche,
  watermark = '',
  format = 'a4',
}: PdfExportOptions): Promise<PdfBuildResult> {
  try {
    await ensurePdfFontsLoaded();
  } catch (error) {
    console.warn('Gagal memuat font PDF kustom. Ekspor akan menggunakan font bawaan jika font kustom belum siap.', error);
  }

  const profile: ProductLayoutProfile = getPdfLayoutProfile(product.type, format);
  const mobile = format === 'mobile';
  const pageFormat = mobile ? MOBILE_PAGE_MM : 'a4';
  const docModel = parseDocument(product.content, {
    fallbackTitle: product.title,
    productType: product.type,
  });

  const pdf = new jsPDF({
    orientation: profile.defaultOrientation,
    unit: 'mm',
    format: pageFormat,
    compress: true,
  });
  const fontsReady = registerPdfFonts(pdf);
  let editorialFontsReady = false;
  if (profile.typography?.headingFamily === 'Lora') {
    try {
      await registerPdfEditorialFonts(pdf);
      editorialFontsReady = true;
    } catch (error) {
      console.warn('Gagal memuat font heading Lora. PDF akan menggunakan font heading standar.', error);
    }
  }

  const displayTitle = sanitizeTextForPdf(product.title || docModel.title || 'Produk Digital');
  const bodyBlocks = product.type === 'ebook'
    ? selectEbookBody(docModel.blocks, product.title || docModel.title || 'Produk Digital')
    : docModel.blocks;
  const displayBrand = sanitizeTextForPdf((brandName || '').trim());
  const displayNiche = sanitizeTextForPdf((niche || '').trim());
  const userWatermark = sanitizeTextForPdf((watermark || '').trim());

  pdf.setProperties({
    title: displayTitle,
    subject: displayNiche || profile.label,
    author: displayBrand || undefined,
  });

  const typography = profile.typography ?? PDF_TYPOGRAPHY;
  const margin = profile.marginMm;
  const footerReserveMm = 14;
  const headerTopMm = mobile ? 8 : 12;
  const contentTopMm = mobile ? 18 : margin + 4;

  const getPageMetrics = () => {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    return {
      pageWidth,
      pageHeight,
      usableWidth: pageWidth - margin * 2,
      bottomLimit: pageHeight - margin - footerReserveMm + 4,
    };
  };

  let coverPageNumber: number | null = null;
  let tocPageNumber: number | null = null;
  const recordedToc: RenderedTocItem[] = [];

  const decodedCover = product.coverImage ? decodeDataUrlImage(product.coverImage) : null;
  const shouldDrawDedicatedCover =
    profile.hasDedicatedCover ||
    (profile.includeCoverOnlyWhenImagePresent && Boolean(decodedCover));

  const fitSingleLine = (text: string, maxWidth: number) => {
    if (pdf.getTextWidth(text) <= maxWidth) return text;
    let end = text.length;
    while (end > 0 && pdf.getTextWidth(text.slice(0, end) + '…') > maxWidth) end--;
    return text.slice(0, end) + '…';
  };

  const drawRunningHeader = () => {
    const { pageWidth } = getPageMetrics();
    applyPdfFontStyle(pdf, fontsReady, {});
    pdf.setFontSize(typography.supporting.footerPt);
    setTextColor(pdf, COLORS.subtle);
    const headerLeft = displayBrand ? `${displayBrand} · ${profile.label}` : profile.label;
    const available = pageWidth - margin * 2;
    if (mobile) {
      pdf.text(fitSingleLine(displayBrand || profile.label, available), margin, headerTopMm);
    } else {
      const half = (available - 6) / 2;
      pdf.text(fitSingleLine(headerLeft, half), margin, headerTopMm);
      pdf.text(fitSingleLine(displayTitle, half), pageWidth - margin, headerTopMm, { align: 'right' });
    }
    setDrawColor(pdf, COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.line(margin, headerTopMm + 2.5, pageWidth - margin, headerTopMm + 2.5);
  };

  let currentPageOrientation: 'portrait' | 'landscape' = profile.defaultOrientation;
  let y = contentTopMm;
  let pageHasBodyContent = false;

  const startNewPage = (orientation: 'portrait' | 'landscape' = 'portrait') => {
    pdf.addPage(pageFormat, orientation);
    currentPageOrientation = orientation;
    drawRunningHeader();
    y = contentTopMm;
    pageHasBodyContent = false;
  };

  const ensureSpace = (neededMm: number) => {
    const { bottomLimit } = getPageMetrics();
    if (y + neededMm > bottomLimit && pageHasBodyContent) {
      startNewPage(currentPageOrientation);
    }
  };

  // 1. Dedicated Cover (only when appropriate for ProductType or explicit coverImage)
  if (shouldDrawDedicatedCover) {
    coverPageNumber = 1;
    const { pageWidth, pageHeight } = getPageMetrics();

    if (decodedCover) {
      // Cream editorial cover with proportional centered cover graphic (no image stretching!)
      setFillColor(pdf, COLORS.surface);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      const maxImgW = pageWidth - margin * 2;
      const maxImgH = pageHeight * (mobile ? 0.32 : 0.56);
      const aspect = decodedCover.width / decodedCover.height;
      let drawW = maxImgW;
      let drawH = drawW / aspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * aspect;
      }
      const imgX = (pageWidth - drawW) / 2;
      const imgY = mobile ? 14 : 26;

      try {
        pdf.addImage(decodedCover.dataUrl, decodedCover.format, imgX, imgY, drawW, drawH, undefined, 'FAST');
      } catch {
        // Ignore broken image gracefully
      }

      const titleAreaY = imgY + drawH + (mobile ? 10 : 16);
      setFillColor(pdf, COLORS.accent);
      pdf.rect(margin, titleAreaY - 5, 24, 1.2, 'F');

      applyPdfFontStyle(pdf, fontsReady, { bold: true, serif: editorialFontsReady });
      pdf.setFontSize(typography.cover.imageTitlePt);
      setTextColor(pdf, COLORS.ink);
      const titleLines = pdf.splitTextToSize(displayTitle, pageWidth - margin * 2);
      pdf.text(titleLines, margin, titleAreaY + 4);

      const afterTitleY = titleAreaY + 4 + titleLines.length * typography.cover.imageTitleLineMm;
      if (displayNiche) {
        applyPdfFontStyle(pdf, fontsReady, {});
        pdf.setFontSize(typography.cover.imageNichePt);
        setTextColor(pdf, COLORS.muted);
        const nicheLines = pdf.splitTextToSize(displayNiche, pageWidth - margin * 2);
        pdf.text(nicheLines, margin, afterTitleY + 2);
      }

      if (displayBrand) {
        applyPdfFontStyle(pdf, fontsReady, { bold: true });
        pdf.setFontSize(typography.supporting.coverBadgePt);
        setTextColor(pdf, COLORS.accent);
        pdf.text(displayBrand.toUpperCase(), margin, pageHeight - 22);
      }
    } else {
      // Typographic editorial cover without fake ALCO footer
      setFillColor(pdf, COLORS.surface);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      setFillColor(pdf, COLORS.accent);
      pdf.rect(margin, margin, 4, pageHeight - margin * 2, 'F');

      const textX = margin + 12;
      const textMaxW = pageWidth - textX - margin;

      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.supporting.coverBadgePt);
      setTextColor(pdf, COLORS.accent);
      pdf.text(profile.label.toUpperCase(), textX, margin + 20);

      applyPdfFontStyle(pdf, fontsReady, { bold: true, serif: editorialFontsReady });
      pdf.setFontSize(typography.cover.textTitlePt);
      setTextColor(pdf, COLORS.ink);
      const titleLines = pdf.splitTextToSize(displayTitle, textMaxW);
      pdf.text(titleLines, textX, margin + 40);

      const belowTitleY = margin + 40 + titleLines.length * typography.cover.textTitleLineMm;
      if (displayNiche) {
        applyPdfFontStyle(pdf, fontsReady, {});
        pdf.setFontSize(typography.cover.textNichePt);
        setTextColor(pdf, COLORS.muted);
        const nicheLines = pdf.splitTextToSize(displayNiche, textMaxW);
        pdf.text(nicheLines, textX, belowTitleY + 6);
      }

      if (displayBrand) {
        applyPdfFontStyle(pdf, fontsReady, { bold: true });
        pdf.setFontSize(typography.supporting.coverBrandPt);
        setTextColor(pdf, COLORS.ink);
        pdf.text(displayBrand, textX, pageHeight - margin - 14);
      }
    }

    // Reserve TOC page if applicable
    const h2Count = bodyBlocks.filter((b) => b.type === 'heading' && b.depth === 2).length;
    if (profile.hasTableOfContents && h2Count >= 2) {
      pdf.addPage(pageFormat, 'portrait');
      tocPageNumber = pdf.getCurrentPageInfo().pageNumber;
      drawRunningHeader();
    }

    startNewPage('portrait');
  } else {
    // Compact editorial title header right on Page 1
    drawRunningHeader();
    const { usableWidth } = getPageMetrics();

    applyPdfFontStyle(pdf, fontsReady, { bold: true });
    pdf.setFontSize(typography.supporting.compactBadgePt);
    setTextColor(pdf, COLORS.accent);
    const metaBadge = displayBrand
      ? `${profile.label.toUpperCase()} · ${displayBrand.toUpperCase()}`
      : profile.label.toUpperCase();
    pdf.text(metaBadge, margin, y + 2);
    y += typography.supporting.compactBadgeAfterMm;

    applyPdfFontStyle(pdf, fontsReady, { bold: true });
    pdf.setFontSize(typography.supporting.compactTitlePt);
    setTextColor(pdf, COLORS.ink);
    const headerTitleLines = pdf.splitTextToSize(displayTitle, usableWidth);
    pdf.text(headerTitleLines, margin, y);
    y += headerTitleLines.length * typography.supporting.compactTitleLineMm + typography.supporting.compactGapMm;

    if (displayNiche && (product.type === 'sop' || product.type === 'lead-magnet')) {
      applyPdfFontStyle(pdf, fontsReady, {});
      pdf.setFontSize(typography.supporting.compactNichePt);
      setTextColor(pdf, COLORS.muted);
      const nicheLines = pdf.splitTextToSize(displayNiche, usableWidth);
      pdf.text(nicheLines, margin, y);
      y += nicheLines.length * typography.supporting.compactNicheLineMm + typography.supporting.compactGapMm;
    }

    setDrawColor(pdf, COLORS.accent);
    pdf.setLineWidth(0.7);
    pdf.line(margin, y, margin + 28, y);
    setDrawColor(pdf, COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.line(margin + 28, y, margin + usableWidth, y);
    y += typography.supporting.compactAfterMm;
    pageHasBodyContent = true;
  }

  // Helper to estimate height of a block's top slice (for heading keep-with-next)
  const estimateFollowHeight = (nextBlock: DocumentBlock | undefined): number => {
    if (!nextBlock) return 0;
    if (nextBlock.type === 'heading') return typography.heading.keepWithNextMm.heading;
    if (nextBlock.type === 'table') return typography.heading.keepWithNextMm.table;
    if (nextBlock.type === 'code') return typography.heading.keepWithNextMm.code;
    return typography.heading.keepWithNextMm.body;
  };

  // Helper to render lists recursively
  const renderListBlock = (
    items: ListItemNode[],
    ordered: boolean,
    startNumber: number,
    nestingLevel: number
  ) => {
    const indentMm = Math.min(nestingLevel * typography.list.nestingMm, Math.max(0, getPageMetrics().usableWidth - 45));
    const markerWidthMm = ordered ? typography.list.orderedMarkerMm : typography.list.bulletMarkerMm;

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const { usableWidth, bottomLimit } = getPageMetrics();
      const textX = margin + indentMm + markerWidthMm;
      const textWidth = usableWidth - indentMm - markerWidthMm;

      // Measure first paragraph for orphan/split prevention
      const firstChild = item.children[0];
      let firstPreviewHeight = 7;
      if (firstChild?.type === 'paragraph') {
        const previewLines = wrapInlineNodes(
          pdf,
          fontsReady,
          firstChild.inlines,
          textWidth,
          profile.bodyFontSizePt,
          profile.lineHeightMultiplier
        );
        firstPreviewHeight = Math.min(2, previewLines.length) * ptToMm(profile.bodyFontSizePt) * profile.lineHeightMultiplier;
      }

      if (y + firstPreviewHeight > bottomLimit && pageHasBodyContent) {
        startNewPage(currentPageOrientation);
      }

      const markerX = margin + indentMm;
      const baselineY = y;

      if (item.checked !== null) {
        // Draw crisp vector checkbox for printing
        const boxSize = 3.5;
        const boxY = baselineY - boxSize + 0.5;
        setDrawColor(pdf, COLORS.ink);
        pdf.setLineWidth(0.35);
        setFillColor(pdf, item.checked ? COLORS.accent : COLORS.white);
        pdf.rect(markerX, boxY, boxSize, boxSize, item.checked ? 'FD' : 'S');
        if (item.checked) {
          setDrawColor(pdf, COLORS.white);
          pdf.setLineWidth(0.45);
          pdf.line(markerX + 0.7, boxY + 1.8, markerX + 1.45, boxY + 2.65);
          pdf.line(markerX + 1.45, boxY + 2.65, markerX + 2.85, boxY + 0.85);
        }
      } else {
        applyPdfFontStyle(pdf, fontsReady, { bold: ordered });
        pdf.setFontSize(profile.bodyFontSizePt);
        setTextColor(pdf, COLORS.accent);
        const marker = ordered
          ? `${startNumber + idx}.`
          : nestingLevel === 0
          ? '•'
          : nestingLevel === 1
          ? '◦'
          : '▪';
        pdf.text(marker, markerX + (ordered ? 0 : 1.2), baselineY);
      }

      // Render children inside list item at indented X
      for (let cIdx = 0; cIdx < item.children.length; cIdx++) {
        const child = item.children[cIdx];
        if (child.type === 'paragraph') {
          const lines = wrapInlineNodes(
            pdf,
            fontsReady,
            child.inlines,
            textWidth,
            profile.bodyFontSizePt,
            profile.lineHeightMultiplier
          );
          for (const line of lines) {
            const { bottomLimit: currBottom } = getPageMetrics();
            if (y + line.height > currBottom && pageHasBodyContent) {
              startNewPage(currentPageOrientation);
            }
            y = drawWrappedLines(
              pdf,
              fontsReady,
              [line],
              textX,
              y,
              profile.bodyFontSizePt,
              COLORS.ink
            );
            pageHasBodyContent = true;
          }
          y += typography.list.paragraphGapMm;
        } else if (child.type === 'list') {
          y += typography.list.nestedGapMm;
          renderListBlock(child.items, child.ordered, child.start, nestingLevel + 1);
        } else if (child.type === 'answer_space') {
          renderAnswerSpace(child.label, child.lines, textX, textWidth);
        } else {
          renderSingleBlock(child, undefined, false);
        }
      }

      y += profile.inkLightChecklist ? typography.list.checklistItemGapMm : typography.list.itemGapMm;
    }
  };

  const renderAnswerSpace = (
    label: string | undefined,
    lineCount: number,
    startX = margin,
    boxWidth?: number
  ) => {
    const { usableWidth, bottomLimit } = getPageMetrics();
    const width = boxWidth ?? usableWidth;
    const clampedLines = Math.min(10, Math.max(1, lineCount));
    const lineGapMm = typography.worksheet.lineGapMm;
    const labelHeight = label ? 6.5 : 0;
    const totalHeight = labelHeight + clampedLines * lineGapMm + 4;

    if (profile.avoidSplitShortExerciseBlocks && totalHeight < 75 && y + totalHeight > bottomLimit && pageHasBodyContent) {
      startNewPage(currentPageOrientation);
    }

    if (label) {
      ensureSpace(typography.worksheet.labelMinimumSpaceMm);
      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.worksheet.labelPt);
      setTextColor(pdf, COLORS.ink);
      const labelLines = pdf.splitTextToSize(sanitizeTextForPdf(label), width);
      pdf.text(labelLines, startX, y);
      y += labelLines.length * typography.worksheet.labelLineMm + typography.worksheet.labelAfterMm;
      pageHasBodyContent = true;
    }

    for (let i = 0; i < clampedLines; i++) {
      const { bottomLimit: currBottom } = getPageMetrics();
      if (y + lineGapMm > currBottom && pageHasBodyContent) {
        startNewPage(currentPageOrientation);
      }
      y += lineGapMm - typography.worksheet.lineBottomMm;
      setDrawColor(pdf, COLORS.border);
      pdf.setLineWidth(0.3);
      pdf.line(startX, y, startX + width, y);
      y += typography.worksheet.lineBottomMm;
      pageHasBodyContent = true;
    }
    y += typography.worksheet.afterMm;
  };

  const renderCodeBlock = (block: Extract<DocumentBlock, { type: 'code' }>) => {
    const { usableWidth, bottomLimit } = getPageMetrics();
    const codeFontPt = typography.code.sizePt;
    const lineHeight = typography.code.lineMm;
    const padX = 4;
    const maxCodeTextWidth = usableWidth - padX * 2;

    if (block.isPromptBlock || profile.highlightPromptBlocks) {
      ensureSpace(18);
      setFillColor(pdf, COLORS.accentSoft);
      setDrawColor(pdf, COLORS.border);
      pdf.setLineWidth(0.25);
      const headerHeight = 7;
      pdf.rect(margin, y - 4, usableWidth, headerHeight, 'FD');

      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.supporting.codeLabelPt);
      setTextColor(pdf, COLORS.accent);
      const headerTitle = sanitizeTextForPdf(block.promptTitle || 'Prompt Siap Salin');
      pdf.text(headerTitle, margin + 3, y + 0.5);

      if (block.variables && block.variables.length > 0) {
        applyPdfFontStyle(pdf, fontsReady, { mono: true });
        pdf.setFontSize(typography.supporting.codeVariablesPt);
        setTextColor(pdf, COLORS.muted);
        const varsLabel = `Variabel: ${block.variables.join(' ')}`;
        const maxVars = sanitizeTextForPdf(varsLabel).slice(0, 65);
        pdf.text(maxVars, margin + usableWidth - 3, y + 0.5, { align: 'right' });
      }
      y += headerHeight + 1;
      pageHasBodyContent = true;
    }

    applyPdfFontStyle(pdf, fontsReady, { mono: true });
    pdf.setFontSize(codeFontPt);

    const rawLines = sanitizeTextForPdf(block.value).split('\n');
    const wrappedCodeLines: string[] = [];
    for (const rawLine of rawLines) {
      if (rawLine === '') {
        wrappedCodeLines.push('');
        continue;
      }
      const split = pdf.splitTextToSize(rawLine, maxCodeTextWidth);
      wrappedCodeLines.push(...split);
    }

    // Stream lines cleanly across pages inside light-gray background segments
    let idx = 0;
    while (idx < wrappedCodeLines.length) {
      const { bottomLimit: currBottom } = getPageMetrics();
      const availableHeight = currBottom - y;
      const linesFit = Math.floor((availableHeight - 5) / lineHeight);
      if (linesFit < 2 && pageHasBodyContent) {
        startNewPage(currentPageOrientation);
        continue;
      }
      const sliceCount = Math.max(1, Math.min(wrappedCodeLines.length - idx, Math.max(1, linesFit)));
      const chunk = wrappedCodeLines.slice(idx, idx + sliceCount);
      const boxHeight = chunk.length * lineHeight + 5;

      setFillColor(pdf, COLORS.codeBg);
      setDrawColor(pdf, COLORS.border);
      pdf.setLineWidth(0.25);
      pdf.rect(margin, y - 3.5, usableWidth, boxHeight, 'FD');

      applyPdfFontStyle(pdf, fontsReady, { mono: true });
      pdf.setFontSize(codeFontPt);
      setTextColor(pdf, COLORS.ink);

      let innerY = y + 0.5;
      for (const line of chunk) {
        if (line) {
          pdf.text(line, margin + padX, innerY);
        }
        innerY += lineHeight;
      }

      y += boxHeight + typography.code.afterMm;
      pageHasBodyContent = true;
      idx += sliceCount;

      if (idx < wrappedCodeLines.length) {
        startNewPage(currentPageOrientation);
      }
    }
    y += typography.code.blockAfterMm;
  };

  let skippedFirstMatchingH1 = false;
  let chapterHeadingSeenCount = 0;

  const renderSingleBlock = (
    block: DocumentBlock,
    nextBlock: DocumentBlock | undefined,
    isTopLevel = true
  ) => {
    const { usableWidth, bottomLimit } = getPageMetrics();

    switch (block.type) {
      case 'heading': {
        const cleanHeading = sanitizeTextForPdf(block.plainText);
        // Avoid repeating document H1 right below the compact Page 1 header
        if (
          !shouldDrawDedicatedCover &&
          !skippedFirstMatchingH1 &&
          block.depth === 1 &&
          cleanHeading.toLowerCase() === displayTitle.toLowerCase()
        ) {
          skippedFirstMatchingH1 = true;
          return;
        }

        // Major section break for multi-chapter ebooks / mini-courses
        if (
          isTopLevel &&
          profile.pageBreakBeforeMajorSections &&
          block.depth === 2
        ) {
          chapterHeadingSeenCount++;
          if (chapterHeadingSeenCount > 1 && pageHasBodyContent) {
            startNewPage('portrait');
          }
        }

        const fontSizePt = typography.heading.sizePt[block.depth];
        const lines = wrapInlineNodes(
          pdf,
          fontsReady,
          block.inlines,
          usableWidth,
          fontSizePt,
          typography.heading.lineHeight,
          { bold: true, serif: editorialFontsReady && isTopLevel }
        );
        const headingHeight = lines.reduce((acc, l) => acc + l.height, 0);
        const minFollowMm = estimateFollowHeight(nextBlock);

        // Orphan heading prevention
        const before = y > contentTopMm + 1 ? (block.depth <= 2 ? typography.heading.majorBeforeMm : typography.heading.minorBeforeMm) : 0;
        const after = block.depth <= 2 ? typography.heading.majorAfterMm : typography.heading.minorAfterMm;
        if (y + before + headingHeight + after + minFollowMm > bottomLimit && pageHasBodyContent) {
          startNewPage(currentPageOrientation);
        }

        if (y > contentTopMm + 1) {
          y += block.depth <= 2 ? typography.heading.majorBeforeMm : typography.heading.minorBeforeMm;
        }

        if (isTopLevel && (block.depth === 2 || block.depth === 3)) {
          recordedToc.push({
            text: cleanHeading,
            depth: block.depth,
            pageNumber: pdf.getCurrentPageInfo().pageNumber,
          });
        }

        const headingColor = block.depth === 3 ? COLORS.accent : COLORS.ink;
        y = drawWrappedLines(pdf, fontsReady, lines, margin, y, fontSizePt, headingColor);

        if (block.depth <= 2) {
          setDrawColor(pdf, block.depth === 1 ? COLORS.accent : COLORS.border);
          pdf.setLineWidth(block.depth === 1 ? 0.5 : 0.25);
          pdf.line(margin, y - 1.5, margin + usableWidth, y - 1.5);
          y += typography.heading.majorAfterMm;
        } else {
          y += typography.heading.minorAfterMm;
        }
        pageHasBodyContent = true;
        break;
      }

      case 'paragraph': {
        const justifyBody = isTopLevel && typography.paragraph.alignment === 'justify';
        const lines = wrapInlineNodes(
          pdf,
          fontsReady,
          block.inlines,
          usableWidth,
          profile.bodyFontSizePt,
          profile.lineHeightMultiplier,
          {},
          justifyBody
        );
        for (const line of lines) {
          const { bottomLimit: currBottom } = getPageMetrics();
          if (y + line.height > currBottom && pageHasBodyContent) {
            startNewPage(currentPageOrientation);
          }
          y = drawWrappedLines(
            pdf,
            fontsReady,
            [line],
            margin,
            y,
            profile.bodyFontSizePt,
            COLORS.ink,
            justifyBody ? { ...typography.paragraph, width: usableWidth } : undefined
          );
          pageHasBodyContent = true;
        }
        y += typography.paragraph.afterMm;
        break;
      }

      case 'list': {
        renderListBlock(block.items, block.ordered, block.start, 0);
        y += typography.list.afterMm;
        break;
      }

      case 'table': {
        const colCount = block.headers.length;
        const shouldUseLandscape =
          isTopLevel &&
          profile.allowAutoLandscapeTables &&
          colCount >= 6 &&
          currentPageOrientation !== 'landscape';

        const prevOrientation = currentPageOrientation;
        if (shouldUseLandscape) {
          if (!pageHasBodyContent && pdf.getNumberOfPages() > 1) {
            pdf.deletePage(pdf.getNumberOfPages());
          }
          startNewPage('landscape');
        }

        const headRow = block.headers.map((cell) => sanitizeTextForPdf(inlinesToPlainText(cell).trim()));
        const bodyRows = block.rows.map((row) =>
          row.map((cell) => sanitizeTextForPdf(inlinesToPlainText(cell).trim()))
        );

        const isBlankTable = bodyRows.some((r) => r.every((cell) => cell === '' || /^[0-9]+$/.test(cell)));

        ensureSpace(24);
        const activeMetrics = getPageMetrics();

        const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
        block.align.forEach((align, idx) => {
          if (align) {
            columnStyles[idx] = { halign: align };
          }
        });

        // Mobile wide tables become vertical label/value records without discarding any cell.
        const stacked = mobile && colCount >= 3;
        const tableHeaders = stacked ? ['Field', 'Isi'] : headRow;
        const tableRows = stacked
          ? bodyRows.flatMap((row, rowIndex) => [
              [`#${rowIndex + 1}`, ''],
              ...headRow.map((label, index) => [label, row[index] ?? '']),
            ])
          : bodyRows;
        autoTable(pdf, {
          head: [tableHeaders],
          body: tableRows,
          startY: y,
          margin: {
            top: contentTopMm,
            right: margin,
            bottom: margin + footerReserveMm - 2,
            left: margin,
          },
          tableWidth: activeMetrics.usableWidth,
          theme: 'grid',
          showHead: profile.repeatTableHeaders ? 'everyPage' : 'firstPage',
          rowPageBreak: 'auto',
          styles: {
            font: fontsReady ? 'DejaVuSans' : 'helvetica',
            fontSize: colCount >= 6 ? typography.table.denseSizePt : typography.table.sizePt,
            textColor: [COLORS.ink.r, COLORS.ink.g, COLORS.ink.b],
            lineColor: [COLORS.border.r, COLORS.border.g, COLORS.border.b],
            lineWidth: 0.25,
            cellPadding: { top: typography.table.cellVerticalMm, right: typography.table.cellHorizontalMm, bottom: typography.table.cellVerticalMm, left: typography.table.cellHorizontalMm },
            minCellHeight: isBlankTable ? typography.table.blankRowMinMm : typography.table.rowMinMm,
            overflow: 'linebreak',
            valign: 'top',
          },
          headStyles: {
            font: fontsReady ? 'DejaVuSans' : 'helvetica',
            fontStyle: 'bold',
            fillColor: [COLORS.surface.r, COLORS.surface.g, COLORS.surface.b],
            textColor: [COLORS.ink.r, COLORS.ink.g, COLORS.ink.b],
            lineColor: [COLORS.border.r, COLORS.border.g, COLORS.border.b],
            lineWidth: 0.3,
          },
          alternateRowStyles: profile.inkLightChecklist
            ? { fillColor: [252, 251, 249] }
            : { fillColor: [250, 248, 244] },
          columnStyles: stacked ? { 0: { cellWidth: activeMetrics.usableWidth * 0.38, fontStyle: 'bold' }, 1: { cellWidth: activeMetrics.usableWidth * 0.62 } } : columnStyles,
          didDrawPage: () => {
            drawRunningHeader();
          },
        });

        const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
        y = (typeof finalY === 'number' ? finalY : y + 20) + typography.table.afterMm;
        pageHasBodyContent = true;

        if (shouldUseLandscape && nextBlock && prevOrientation === 'portrait') {
          startNewPage('portrait');
        }
        break;
      }

      case 'blockquote': {
        ensureSpace(typography.quote.minimumSpaceMm);
        const quoteX = margin + 4.5;
        const quoteWidth = usableWidth - 6;
        const startY = y;
        const startPage = pdf.getCurrentPageInfo().pageNumber;

        for (const child of block.children) {
          if (child.type === 'paragraph') {
            const lines = wrapInlineNodes(
              pdf,
              fontsReady,
              child.inlines,
              quoteWidth,
              profile.bodyFontSizePt - typography.quote.sizeReductionPt,
              profile.lineHeightMultiplier,
              { italic: true }
            );
            for (const line of lines) {
              const { bottomLimit: currBottom } = getPageMetrics();
              if (y + line.height > currBottom && pageHasBodyContent) {
                // Finish bar on previous page before breaking
                setDrawColor(pdf, COLORS.accent);
                pdf.setLineWidth(1.1);
                pdf.line(margin + 1, startY - 3, margin + 1, y - 1);
                startNewPage(currentPageOrientation);
              }
              y = drawWrappedLines(
                pdf,
                fontsReady,
                [line],
                quoteX,
                y,
                profile.bodyFontSizePt - typography.quote.sizeReductionPt,
                COLORS.muted
              );
              pageHasBodyContent = true;
            }
            y += typography.quote.paragraphGapMm;
          } else {
            renderSingleBlock(child, undefined, false);
          }
        }

        if (pdf.getCurrentPageInfo().pageNumber === startPage) {
          setDrawColor(pdf, COLORS.accent);
          pdf.setLineWidth(1.1);
          pdf.line(margin + 1, startY - 3, margin + 1, Math.max(startY, y - 2));
        }
        y += typography.quote.afterMm;
        break;
      }

      case 'code': {
        renderCodeBlock(block);
        break;
      }

      case 'answer_space': {
        renderAnswerSpace(block.label, block.lines);
        break;
      }

      case 'image': {
        const decoded = block.safe ? decodeDataUrlImage(block.url) : null;
        if (!decoded) {
          ensureSpace(10);
          applyPdfFontStyle(pdf, fontsReady, { italic: true });
          pdf.setFontSize(typography.supporting.missingImagePt);
          setTextColor(pdf, COLORS.muted);
          pdf.text(`[Ilustrasi: ${sanitizeTextForPdf(block.alt || 'Gambar')}]`, margin, y);
          y += typography.supporting.missingImageAfterMm;
          pageHasBodyContent = true;
          break;
        }

        const aspect = decoded.width / decoded.height;
        const maxW = Math.min(usableWidth, 145);
        const maxH = 95;
        let drawW = maxW;
        let drawH = drawW / aspect;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * aspect;
        }

        ensureSpace(drawH + 10);
        const imgX = margin + (usableWidth - drawW) / 2;
        try {
          pdf.addImage(decoded.dataUrl, decoded.format, imgX, y, drawW, drawH, undefined, 'FAST');
          y += drawH + typography.supporting.imageAfterMm;
          if (block.title || block.alt) {
            applyPdfFontStyle(pdf, fontsReady, { italic: true });
            pdf.setFontSize(typography.supporting.captionPt);
            setTextColor(pdf, COLORS.muted);
            pdf.text(sanitizeTextForPdf(block.title || block.alt), margin + usableWidth / 2, y, {
              align: 'center',
            });
            y += typography.supporting.captionAfterMm;
          }
          pageHasBodyContent = true;
        } catch {
          applyPdfFontStyle(pdf, fontsReady, { italic: true });
          pdf.setFontSize(typography.supporting.missingImagePt);
          setTextColor(pdf, COLORS.muted);
          pdf.text(`[Ilustrasi: ${sanitizeTextForPdf(block.alt || 'Gambar')}]`, margin, y);
          y += typography.supporting.missingImageAfterMm;
        }
        break;
      }

      case 'thematicBreak': {
        ensureSpace(8);
        y += typography.divider.beforeMm;
        setDrawColor(pdf, COLORS.border);
        pdf.setLineWidth(0.35);
        pdf.line(margin, y, margin + usableWidth, y);
        y += typography.divider.afterMm;
        pageHasBodyContent = true;
        break;
      }
    }
  };

  const renderBlocks = tocPageNumber !== null ? removeStaticNavigation(bodyBlocks) : bodyBlocks;
  for (let i = 0; i < renderBlocks.length; i++) {
    renderSingleBlock(renderBlocks[i], renderBlocks[i + 1], true);
  }

  // Build all TOC pages after body pagination, then insert continuation pages before body.
  if (tocPageNumber !== null) {
    pdf.setPage(tocPageNumber);
    const { usableWidth, bottomLimit } = getPageMetrics();
    const firstY = contentTopMm + 2 + typography.toc.titleAfterMm + typography.toc.ruleAfterMm;
    const tocPages: Array<Array<{ entry: RenderedTocItem; line: string; y: number; last: boolean }>> = [[]];
    let tocY = firstY;
    for (const entry of recordedToc) {
      const indent = entry.depth === 3 ? (mobile ? 4 : 6) : 0;
      const fontPt = entry.depth === 2 ? typography.toc.majorPt : typography.toc.minorPt;
      applyPdfFontStyle(pdf, fontsReady, { bold: entry.depth === 2 });
      pdf.setFontSize(fontPt);
      const lines: string[] = pdf.splitTextToSize(entry.text, usableWidth - indent - 18);
      const lineHeight = ptToMm(fontPt) * 1.4;
      for (let i = 0; i < lines.length; i++) {
        if (tocY + lineHeight > bottomLimit) {
          tocPages.push([]);
          tocY = firstY;
        }
        const last = i === lines.length - 1;
        tocPages[tocPages.length - 1].push({ entry, line: lines[i], y: tocY, last });
        tocY += last ? Math.max(lineHeight, entry.depth === 2 ? typography.toc.majorRowMm : typography.toc.minorRowMm) : lineHeight;
      }
    }
    const extraPages = tocPages.length - 1;
    for (let i = 1; i <= extraPages; i++) {
      pdf.addPage(pageFormat, 'portrait');
      pdf.movePage(pdf.getNumberOfPages(), tocPageNumber + i);
    }
    tocPages.forEach((rows, index) => {
      pdf.setPage(tocPageNumber! + index);
      if (index > 0) drawRunningHeader();
      applyPdfFontStyle(pdf, fontsReady, { bold: true, serif: editorialFontsReady });
      pdf.setFontSize(typography.toc.titlePt);
      setTextColor(pdf, COLORS.ink);
      pdf.text('Daftar Isi', margin, contentTopMm + 2);
      setDrawColor(pdf, COLORS.accent);
      pdf.setLineWidth(0.6);
      const ruleY = contentTopMm + 2 + typography.toc.titleAfterMm;
      pdf.line(margin, ruleY, margin + 28, ruleY);
      for (const { entry, line, y: rowY, last } of rows) {
        const indent = entry.depth === 3 ? (mobile ? 4 : 6) : 0;
        applyPdfFontStyle(pdf, fontsReady, { bold: entry.depth === 2 });
        pdf.setFontSize(entry.depth === 2 ? typography.toc.majorPt : typography.toc.minorPt);
        setTextColor(pdf, entry.depth === 2 ? COLORS.ink : COLORS.muted);
        pdf.text(line, margin + indent, rowY);
        if (last) {
          const pageStr = String(entry.pageNumber + extraPages);
          const dotsStart = margin + indent + pdf.getTextWidth(line) + 2;
          const dotsEnd = margin + usableWidth - pdf.getTextWidth(pageStr) - 2;
          setDrawColor(pdf, COLORS.border);
          pdf.setLineWidth(0.2);
          for (let dotX = dotsStart; dotX + 0.6 < dotsEnd; dotX += 2.2) {
            pdf.line(dotX, rowY - 0.3, dotX + 0.6, rowY - 0.3);
          }
          pdf.text(pageStr, margin + usableWidth, rowY, { align: 'right' });
        }
        pdf.link(margin + indent, rowY - 4, usableWidth - indent, 5, { pageNumber: entry.pageNumber + extraPages });
      }
    });
  }

  // 3. Final pass: Add page numbers & optional user watermark across all non-cover pages
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    if (coverPageNumber === p) continue;
    pdf.setPage(p);
    const { pageWidth, pageHeight } = getPageMetrics();
    const footerY = pageHeight - 10;

    setDrawColor(pdf, COLORS.border);
    pdf.setLineWidth(0.2);
    pdf.line(margin, footerY - 3.5, pageWidth - margin, footerY - 3.5);

    applyPdfFontStyle(pdf, fontsReady, {});
    pdf.setFontSize(typography.supporting.footerPt);
    setTextColor(pdf, COLORS.subtle);

    if (userWatermark) {
      pdf.text(fitSingleLine(userWatermark, (pageWidth - margin * 2) * 0.55), margin, footerY);
    } else if (displayBrand) {
      pdf.text(fitSingleLine(displayBrand, (pageWidth - margin * 2) * 0.55), margin, footerY);
    }

    pdf.text(`Halaman ${p} dari ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
  }

  const arrayBuffer = pdf.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const a4Filename = sanitizeExportFilename(displayTitle, 'pdf');
  const filename = mobile ? a4Filename.replace(/\.pdf$/i, '_HP.pdf') : a4Filename;

  return {
    pdf,
    bytes,
    filename,
    pageCount: totalPages,
    tocEntriesCount: recordedToc.length,
  };
}

export interface PdfArtifact {
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  mimeType: 'application/pdf';
}

// Keep at most one in-flight or completed artifact per screen.
export function createProductPdfArtifactLoader(render = generateProductPdf) {
  let cached: { inputs: unknown[]; result: Promise<PdfArtifact> } | undefined;
  return (options: PdfExportOptions): Promise<PdfArtifact> => {
    const snapshot = { ...options, product: { ...options.product } };
    const { product, brandName, niche, watermark } = snapshot;
    const inputs = [product.id, product.type, product.title, product.content, product.coverImage,
      brandName, niche, watermark, snapshot.format ?? 'a4'];
    const previous = cached;
    if (previous && inputs.every((input, index) => input === previous.inputs[index])) return previous.result;
    const result = render(snapshot).then(({ bytes, filename, pageCount }) => ({
      bytes, filename, pageCount, mimeType: 'application/pdf' as const,
    }));
    cached = { inputs, result };
    void result.catch(() => { if (cached?.result === result) cached = undefined; });
    return result;
  };
}
