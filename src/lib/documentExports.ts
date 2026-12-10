/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import ExcelJS from 'exceljs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { Product } from '../types';
import {
  inlinesToPlainText,
  parseDocument,
  sanitizeExportFilename,
  type DocumentBlock,
  type ExtractedTable,
  type InlineNode,
} from './documentIr';
import { getProductLayoutProfile } from './documentLayout';

export interface ExportFilePayload {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}

function columnLetter(colIndexOneBased: number): string {
  let num = colIndexOneBased;
  let result = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    num = Math.floor((num - 1) / 26);
  }
  return result;
}

function sanitizeSheetName(raw: string, used: Set<string>, fallback: string): string {
  let base = (raw || fallback)
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
  if (!base) base = fallback;

  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const tail = ` ${suffix++}`;
    candidate = `${base.slice(0, 31 - tail.length)}${tail}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function parseTimeFraction(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return (hh * 60 + mm) / 1440;
}

function parseNumericCell(raw: string): { value: number; numFmt: string } | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Currency IDR/Rp e.g. "Rp 150.000" or "IDR 149000"
  const idrMatch = cleaned.match(/^(?:Rp|IDR)\s*([\d.,]+)$/i);
  if (idrMatch) {
    const digits = idrMatch[1].replace(/[.,]/g, '');
    if (/^\d+$/.test(digits)) {
      return { value: Number(digits), numFmt: '"Rp "#,##0' };
    }
  }

  // Plain integer/decimal number
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return {
      value: Number(cleaned),
      numFmt: cleaned.includes('.') ? '#,##0.00' : '#,##0',
    };
  }
  return null;
}

function detectDurationColumns(headers: string[]): {
  startColIdx: number;
  endColIdx: number;
  durationColIdx: number;
  inMinutes: boolean;
} | null {
  const lower = headers.map((h) => h.toLowerCase());
  const startColIdx = lower.findIndex((h) => /\b(mulai|start|awal)\b/.test(h));
  const endColIdx = lower.findIndex((h) => /\b(selesai|akhir|end|bangun)\b/.test(h));
  const durationColIdx = lower.findIndex((h) => /\b(durasi|lama|duration)\b/.test(h));

  if (startColIdx >= 0 && endColIdx >= 0 && durationColIdx >= 0) {
    const durHeader = lower[durationColIdx];
    const inMinutes = durHeader.includes('menit') || durHeader.includes('min');
    return { startColIdx, endColIdx, durationColIdx, inMinutes };
  }
  return null;
}

function applyCellBorder(cell: ExcelJS.Cell, isHeader = false) {
  const color = { argb: isHeader ? 'FF9F8868' : 'FFD6D0C7' };
  cell.border = {
    top: { style: 'thin', color },
    left: { style: 'thin', color },
    bottom: { style: isHeader ? 'medium' : 'thin', color },
    right: { style: 'thin', color },
  };
}

function populateTableSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  table: ExtractedTable,
  brandName: string,
  forceBlankRows: boolean
) {
  const sheet = workbook.addWorksheet(sheetName);
  const colCount = Math.max(1, table.headers.length);
  const durationSpec = detectDurationColumns(table.headers);

  // Title banner rows
  const titleRow = sheet.addRow([table.title]);
  titleRow.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF1C1917' } };
  if (colCount > 1) {
    sheet.mergeCells(1, 1, 1, colCount);
  }

  const subtitleLabel =
    table.sectionKind === 'blank_template'
      ? 'Template Kosong (Siap Diisi)'
      : table.sectionKind === 'filled_example'
      ? 'Contoh Terisi (Referensi)'
      : 'Data Operasional';
  const metaText = brandName ? `${subtitleLabel} · ${brandName}` : subtitleLabel;
  const metaRow = sheet.addRow([metaText]);
  metaRow.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF645E56' } };
  if (colCount > 1) {
    sheet.mergeCells(2, 1, 2, colCount);
  }

  // Row 3: table headers
  const headerRowIndex = 3;
  const headerRow = sheet.addRow(table.headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1C1917' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF3EFE7' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    applyCellBorder(cell, true);
  });

  // Determine data rows (ensure blank template always has at least 8 writable rows)
  const sourceRows = table.rows;
  const rowCountTarget = forceBlankRows ? Math.max(8, sourceRows.length) : Math.max(1, sourceRows.length);
  const firstDataRowNum = headerRowIndex + 1;

  for (let r = 0; r < rowCountTarget; r++) {
    const rawCells = sourceRows[r] || Array.from({ length: colCount }, () => '');
    const rowValues: Array<string | number | { formula: string; result?: number }> = [];

    for (let c = 0; c < colCount; c++) {
      const cellStr = (rawCells[c] || '').trim();
      const excelRowNum = firstDataRowNum + r;

      if (durationSpec && c === durationSpec.durationColIdx) {
        const startLetter = columnLetter(durationSpec.startColIdx + 1);
        const endLetter = columnLetter(durationSpec.endColIdx + 1);
        const factor = durationSpec.inMinutes ? 1440 : 24;
        const formula = `IF(AND(${startLetter}${excelRowNum}<>"",${endLetter}${excelRowNum}<>""),ROUND(MOD(${endLetter}${excelRowNum}-${startLetter}${excelRowNum},1)*${factor},2),"")`;

        const startFrac = parseTimeFraction(rawCells[durationSpec.startColIdx] || '');
        const endFrac = parseTimeFraction(rawCells[durationSpec.endColIdx] || '');
        if (startFrac !== null && endFrac !== null) {
          let diff = endFrac - startFrac;
          if (diff < 0) diff += 1;
          const result = Math.round(diff * factor * 100) / 100;
          rowValues.push({ formula, result });
        } else {
          rowValues.push({ formula });
        }
        continue;
      }

      // Check time format if column is start/end time
      if (
        durationSpec &&
        (c === durationSpec.startColIdx || c === durationSpec.endColIdx)
      ) {
        const frac = parseTimeFraction(cellStr);
        if (frac !== null) {
          rowValues.push(frac);
          continue;
        }
      }

      // Check numeric or currency cell
      const numParsed = parseNumericCell(cellStr);
      if (numParsed && c !== 0) {
        rowValues.push(numParsed.value);
        continue;
      }

      // Preserve row numbering on first col of blank rows if empty
      if (forceBlankRows && c === 0 && !cellStr && /^(no|#)$/i.test(table.headers[0]?.trim() || '')) {
        rowValues.push(r + 1);
        continue;
      }

      rowValues.push(forceBlankRows && !cellStr ? '' : cellStr);
    }

    const addedRow = sheet.addRow(rowValues);
    addedRow.height = forceBlankRows ? 22 : 20;
    addedRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
      const cIdx = colNum - 1;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1C1917' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      applyCellBorder(cell, false);

      if (
        durationSpec &&
        (cIdx === durationSpec.startColIdx || cIdx === durationSpec.endColIdx)
      ) {
        cell.numFmt = 'hh:mm';
      } else if (durationSpec && cIdx === durationSpec.durationColIdx) {
        cell.numFmt = durationSpec.inMinutes ? '#,##0' : '0.00';
      } else {
        const parsed = parseNumericCell((rawCells[cIdx] || '').trim());
        if (parsed && cIdx !== 0) {
          cell.numFmt = parsed.numFmt;
        }
      }
    });
  }

  const lastDataRowNum = firstDataRowNum + rowCountTarget - 1;

  // Summary row with tested formulas (entry count + total/average if duration or numeric col exists)
  const summaryValues: Array<string | { formula: string }> = Array.from({ length: colCount }, () => '');
  summaryValues[0] = 'Ringkasan';
  const countColIndex = colCount > 1 ? 2 : 1;
  const countColLetter = columnLetter(countColIndex);
  if (colCount >= 2) {
    summaryValues[1] = {
      formula: `COUNTA(${countColLetter}${firstDataRowNum}:${countColLetter}${lastDataRowNum})`,
    };
  }
  if (durationSpec) {
    const durLetter = columnLetter(durationSpec.durationColIdx + 1);
    summaryValues[durationSpec.durationColIdx] = {
      formula: `SUM(${durLetter}${firstDataRowNum}:${durLetter}${lastDataRowNum})`,
    };
  }

  const summaryRow = sheet.addRow(summaryValues);
  summaryRow.height = 22;
  summaryRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1C1917' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF8F6F2' },
    };
    applyCellBorder(cell, true);
  });

  // Auto-size columns safely
  for (let c = 0; c < colCount; c++) {
    const headerLen = (table.headers[c] || '').length;
    const maxDataLen = sourceRows.reduce(
      (max, row) => Math.max(max, (row[c] || '').length),
      0
    );
    sheet.getColumn(c + 1).width = Math.min(44, Math.max(14, headerLen + 5, Math.min(34, maxDataLen + 3)));
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRowIndex }];
  const lastColLetter = columnLetter(colCount);
  sheet.pageSetup = {
    paperSize: 9,
    orientation: colCount >= 5 ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A1:${lastColLetter}${lastDataRowNum + 1}`,
  };
}

export async function generateTemplateXlsx({
  product,
  brandName,
}: {
  product: Product;
  brandName: string;
}): Promise<ExportFilePayload> {
  const model = parseDocument(product.content, {
    fallbackTitle: product.title,
    productType: product.type,
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = brandName || 'Product Export';
  workbook.created = new Date();

  const usedNames = new Set<string>();

  // 1. Petunjuk / Panduan sheet
  const guideName = sanitizeSheetName('Petunjuk', usedNames, 'Petunjuk');
  const guideSheet = workbook.addWorksheet(guideName);
  const titleRow = guideSheet.addRow([product.title || model.title]);
  titleRow.font = { name: 'Calibri', size: 15, bold: true };
  if (brandName) {
    const brandRow = guideSheet.addRow([`Brand: ${brandName}`]);
    brandRow.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF645E56' } };
  }
  guideSheet.addRow([]);

  for (const block of model.blocks) {
    if (block.type === 'heading' && block.depth <= 3) {
      const r = guideSheet.addRow([block.plainText]);
      r.font = { name: 'Calibri', size: block.depth === 2 ? 12 : 10.5, bold: true };
    } else if (block.type === 'paragraph') {
      const text = inlinesToPlainText(block.inlines).trim();
      if (text) {
        const r = guideSheet.addRow([text]);
        r.alignment = { wrapText: true };
      }
    } else if (block.type === 'list') {
      for (const item of block.items) {
        const prefix = item.checked === true ? '[x] ' : item.checked === false ? '[ ] ' : '• ';
        const itemText = item.children
          .map((c) => (c.type === 'paragraph' ? inlinesToPlainText(c.inlines) : ''))
          .filter(Boolean)
          .join(' ');
        if (itemText) {
          const r = guideSheet.addRow([`${prefix}${itemText}`]);
          r.alignment = { wrapText: true };
        }
      }
    }
  }
  guideSheet.getColumn(1).width = 88;
  guideSheet.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  // 2. Separate blank template tables, filled examples, and field definitions
  const blankTables = model.tableBlocks.filter((t) => t.sectionKind === 'blank_template');
  const exampleTables = model.tableBlocks.filter((t) => t.sectionKind === 'filled_example');
  const definitionTables = model.tableBlocks.filter((t) => t.sectionKind === 'field_definition');
  const otherTables = model.tableBlocks.filter((t) => t.sectionKind === 'general');

  const sheetsBlank = blankTables.length > 0 ? blankTables : otherTables;

  sheetsBlank.forEach((table, idx) => {
    const name = sanitizeSheetName(
      `Template ${idx + 1}`,
      usedNames,
      `Template ${idx + 1}`
    );
    populateTableSheet(workbook, name, table, brandName, true);
  });

  exampleTables.forEach((table, idx) => {
    const name = sanitizeSheetName(
      `Contoh Terisi ${idx + 1}`,
      usedNames,
      `Contoh ${idx + 1}`
    );
    populateTableSheet(workbook, name, table, brandName, false);
  });

  if (blankTables.length > 0) {
    otherTables.forEach((table, idx) => {
      const name = sanitizeSheetName(
        table.title || `Lampiran ${idx + 1}`,
        usedNames,
        `Lampiran ${idx + 1}`
      );
      populateTableSheet(workbook, name, table, brandName, false);
    });
  }

  definitionTables.forEach((table, idx) => {
    const name = sanitizeSheetName(
      idx === 0 ? 'Definisi Field' : `Definisi Field ${idx + 1}`,
      usedNames,
      `Definisi ${idx + 1}`
    );
    populateTableSheet(workbook, name, table, brandName, false);
  });

  // Fallback sheet if no Markdown table was parsed at all
  if (model.tableBlocks.length === 0) {
    const fallbackTable: ExtractedTable = {
      index: 1,
      title: product.title || 'Template Pencatatan',
      sectionKind: 'blank_template',
      headers: ['No', 'Tanggal', 'Item / Aktivitas', 'Nilai / Durasi', 'Catatan'],
      rows: [],
    };
    const name = sanitizeSheetName('Template 1', usedNames, 'Template 1');
    populateTableSheet(workbook, name, fallbackTable, brandName, true);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer);

  return {
    bytes,
    filename: sanitizeExportFilename(product.title || model.title, 'xlsx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

function inlinesToDocxRuns(
  inlines: InlineNode[],
  style: { bold?: boolean; italics?: boolean; strike?: boolean; mono?: boolean } = {}
): TextRun[] {
  const runs: TextRun[] = [];
  for (const node of inlines) {
    switch (node.type) {
      case 'text':
        runs.push(
          new TextRun({
            text: node.value,
            bold: style.bold,
            italics: style.italics,
            strike: style.strike,
            font: style.mono ? 'Courier New' : 'Calibri',
            size: style.mono ? 20 : 22,
          })
        );
        break;
      case 'inlineCode':
        runs.push(
          new TextRun({
            text: node.value,
            bold: style.bold,
            italics: style.italics,
            font: 'Courier New',
            size: 20,
            shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' },
          })
        );
        break;
      case 'strong':
        runs.push(...inlinesToDocxRuns(node.children, { ...style, bold: true }));
        break;
      case 'emphasis':
        runs.push(...inlinesToDocxRuns(node.children, { ...style, italics: true }));
        break;
      case 'delete':
        runs.push(...inlinesToDocxRuns(node.children, { ...style, strike: true }));
        break;
      case 'link':
        runs.push(...inlinesToDocxRuns(node.children, style));
        break;
      case 'image':
        if (node.alt) {
          runs.push(
            new TextRun({
              text: `[Ilustrasi: ${node.alt}]`,
              italics: true,
              font: 'Calibri',
              size: 20,
            })
          );
        }
        break;
      case 'break':
        runs.push(new TextRun({ break: 1 }));
        break;
    }
  }
  return runs;
}

function blocksToDocxChildren(blocks: DocumentBlock[]): Array<Paragraph | Table> {
  const out: Array<Paragraph | Table> = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const headingMap = {
          1: HeadingLevel.HEADING_1,
          2: HeadingLevel.HEADING_2,
          3: HeadingLevel.HEADING_3,
          4: HeadingLevel.HEADING_4,
          5: HeadingLevel.HEADING_5,
          6: HeadingLevel.HEADING_6,
        } as const;
        out.push(
          new Paragraph({
            heading: headingMap[block.depth],
            spacing: { before: block.depth <= 2 ? 260 : 180, after: 100 },
            keepNext: true,
            children: inlinesToDocxRuns(block.inlines, { bold: true }),
          })
        );
        break;
      }

      case 'paragraph':
        out.push(
          new Paragraph({
            spacing: { after: 120 },
            children: inlinesToDocxRuns(block.inlines),
          })
        );
        break;

      case 'list':
        block.items.forEach((item, idx) => {
          const prefix =
            item.checked === true
              ? '☑ '
              : item.checked === false
              ? '☐ '
              : block.ordered
              ? `${block.start + idx}. `
              : '• ';

          const firstPara = item.children.find(
            (c): c is Extract<DocumentBlock, { type: 'paragraph' }> => c.type === 'paragraph'
          );
          if (firstPara) {
            out.push(
              new Paragraph({
                indent: { left: 360 },
                spacing: { after: 80 },
                children: [
                  new TextRun({ text: prefix, bold: block.ordered, font: 'Calibri', size: 22 }),
                  ...inlinesToDocxRuns(firstPara.inlines),
                ],
              })
            );
          }

          const remaining = item.children.filter((c) => c !== firstPara);
          if (remaining.length > 0) {
            out.push(...blocksToDocxChildren(remaining));
          }
        });
        break;

      case 'table': {
        const colCount = Math.max(1, block.headers.length);
        const colWidthPct = Math.floor(100 / colCount);
        const headerCells = block.headers.map(
          (cell) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'F3EFE7' },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: inlinesToDocxRuns(cell, { bold: true }),
                }),
              ],
            })
        );

        const bodyRows = block.rows.map(
          (row) =>
            new TableRow({
              children: row.map((cell) => {
                const alignMap = {
                  left: AlignmentType.LEFT,
                  center: AlignmentType.CENTER,
                  right: AlignmentType.RIGHT,
                } as const;
                return new TableCell({
                  width: { size: colWidthPct, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      spacing: { before: 60, after: 60 },
                      children:
                        cell.length > 0
                          ? inlinesToDocxRuns(cell)
                          : [new TextRun({ text: ' ', font: 'Calibri', size: 22 })],
                    }),
                  ],
                });
                void alignMap;
              }),
            })
        );

        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ tableHeader: true, children: headerCells }), ...bodyRows],
          })
        );
        out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        break;
      }

      case 'blockquote':
        for (const child of block.children) {
          if (child.type === 'paragraph') {
            out.push(
              new Paragraph({
                indent: { left: 420 },
                border: {
                  left: { style: BorderStyle.SINGLE, size: 18, color: 'A17036', space: 10 },
                },
                spacing: { before: 80, after: 100 },
                children: inlinesToDocxRuns(child.inlines, { italics: true }),
              })
            );
          } else {
            out.push(...blocksToDocxChildren([child]));
          }
        }
        break;

      case 'code':
        if (block.promptTitle) {
          out.push(
            new Paragraph({
              spacing: { before: 120, after: 40 },
              keepNext: true,
              children: [
                new TextRun({
                  text: block.promptTitle,
                  bold: true,
                  font: 'Calibri',
                  size: 20,
                  color: 'A17036',
                }),
              ],
            })
          );
        }
        for (const line of block.value.split('\n')) {
          out.push(
            new Paragraph({
              shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' },
              spacing: { after: 20 },
              children: [
                new TextRun({
                  text: line || ' ',
                  font: 'Courier New',
                  size: 19,
                }),
              ],
            })
          );
        }
        break;

      case 'answer_space':
        if (block.label) {
          out.push(
            new Paragraph({
              spacing: { before: 100, after: 40 },
              keepNext: true,
              children: [new TextRun({ text: block.label, bold: true, font: 'Calibri', size: 21 })],
            })
          );
        }
        for (let i = 0; i < Math.min(8, Math.max(1, block.lines)); i++) {
          out.push(
            new Paragraph({
              border: {
                bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 },
              },
              spacing: { after: 140 },
              children: [new TextRun({ text: ' ', font: 'Calibri', size: 22 })],
            })
          );
        }
        break;

      case 'image':
        out.push(
          new Paragraph({
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `[Ilustrasi: ${block.title || block.alt}]`,
                italics: true,
                font: 'Calibri',
                size: 20,
              }),
            ],
          })
        );
        break;

      case 'thematicBreak':
        out.push(
          new Paragraph({
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D6D0C7', space: 4 },
            },
            spacing: { before: 120, after: 120 },
            children: [],
          })
        );
        break;
    }
  }

  return out;
}

export async function generateProductDocx({
  product,
  brandName,
}: {
  product: Product;
  brandName: string;
}): Promise<ExportFilePayload> {
  const model = parseDocument(product.content, {
    fallbackTitle: product.title,
    productType: product.type,
  });
  const profile = getProductLayoutProfile(product.type);

  const headerParagraphs: Array<Paragraph | Table> = [
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: brandName ? `${profile.label.toUpperCase()} · ${brandName.toUpperCase()}` : profile.label.toUpperCase(),
          bold: true,
          font: 'Calibri',
          size: 18,
          color: 'A17036',
        }),
      ],
    }),
  ];

  const doc = new Document({
    creator: brandName || undefined,
    title: product.title || model.title,
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1020,
              right: 1020,
              bottom: 1020,
              left: 1020,
            },
          },
        },
        children: [...headerParagraphs, ...blocksToDocxChildren(model.blocks)],
      },
    ],
  });

  const arrayBuffer = await Packer.toArrayBuffer(doc);
  return {
    bytes: new Uint8Array(arrayBuffer),
    filename: sanitizeExportFilename(product.title || model.title, 'docx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
}

export function generatePromptPackText({
  product,
  brandName,
}: {
  product: Product;
  brandName?: string;
}): ExportFilePayload {
  const model = parseDocument(product.content, {
    fallbackTitle: product.title,
    productType: product.type,
  });

  const lines: string[] = [];
  lines.push((product.title || model.title).toUpperCase());
  if (brandName?.trim()) {
    lines.push(`Brand: ${brandName.trim()}`);
  }
  lines.push(`Total Prompt Siap Salin: ${model.promptBlocks.length}`);
  lines.push('='.repeat(64));
  lines.push('');

  if (model.promptBlocks.length > 0) {
    model.promptBlocks.forEach((snippet, idx) => {
      lines.push(`[#${idx + 1}] ${snippet.title}`);
      if (snippet.variables.length > 0) {
        lines.push(`Variabel: ${snippet.variables.join(', ')}`);
      }
      lines.push('-'.repeat(48));
      lines.push(snippet.content);
      lines.push('');
      lines.push('='.repeat(64));
      lines.push('');
    });
  } else {
    // Graceful fallback if legacy prompt-pack has no fenced code blocks
    lines.push(product.content.trim());
  }

  const encoder = new TextEncoder();
  return {
    bytes: encoder.encode(lines.join('\n')),
    filename: sanitizeExportFilename(product.title || model.title, 'txt'),
    mimeType: 'text/plain;charset=utf-8',
  };
}

export function triggerFileDownload(payload: ExportFilePayload): void {
  const blobBuffer = new ArrayBuffer(payload.bytes.byteLength);
  new Uint8Array(blobBuffer).set(payload.bytes);
  const blob = new Blob([blobBuffer], { type: payload.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = payload.filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
