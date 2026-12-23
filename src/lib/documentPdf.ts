/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { illustrationTargetsFromBlocks, matchingIllustration } from './editorialIllustration';
import type { Product, EditorialBrandKit } from '../types';
import { editorialKitKey, resolveEditorialKit, rgb } from './editorialBrandKit';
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
  brandKit?: EditorialBrandKit;
}

export interface PdfBuildResult {
  pdf: jsPDF;
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  tocEntriesCount: number;
  editorialDiagnostics?: { pages: {page:number;width:number;height:number;hasBody:boolean}[]; bodyFontReady:boolean; headingFontReady:boolean; imageFallbacks:number; diagramFallbacks?:number; brokenDiagramFallbacks?:number; semanticReviewCount?:number };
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

const BASE_COLORS = {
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

// Curated serif-led editorial palette; no claim that this is a registered brand kit.
function getEditorialColors(productType: Product['type'], brandName: string, brandKit?: EditorialBrandKit) {
  if (productType !== 'ebook') return BASE_COLORS;
  const kit = resolveEditorialKit(brandName, brandKit);
  const family = kit.accent === "#315b4b" && kit.accentSoft === "#e7f0e9";
  return {
    ...BASE_COLORS,
    ink: { r: 39, g: 46, b: 42 },
    muted: { r: 72, g: 83, b: 77 },
    subtle: { r: 87, g: 98, b: 91 },
    accent: rgb(kit.accent),
    accentSoft: rgb(kit.accentSoft),
    border: family ? { r: 196, g: 212, b: 201 } : kit.accent === "#744c2e" && kit.accentSoft === "#f6ede0" ? { r: 219, g: 205, b: 191 } : {r: Math.round((rgb(kit.accent).r+3*rgb(kit.accentSoft).r)/4),g: Math.round((rgb(kit.accent).g+3*rgb(kit.accentSoft).g)/4),b: Math.round((rgb(kit.accent).b+3*rgb(kit.accentSoft).b)/4)},
    surface: rgb(kit.paper),
  };
}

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
        const clean = sanitizeTextForPdf(node.value.replace(/\$\\checkmark\$/g,'\u2713'));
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
        const numericScale=/^\[\s*1(?:\s+\d+){2,}\s*\]$/.test(node.value.trim());
        const clean = sanitizeTextForPdf(numericScale?node.value.trim().slice(1,-1).trim().replace(/\s+/g,' \u00b7 '):node.value);
        const parts = clean.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          out.push({
            text: part,
            ...style,
            mono: !numericScale,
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
      if (currentTokens.length > 0 && (!justifyBody || !currentTokens.at(-1)?.isWhitespace)) {
        const space=justifyBody?{...first,text:" "}:first;
        currentTokens.push(space);
        currentWidth += measureToken(space);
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

// Recognize only complete, explicitly bordered ASCII grids. Preserve unknown
// diagrams/code verbatim instead of guessing the meaning of their columns.
function parseAsciiGridTable(value: string): Extract<DocumentBlock, { type: 'table' }> | undefined {
  const lines = value.trim().split(/\r?\n/).map(line => line.trim());
  const border = /^\+(?:[-=]+\+){2,}$/;
  if (lines.length < 5 || !border.test(lines[0]) || !border.test(lines.at(-1) ?? '')) return;
  const columnCount = lines[0].split('+').length - 2;
  const groups: string[][] = [];
  let group: string[][] = [];
  for (const line of lines.slice(1)) {
    if (border.test(line)) {
      if (line.split('+').length - 2 !== columnCount || !group.length) return;
      const cells = Array.from({ length: columnCount }, (_, index) =>
        group.map(row => row[index]).filter(Boolean).join(' '));
      if (!cells.some(Boolean)) return;
      groups.push(cells);
      group = [];
    } else {
      if (!line.startsWith('|') || !line.endsWith('|')) return;
      const cells = line.slice(1, -1).split('|').map(cell => cell.trim());
      if (cells.length !== columnCount) return;
      // A nonblank first column begins a distinct record, even when the
      // grid omits horizontal separators between data rows.
      if (cells[0] && group.length) {
        groups.push(Array.from({ length: columnCount }, (_, index) =>
          group.map(row => row[index]).filter(Boolean).join(' ')));
        group = [];
      }
      if (!group.length && !cells[0]) return;
      group.push(cells);
    }
  }
  if (group.length || groups.length < 2 || groups[0].some(cell => !cell)) return;
  const asInlines = (cell: string): InlineNode[] => [{ type: 'text', value: cell }];
  return { type: 'table', align: groups[0].map(() => 'left'),
    headers: groups[0].map(asInlines), rows: groups.slice(1).map(row => row.map(asInlines)) };
}

type SectionDiagram = {
  title: string;
  parts: ({ type: 'section'; title: string; note?: string; bullets: string[] } |
    { type: 'connector'; text: string })[];
};

// Recognize an explicitly titled, sectioned ASCII diagram. Every meaningful
// line must match a known role; otherwise retain the original code block.
function parseSectionDiagram(value: string): SectionDiagram | undefined {
  const lines = value.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 7 || !/^={5,}$/.test(lines[0]) ||
      !/^={5,}$/.test(lines[2]) || !/^={5,}$/.test(lines.at(-1) ?? '')) return;
  const title = lines[1];
  if (!title || /^[=\[|+\-]/.test(title)) return;
  const parts: SectionDiagram['parts'] = [];
  let active: Extract<SectionDiagram['parts'][number], { type: 'section' }> | undefined;
  for (const line of lines.slice(3, -1)) {
    const heading = /^\[([^\]]+)\](?:\s*<---\s*(.+))?$/.exec(line);
    const bullet = /^[*•]\s+(.+)$/.exec(line);
    const connector = /^-{3,}\s+(.+?)\s+-{3,}$/.exec(line);
    if (heading) {
      if (active && !active.bullets.length) return;
      active = { type: 'section', title: heading[1].trim(), note: heading[2]?.trim(), bullets: [] };
      if (!active.title) return;
      parts.push(active);
    } else if (bullet && active) {
      active.bullets.push(bullet[1]);
    } else if (connector && active?.bullets.length) {
      parts.push({ type: 'connector', text: connector[1] });
      active = undefined;
    } else if (!/^-{5,}$/.test(line)) {
      return;
    }
  }
  if (!active?.bullets.length || parts.filter(part => part.type === 'section').length < 2) return;
  return { title, parts };
}

type FlowNode = { title: string; details: string[]; grouped?: FlowNode[]; parallel?: boolean; edgeBefore?: 'arrow'|'line'|'none'|'both'; connectorLabel?: string; kind?: 'branch'|'comparison'|'dialogue'|'worksheet'|'rhythm'|'annotation'; pairedRows?: boolean; rhythmGaps?: number[] };

// Only explicit right/down-directed sequences are eligible. All words stay in
// their original order; indentation changes presentation, never relationships.
function parseLegacyFlow(value: string): FlowNode[] | undefined {
  const lines = value.trimEnd().split(/\r?\n/).filter(line => line.trim());
  const first = /^\s*\[([^\]]+)\]\s*$/.exec(lines[0] ?? '');
  if (first && lines.length >= 2 && lines.length <= 16) {
    const steps = lines.slice(1).map(line => /^\s*-{2,}>\s*(\S.*?)\s*$/.exec(line));
    if (steps.every(step => step !== null)) {
      return [{ title: first[1].trim(), details: [] }, ...steps.map(step => ({ title: step![1], details: [] }))];
    }
  }
  // Explicit columns and arrows only. Preserve all labels and details; no
  // inferred relationship if any row, arrow, or column is ambiguous.
  const firstLine=lines[0]||'';
  const headers=[...firstLine.matchAll(/\[([^\]]+)\]/g)];
  if(headers.length<2||headers.length>4||firstLine.replace(/\[[^\]]+\]/g,'').trim()||lines.length<2||lines.length>32)return;
  if(headers.some((h,i)=>i>0 && (h.index!-(headers[i-1].index!+headers[i-1][0].length))<2))return;
  const nodes:FlowNode[]=headers.map(h=>({title:h[1].trim(),details:[]}));
  const edges=new Set<number>();
  let i=1;
  for(;i<lines.length&&lines[i].trim()!=='||';i++){
    // Arrow separators need not be surrounded by two spaces.
    const row=lines[i].trim().replace(/\s+((?:=+|-{2,})>)\s+/g,'  $1  ');
    const cells=row.split(/\s{2,}/);let column=0,afterArrow=false;
    for(const cell of cells){
      if(/^(?:=+|-{2,})>$/.test(cell)){
        if(column===0||column>=nodes.length||afterArrow)return;
        edges.add(column-1);afterArrow=true;
      }else{
        if(column>=nodes.length||!cell||/[\[\]|<>]/.test(cell))return;
        nodes[column++].details.push(cell);afterArrow=false;
      }
    }
    if(column!==nodes.length||afterArrow)return;
  }
  if(edges.size!==nodes.length-1||nodes.some(n=>!n.title||!n.details.length))return;
  if(i===lines.length)return nodes;
  // A down-arrow centered between the columns applies to the linked group,
  // not exclusively to either column. Keep the linked pair together.
  const arrowX=lines[i].indexOf('||');
  const firstX=headers[0].index!,lastX=headers.at(-1)!.index!;
  if(arrowX<firstX+2||arrowX>lastX+headers.at(-1)![0].length+3)return;
  const continuation:FlowNode[]=[];
  for(;i<lines.length;i+=3){
    if(lines[i]?.trim()!=='||'||lines[i+1]?.trim()!=='\\/')return;
    const step=/^\s*\[([^\]]+)\]\s*$/.exec(lines[i+2]||'');
    if(!step)return;
    continuation.push({title:step[1].trim(),details:[]});
  }
  if(!continuation.length)return;
  return arrowX>=lastX-3?[...nodes,...continuation]:[{title:nodes[0].title,details:[],grouped:nodes},...continuation];
}


type StructuredFlow = { title?: string; nodes: FlowNode[] };
const rightEdge = /^(?:[=-]{2,}>|\u2192)$/;
const labelledRightEdge = /^[=-]{2,}\(\s*([^()]+?)\s*\)[=-]{2,}>$/;
const visualConnector = /^(?:\u2502|\u25bc|\u2193|\|\||\\\/)(?:\s*\(([^()]+)\))?$/;
const simpleLabel = /^\[([^\]]+)\](?:\s+(.+))?$/;

// Read only layout-defined cells. No invented data: ambiguous positions reject
// the entire conversion. Leading whitespace is meaningful for sparse rows.
function positionedCells(row:string, starts:number[]): {column:number;text:string}[] | undefined {
  const result:{column:number;text:string}[]=[];
  for (const part of row.matchAll(/\S(?:[^\r\n]*?\S)?(?=\s{2,}|\s*$)/g)) {
    if(rightEdge.test(part[0])) continue;
    const ranked=starts.map((start,column)=>({column,dist:Math.abs(start-part.index!)})).sort((a,b)=>a.dist-b.dist);
    if(ranked[0].dist>7 || (ranked[1] && ranked[0].dist===ranked[1].dist) ||
       (result.length && ranked[0].column<=result.at(-1)!.column) || /[\[\]|<>\u2500-\u257f]/.test(part[0])) return;
    result.push({column:ranked[0].column,text:part[0]});
  }
  return result;
}
function parseHorizontalVisual(lines:string[], title?:string):StructuredFlow|undefined {
  const header=lines[0]??'';
  const heads=[...header.matchAll(/\[([^\]]+)\]/g)];
  if(heads.length<2||heads.length>4||header.slice(0,heads[0].index).trim()||header.slice(heads.at(-1)!.index!+heads.at(-1)![0].length).trim())return;
  const starts=heads.map(h=>h.index!);
  const nodes:FlowNode[]=heads.map(h=>({title:h[1].trim(),details:[]}));
  if(nodes.some(n=>!n.title))return;
  const edges=new Set<number>();
  for(let i=0;i<heads.length-1;i++){
    const gap=header.slice(starts[i]+heads[i][0].length,starts[i+1]).trim();
    if(!gap)continue;
    const labelled=labelledRightEdge.exec(gap);
    if(!rightEdge.test(gap)&&!labelled)return;
    edges.add(i);
    if(labelled)nodes[i+1].connectorLabel=labelled[1].trim();
  }
  for(const row of lines.slice(1)){
    if(!row.trim())continue;
    // Insert spacing around standalone explicit arrow tokens without moving
    // the column coordinates: they are classified using their original indices.
    const cells=positionedCells(row,starts);
    if(!cells||!cells.length)return;
    const arrows=[...row.matchAll(/(?:[=-]{2,}>|\u2192)/g)];
    for(const arrow of arrows){
      const left=cells.filter(c=>starts[c.column]<arrow.index!).at(-1);
      const right=cells.find(c=>starts[c.column]>arrow.index!);
      if(!left||!right||right.column!==left.column+1)return;
      edges.add(left.column);
    }
    for(const cell of cells)nodes[cell.column].details.push(cell.text);
  }
  if(nodes.some(n=>!n.details.length))return;
  if(edges.size===nodes.length-1){
    // Only explicit aligned bullet rows connect corresponding alternatives.
    if(nodes.length===2 && nodes[1].connectorLabel && nodes[0].details.length>1 &&
      nodes[0].details.length===nodes[1].details.length &&
      nodes.every(n=>n.details.every(d=>/^[-•]\s+\S/.test(d)))) nodes[1].pairedRows=true;
    return {title,nodes};
  }
  // No arrows means an explicitly labelled comparison, not a directional flow.
  if(!edges.size&&nodes.length===2)return {title,nodes:[{title:nodes[0].title,details:[],grouped:nodes,parallel:true}]};
}
function parseVerticalVisual(lines:string[]):StructuredFlow|undefined {
  const nodes:FlowNode[]=[];
  let current:FlowNode|undefined;
  let pending: {directed:boolean;label?:string}|undefined;
  for(const raw of lines){
    const line=raw.trim();if(!line)continue;
    const connector=visualConnector.exec(line);
    if(connector){
      if(!current)return;
      const directed=/^(?:\u25bc|\u2193|\\\/)/.test(line);
      if(!pending)pending={directed};
      else pending.directed ||= directed;
      if(connector[1]){if(pending.label)return;pending.label=connector[1];}
      continue;
    }
    const heading=simpleLabel.exec(line);
    if(heading&&(!current||pending)){
      const next:FlowNode={title:heading[1].trim(),details:heading[2]?[heading[2]]:[]};
      if(pending){next.edgeBefore=pending.directed?'arrow':'line';next.connectorLabel=pending.label;}
      if(!next.title)return;
      nodes.push(next);current=next;pending=undefined;
    }else if(current&&!pending&&!/[\u2500-\u257f\u25b2\u25bc\u2190-\u2193]|[=-]{2,}>|\[.*\]/.test(line))current.details.push(line);
    else return;
  }
  return !pending&&nodes.length>=2?{nodes}:undefined;
}
function parseBoxedVertical(lines:string[]):StructuredFlow|undefined {
  const nodes:FlowNode[]=[];
  let title:string|undefined, i=0;
  if(lines[0]?.trim() && /^\s*\u250c\u2500+\u2510\s*$/.test(lines[1]??'')){
    const heading=lines[0].trim(), label=simpleLabel.exec(heading);
    if(!label && /[\u2500-\u257f<>|]/.test(heading))return;
    title=label ? [label[1],label[2]].filter(Boolean).join(' ') : heading;i=1;
  }
  let connector:{directed:boolean;label?:string}|undefined;
  while(i<lines.length){
    if(!/^\s*\u250c\u2500+\u2510\s*$/.test(lines[i++]))return;
    const content:string[]=[];
    while(i<lines.length&&!/^\s*\u2514\u2500+(?:\u252c\u2500+)?\u2518\s*$/.test(lines[i])){
      const row=/^\s*\u2502(.*?)\u2502\s*$/.exec(lines[i++]);if(!row)return;
      if(row[1].trim())content.push(row[1].trim());
    }
    if(i>=lines.length||!content.length)return;i++;
    nodes.push({title:content[0],details:content.slice(1),edgeBefore:connector?(connector.directed?'arrow':'line'):undefined,connectorLabel:connector?.label});
    connector=undefined;
    while(i<lines.length){
      const c=visualConnector.exec(lines[i].trim());if(!c)break;
      const directed=/^(?:\u25bc|\u2193|\\\/)/.test(lines[i].trim());
      if(!connector)connector={directed};else connector.directed ||= directed;
      if(c[1]){if(connector.label)return;connector.label=c[1];}i++;
    }
    if(i<lines.length&&!connector)return;
  }
  return !connector&&nodes.length>=2?{title,nodes}:undefined;
}

function parseForkVisual(lines:string[]):StructuredFlow|undefined {
  // One parent, two branches, optionally merged again. The branch topology
  // must be explicitly drawn; never flatten a fork into a directed chain.
  if(lines.length<5)return;
  const label=simpleLabel.exec(lines[0].trim());
  const parent:FlowNode={title:label?label[1].trim():lines[0].trim(),details:label?.[2]?[label[2]]:[]};
  if(!parent.title||!/^\s*\u2502\s*$/.test(lines[1])||
    !/^\s*\u250c\u2500+\u2534\u2500+\u2510\s*$/.test(lines[2])||
    !/^\s*\u25bc\s{2,}\u25bc\s*$/.test(lines[3]))return;
  const head=lines[4];
  const parts=[...head.matchAll(/\S(?:[^\r\n]*?\S)?(?=\s{2,}|\s*$)/g)];
  if(parts.length!==2)return;
  const starts=parts.map(part=>part.index!);
  const children:FlowNode[]=parts.map(part=>({title:part[0].replace(/^\[([^\]]+)\]$/,'$1').trim(),details:[]}));
  if(children.some(c=>!c.title||/[\[\]|<>\u2500-\u257f]/.test(c.title)))return;
  let i=5;
  for(;i<lines.length;i++){
    if(/^\s*\u2502\s{2,}\u2502\s*$/.test(lines[i])||/^\s*\u2514\u2500+\u252c\u2500+\u2518\s*$/.test(lines[i]))break;
    const cells=positionedCells(lines[i],starts);
    if(!cells||cells.length!==2)return;
    for(const cell of cells)children[cell.column].details.push(cell.text);
  }
  const nodes:FlowNode[]=[parent,{title:children[0].title,details:[],grouped:children,parallel:true,kind:'branch'}];
  if(i===lines.length)return{nodes};
  if(/^\s*\u2502\s{2,}\u2502\s*$/.test(lines[i]) && /^\s*\u25bc\s{2,}\u25bc\s*$/.test(lines[i+1]??'')){
    for(const row of lines.slice(i+2)){const cells=positionedCells(row,starts);if(!cells||cells.length!==2)return;for(const cell of cells)children[cell.column].details.push(cell.text);}
    return lines.length>i+2?{nodes}:undefined;
  }
  if(/^\s*\u2502\s{2,}\u2502\s*$/.test(lines[i]))i++;
  if(!/^\s*\u2514\u2500+\u252c\u2500+\u2518\s*$/.test(lines[i++]??'')||!/^\s*\u25bc\s*$/.test(lines[i++]??'')||i!==lines.length-1)return;
  const final=simpleLabel.exec(lines[i].trim());
  if(!final)return;
  nodes.push({title:final[1].trim(),details:final[2]?[final[2]]:[]});
  return{nodes};
}


// Two labelled columns with a directional arrow on each bullet pair.
// A continuation belongs to its original column, not to the next bullet.
function parsePairedComparison(lines:string[]):StructuredFlow|undefined {
  if(lines.length<7 || !/^\s*={5,}\s*$/.test(lines[0]) || !/^\s*={5,}\s*$/.test(lines[2]) || !/^\s*={5,}\s*$/.test(lines.at(-1)??''))return;
  const header=/^\s*(\S.*?\S)\s{2,}(\S.*?\S)\s*$/.exec(lines[3]);
  if(!header||!/^\s*-{3,}\s{2,}-{3,}\s*$/.test(lines[4]))return;
  const rightStart=lines[3].lastIndexOf(header[2]);
  const nodes:FlowNode[]=[];
  let active:FlowNode[]|undefined;
  const push=()=>{if(active)nodes.push({title:active[0].title,details:[],grouped:active.map(child=>({...child,details:[child.details.join(' ')]})),edgeBefore:'none',kind:'comparison'});};
  for(const raw of lines.slice(5,-1)){
    const pair=/^\s*\*\s+(.+?)\s+={2,}>\s+\*\s+(.+?)\s*$/.exec(raw);
    if(pair){push();active=[{title:header[1],details:[pair[1]]},{title:header[2],details:[pair[2]]}];continue;}
    if(!active||/[<>]|^\s*\*/.test(raw))return;
    const start=raw.search(/\S/);if(start<0)continue;
    if(start>=rightStart-5){active[1].details.push(raw.trim());continue;}
    const gaps=[...raw.matchAll(/\s{2,}(?=\S)/g)].filter(g=>g.index!>=start&&Math.abs(g.index!+g[0].length-rightStart)<=6);
    if(gaps.length>1)return;
    if(gaps.length===1){
      const gap=gaps[0];const a=raw.slice(0,gap.index).trim(),b=raw.slice(gap.index!+gap[0].length).trim();
      if(!a||!b)return;active[0].details.push(a);active[1].details.push(b);
    }else if(raw.trimEnd().length<=rightStart-3)active[0].details.push(raw.trim());
    else return;
  }
  push();
  return nodes.length>=2?{title:lines[1].trim(),nodes}:undefined;
}
// Read single, complete ASCII frames. A literal interior vertical separator
// remains a comparison; standalone groups are non-directional cards.
function parseFramedVisual(source:string[]):StructuredFlow|undefined {
  const border=/^\s*\+-{3,}\+\s*$/;
  if(!border.test(source[0]??'')||!border.test(source.at(-1)??''))return;
  const rows:string[]=[];
  for(const line of source.slice(1,-1)){
    if(border.test(line))continue;
    const m=/^\s*\|(.*?)\|\s*$/.exec(line);if(!m)return;
    if(m[1].trim())rows.push(m[1]);
  }
  if(rows.length<2)return;
  const title=rows.shift()!.trim();
  if(!title||/[|\[\]<>]/.test(title))return;
  const data=rows.map(row=>row.trim());
  // Exact pipe-separated comparison: preserve both columns and all continuation text.
  if(rows.every(row=>row.split('|').length===2)){
    const cols=rows.map(row=>row.split('|').map(cell=>cell.trim()));
    if(!cols[0].every(Boolean))return;
    const children:FlowNode[]=cols[0].map((heading,index)=>({title:heading,details:cols.slice(1).map(row=>row[index]).filter(Boolean)}));
    if(children.some(child=>!child.details.length))return;
    return {title,nodes:[{title:children[0].title,details:[],grouped:children,parallel:true}]};
  }
  // Do not guess at grids or turn writing-area placeholders into prose.
  if(data.some(line=>/[|\u2500-\u257f]|_{8,}|\.{8,}/.test(line)))return;
  const nodes:FlowNode[]=[];
  const groupHeading=/^(?:\[([^\]]+)\]|((?:Langkah\s+\d+\s*:|\d+[.)])\s+.+)|([\p{Lu}][\p{Lu}\s]+:))(?:\s*(.+))?$/iu;
  let active:FlowNode|undefined;
  for(const line of data){
    const m=groupHeading.exec(line);
    if(m){
      const label=(m[1]||m[2]||m[3]).trim();
      const rest=m[4]?.trim();
      active={title:label,details:rest?[rest.replace(/(?:[=-]{2,}>|\u2500+\u25ba)/g,'→')]:[],edgeBefore:'none'};
      nodes.push(active);
    }else if(active)active.details.push(line.replace(/(?:[=-]{2,}>|\u2500+\u25ba)/g,'→'));
    else return {title,nodes:[{title:data[0].replace(/(?:[=-]{2,}>|\u2500+\u25ba)/g,'→'),details:data.slice(1).map(text=>text.replace(/(?:[=-]{2,}>|\u2500+\u25ba)/g,'→')),edgeBefore:'none'}]};
  }
  return nodes.length?{title,nodes}:undefined;
}
function parseTreeVisual(lines:string[]):StructuredFlow|undefined {
  const root=simpleLabel.exec(lines[0]?.trim()??'');if(!root)return;
  const children:FlowNode[]=[];
  const intro:string[]=[];
  let ended=false;
  for(const raw of lines.slice(1)){
    const line=raw.trim();
    if(ended)return;
    if(line==='\u2502')continue;
    const branch=/^([\u251c\u2514])\u2500+(?:\u25ba\s*)?\s*(.+)$/.exec(line);
    if(!branch){
      if(children.length||/[\u2500-\u257f\u25b2\u25bc]/.test(line))return;
      intro.push(line);continue;
    }
    const content=branch[2].split(/\s*\u2500+\u25ba\s*/);
    if(content.some(part=>!part.trim()||/[\u2500-\u257f]/.test(part)))return;
    children.push({title:content[0].trim(),details:content.slice(1).map(part=>'→ '+part.trim())});
    ended=branch[1]==='\u2514';
  }
  if(!ended||children.length<2)return;
  return {nodes:[{title:root[1],details:[...(root[2]?[root[2]]:[]),...intro]},{title:children[0].title,details:[],grouped:children,parallel:true,edgeBefore:'line',kind:'branch'}]};
}
function parseAcronymVisual(lines:string[]):StructuredFlow|undefined {
  if(lines.length<3||lines.length>12)return;
  const parts=lines.map(line=>/^\s*([A-Z])\s+-{2,}>\s+(\S.*?)\s*$/.exec(line));
  if(parts.some(part=>!part)||new Set(parts.map(part=>part![1])).size!==parts.length)return;
  return {nodes:parts.map(part=>({title:part![1],details:[part![2]],edgeBefore:'none'}))};
}


// Complete ASCII frames linked by explicit down arrows, including a shared
// title header above the first card. Failure leaves the original block intact.
function parseAsciiBoxChain(lines:string[]):StructuredFlow|undefined {
  const frame=/^\s*\+-{3,}\+\s*$/;
  const row=/^\s*\|(.*?)\|\s*$/;
  if(!frame.test(lines[0]??''))return;
  let i=1,title:string|undefined;
  const nodes:FlowNode[]=[];
  let directed=false;
  while(i<lines.length){
    const content:string[]=[];
    while(i<lines.length&&!frame.test(lines[i])){
      const m=row.exec(lines[i++]);if(!m)return;
      if(m[1].trim())content.push(m[1].trim());
    }
    if(!content.length||i>=lines.length)return;
    i++;
    // A title frame followed immediately by the first content row.
    if(!nodes.length&&!title&&content.length===1&&i<lines.length&&row.test(lines[i])){
      title=content[0];continue;
    }
    nodes.push({title:content[0],details:content.slice(1),edgeBefore:nodes.length?(directed?'arrow':'line'):undefined});
    if(i===lines.length)break;
    if(!/^\s*\|\s*$/.test(lines[i++]??''))return;
    directed=/^\s*(?:v|V|\u25bc|\u2193)\s*$/.test(lines[i]??'');
    if(!directed)return;
    i++;
    if(!frame.test(lines[i++]??''))return;
  }
  return nodes.length>=2&&directed?{title,nodes}:undefined;
}

// Independent rows of explicit horizontal arrows are not one long chain.
// Preserve each complete row as a single panel, with no arrows between rows.
function parseParallelArrowRows(lines:string[]):StructuredFlow|undefined {
  if(lines.length<2||lines.length>12)return;
  const rows:FlowNode[]=[];
  let count:number|undefined;
  let comparison=false;
  for(const raw of lines){
    const line=raw.trim();
    if(/^VS$/i.test(line)){
      if(rows.length!==1||comparison)return;
      rows.push({title:line,details:[],edgeBefore:'none'});comparison=true;continue;
    }
    const parts=line.split(/\s*(?:[=-]+>|\u2192|\u2500+[\u25ba\u25b6])\s*/);
    if(parts.length<2||parts.length>4||parts.some(part=>!part.trim()||/[\u2500-\u257f<>|]/.test(part)))return;
    if(count!==undefined&&count!==parts.length)return;
    count=parts.length;
    const children=parts.map(part=>({title:part.trim().replace(/^\[([^\]]+)\]$/,'$1'),details:[]}));
    rows.push({title:children[0].title,details:[],grouped:children,edgeBefore:'none'});
  }
  if(comparison&&rows.length!==3)return;
  return rows.length>=2?{nodes:rows}:undefined;
}


/** Explicit scenario worksheets: retain the question and each answer slot. */
function parseScenarioWorksheet(value:string):StructuredFlow|undefined {
  const lines=value.trim().split(/\r?\n/).filter(l=>l.trim());
  const border=/^\s*\+-{3,}\+\s*$/;
  if(!border.test(lines[0]??'')||!border.test(lines.at(-1)??'')||!lines.some(l=>/_{8,}/.test(l)))return;
  const nodes:FlowNode[]=[];
  for(const line of lines){
    if(border.test(line))continue;
    const row=/^\s*\|(.*?)\|\s*$/.exec(line);if(!row)return;
    const text=row[1].trim();if(!text)continue;
    if(/^SKENARIO\s+\d+\s*:/i.test(text))nodes.push({title:text,details:[],edgeBefore:'none',kind:'worksheet'});
    else if(nodes.length)nodes.at(-1)!.details.push(text);
    else return;
  }
  return nodes.length&&nodes.every(n=>n.details.some(l=>/_{8,}/.test(l)))?{nodes}:undefined;
}
/** A script is a series of speaker turns, not executable code. */
function parseEditorialDialogue(value:string):StructuredFlow|undefined {
  const lines=value.trim().split(/\r?\n/).filter(l=>l.trim());
  if(!/^(?:ILUSTRASI SIMULASI\s*:|\[\s*LOKASI\s*:)/i.test(lines[0]??''))return;
  const title=lines[0].trim().replace(/^\[\s*|\s*\]$/g,'');
  const nodes:FlowNode[]=[];
  for(const line of lines.slice(1)){
    const turn=/^\s*(?:\[([^\]]{1,36})\]|([\p{L}][\p{L} .'-]{0,30}))\s*:\s*(\S.*)$/u.exec(line);
    if(turn){nodes.push({title:(turn[1]||turn[2]).trim()+':',details:[turn[3]],edgeBefore:'none',kind:'dialogue'});continue;}
    if(!nodes.length||/[\u2500-\u257f]/.test(line))return;
    nodes.at(-1)!.details.push(line.trim());
  }
  if(nodes.length<2||new Set(nodes.map(n=>n.title)).size<2)return;
  return {title,nodes:nodes.map(n=>({...n,details:[n.details.join(' ')]}))};
}
/** Labelled connection plus explicit lower annotation; no guessed extra edge. */
function parseAnnotatedConnection(lines:string[]):StructuredFlow|undefined {
  if(lines.length!==3)return;
  const m=/^\s*\[([^\]]+)\]\s*-{2,}\(([^()]+)\)-{2,}>\s*\[([^\]]+)\]\s*$/.exec(lines[0]);
  if(!m||!/^\s*\u2502\s{2,}\u2502\s*$/.test(lines[1]))return;
  const note=/^\s*\u2514\u2500+\s*\(([^()]+)\)\s*\u2500+\u2518\s*$/.exec(lines[2]);
  if(!note)return;
  return {nodes:[{title:m[1],details:[]},{title:m[3],details:[],connectorLabel:m[2]},{title:note[1],details:[],edgeBefore:'none',kind:'annotation'}]};
}

// Explicit bidirectional connection followed by labelled child branches.
function parseBidirectionalTree(lines:string[]):StructuredFlow|undefined {
  if(lines.length<5)return;
  const top=simpleLabel.exec(lines[0].trim());
  if(!top || !/^\s*(?:▲|↑)\s*$/.test(lines[1]))return;
  const label=/^\s*(?:│|\|)\s*\(([^()]+)\)\s*$/.exec(lines[2]);
  if(!label || !/^\s*(?:▼|↓)\s*$/.test(lines[3]))return;
  const bottom=simpleLabel.exec(lines[4].trim());if(!bottom)return;
  const details:string[]=[];
  for(let i=5;i<lines.length;i++){
    const m=/^\s*([├└])─+\s*(\S.*)$/.exec(lines[i]);
    if(!m || (m[1]==='└')!==(i===lines.length-1))return;
    details.push('• '+m[2]);
  }
  return {nodes:[{title:top[1],details:top[2]?[top[2]]:[]},{title:bottom[1],details:[...(bottom[2]?[bottom[2]]:[]),...details],edgeBefore:'both',connectorLabel:label[1]}]};
}

// Rhythm is categorical spacing, never an invented duration/measurement.
function parseRhythmVisual(lines:string[]):StructuredFlow|undefined {
  if(lines.length<2 || lines.length>4)return;
  const nodes:FlowNode[]=[];
  for(const line of lines){
    const row=/^\s*([^:\[\]]{2,70}):\s*(\[[^\]]+\](?:\s*(?:-+|\.{3}|…)\s*\[[^\]]+\])+)\s*(\([^()]+\))?\s*$/.exec(line);
    if(!row)return;
    const tokens=[...row[2].matchAll(/\[([^\]]+)\]/g)];
    if(tokens.length<2||tokens.length>8||tokens.some(t=>t[1].length>20))return;
    const gaps=tokens.slice(1).map((t,i)=>/\.|…/.test(row[2].slice(tokens[i].index!+tokens[i][0].length,t.index))?3:1);
    nodes.push({title:row[1].trim(),details:row[3]?[row[3]]:[],kind:'rhythm',grouped:tokens.map(t=>({title:t[1],details:[]})),rhythmGaps:gaps,edgeBefore:'none'});
  }
  return nodes.some(n=>n.rhythmGaps!.includes(3))?{nodes}:undefined;
}

// Narrow production patterns: framed horizontal sequences, sparse columns,
// straight vertical sequences, and boxes. Existing parsers remain first choice.
export function parseStructuredVisual(value:string):StructuredFlow|undefined {
  let lines=value.trimEnd().split(/\r?\n/).filter(line=>line.trim());
  if(lines.length>80)return;
  const originalLines=[...lines];
  const bidirectional=parseBidirectionalTree(lines);if(bidirectional)return bidirectional;
  const rhythm=parseRhythmVisual(lines);if(rhythm)return rhythm;
  const paired=parsePairedComparison(lines);if(paired)return paired;
  const annotated=parseAnnotatedConnection(lines);if(annotated)return annotated;
  const boxedAscii=parseAsciiBoxChain(lines);if(boxedAscii)return boxedAscii;
  const parallelRows=parseParallelArrowRows(lines);if(parallelRows)return parallelRows;
  let title:string|undefined;
  const frame=/^\s*\+-{3,}\+\s*$/;
  if(frame.test(lines[0]??'')&&frame.test(lines.at(-1)??'')){
    const interior:string[]=[];
    for(const line of lines.slice(1,-1)){
      if(frame.test(line))continue;
      const row=/^\s*\|(.*?)\|\s*$/.exec(line);if(!row)return;
      if(row[1].trim())interior.push(row[1]);
    }
    lines=interior;
    if(lines.length>1&&!lines[0].includes('[')&&lines[1].includes('[')){title=lines.shift()!.trim();}
  }
  return parseHorizontalVisual(lines,title) ?? (!title?parseVerticalVisual(lines)??parseBoxedVertical(lines)??parseForkVisual(lines)??parseTreeVisual(lines)??parseAcronymVisual(lines):undefined) ?? parseFramedVisual(originalLines);
}
function looksLikeVisualDiagram(value:string):boolean {
  return /\u25b2|\u2191/.test(value) || /\[[^\]]+\]\s*(?:[-]+|\.{3})\s*\[[^\]]+\]/.test(value) || /\u2500+[\u25ba\u25b6]/.test(value) || value.split(/\r?\n/).filter(line=>/(?:[=-]{2,}>|\u2192)/.test(line)).length>=2 || /^\s*={5,}\s*$/m.test(value)&&/(?:[=-]{2,}>|\u2192)/.test(value) || /[\u250c\u2510\u2514\u2518\u2534\u252c\u251c\u2524\u25bc\u2193]/.test(value) ||
    /(?:[=-]{2,}>|\u2192)/.test(value)&&(/\[[^\]]+\]/.test(value)||/^\s*\+-{3,}\+/m.test(value));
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
    let trackingMm = 0;
    // Never track links, code, punctuation, combining marks or the final word.
    // Track only interior Latin letters; the last glyph retains its natural width.
    const trackSlots = (token: InlineRunToken, index: number) => index < line.tokens.length-1 && !token.isWhitespace && !token.mono && !token.link && !token.strike && /^[\p{Script=Latin}]+$/u.test(token.text) ? Math.max(0,token.text.length-1) : 0;
    if (justification && line.wrapped) {
      const { width: justifyWidth, maximumSpaceExpansion } = justification;
      let lineWidth = 0;
      let gapWidth = 0;
      for (const token of line.tokens) {
        applyPdfFontStyle(pdf, fontsReady, token);
        const width = pdf.getTextWidth(token.text);
        lineWidth += width + (token.mono && !token.isWhitespace ? 1.2 : 0);
        if (token.isWhitespace && !token.mono) gapWidth += width;
      }
      const remaining = justifyWidth - lineWidth;
      // Fully justify ordinary wrapped lines, or retain natural gaps when forcing
      // alignment would create distracting rivers. Never partially stretch a line.
      if (remaining > 0.05 && gapWidth > 0 && remaining <= gapWidth * maximumSpaceExpansion) {
        const slots = line.tokens.reduce((sum, token,index)=>sum+trackSlots(token,index),0);
        // Share only the unusually wide part of a justified gap with tiny
        // letter spacing (at most 1.5% of em); retain the previous hard cap.
        const excess = Math.max(0,remaining-gapWidth*0.85);
        trackingMm = slots>0?Math.min(ptToMm(fontSizePt)*0.015,excess/slots):0;
        gapExpansion = Math.max(0,(remaining-trackingMm*slots)/gapWidth);
      }
    }
    let cursorX = x;
    for (const [tokenIndex,token] of line.tokens.entries()) {
      applyPdfFontStyle(pdf, fontsReady, token);
      const naturalWidth = pdf.getTextWidth(token.text);
      const slots = trackSlots(token,tokenIndex);
      const textWidth = naturalWidth + trackingMm*slots;

      if (token.mono && !token.isWhitespace) {
        setFillColor(pdf, BASE_COLORS.codeBg);
        pdf.rect(cursorX, cursorY - ptToMm(fontSizePt) * 0.85, textWidth + 1.2, ptToMm(fontSizePt) * 1.05, 'F');
        setTextColor(pdf, BASE_COLORS.accent);
        pdf.text(token.text, cursorX + 0.6, cursorY);
        cursorX += textWidth + 1.2;
      } else {
        setTextColor(pdf, token.link ? BASE_COLORS.link : color);
        pdf.text(token.text, cursorX, cursorY, {charSpace: slots ? trackingMm : 0});
        if (token.link && !token.isWhitespace) {
          setDrawColor(pdf, BASE_COLORS.link);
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
  brandKit,
}: PdfExportOptions): Promise<PdfBuildResult> {
  try {
    await ensurePdfFontsLoaded();
  } catch (error) {
    console.warn('Gagal memuat font PDF kustom. Ekspor akan menggunakan font bawaan jika font kustom belum siap.', error);
  }

  const profile: ProductLayoutProfile = getPdfLayoutProfile(product.type, format);
  const premium = product.type === 'ebook';
  const COLORS = getEditorialColors(product.type, brandName || '', brandKit);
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
  const explicitChapter = /^(?:bab|chapter)\s+\d+(?:\s|[:.\-–—]|$)/i;
  const explicitChapters = new Set(bodyBlocks.flatMap(b=>b.type==="heading" && b.depth>=2 && explicitChapter.test(b.plainText.trim())?[normalizeHeading(b.plainText)]:[]));
  const explicitChapterMode = premium && explicitChapters.size>=2;
  let insideExplicitChapter=false;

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

  const pageStreams = (pdf.internal as unknown as {pages:string[][]}).pages;
  const headerEnds = new WeakMap<string[],number>();
  let imageFallbacks = product.coverImage && !decodedCover ? 1 : 0;
  let diagramFallbacks=0, brokenDiagramFallbacks=0, semanticReviewCount=0;
  const drawRunningHeader = () => {
    const { pageWidth } = getPageMetrics();
    applyPdfFontStyle(pdf, fontsReady, {});
    pdf.setFontSize(typography.supporting.footerPt);
    setTextColor(pdf, premium ? COLORS.accent : COLORS.subtle);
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
    const stream=pageStreams[pdf.getCurrentPageInfo().pageNumber];
    headerEnds.set(stream,stream.length);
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

    // Real type above a proportional artwork, with a complete typographic fallback.
    if (premium) {
      const width = pageWidth - margin * 2;
      const bottom = pageHeight - margin;
      const gap = mobile ? 6 : 10;
      setFillColor(pdf, COLORS.surface);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');
      setFillColor(pdf, COLORS.accent);
      pdf.rect(0, 0, pageWidth, mobile ? 3 : 5, 'F');
      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.supporting.coverBrandPt);
      setTextColor(pdf, COLORS.accent);
      pdf.text(fitSingleLine(displayBrand || profile.label, width), margin, margin + 5);
      setDrawColor(pdf, COLORS.border);
      pdf.setLineWidth(0.3);
      pdf.line(margin, margin + 10, pageWidth - margin, margin + 10);

      const top = margin + (mobile ? 19 : 23);
      let titlePt: number = mobile ? 23 : 31;
      let nichePt = typography.cover.textNichePt;
      let titleLines: string[] = [];
      let nicheLines: string[] = [];
      const measure = () => {
        applyPdfFontStyle(pdf, fontsReady, { bold: true, serif: editorialFontsReady });
        pdf.setFontSize(titlePt);
        titleLines = pdf.splitTextToSize(displayTitle, width);
        applyPdfFontStyle(pdf, fontsReady, {});
        pdf.setFontSize(nichePt);
        nicheLines = displayNiche ? pdf.splitTextToSize(displayNiche, width) : [];
        return ptToMm(titlePt) * 1.23 * titleLines.length + (nicheLines.length ? gap + ptToMm(nichePt) * 1.35 * nicheLines.length : 0);
      };
      // Reserve space for artwork, but preserve the entire title even for long metadata.
      const textBottom = bottom - (decodedCover ? pageHeight * 0.30 : pageHeight * 0.18);
      while (top + measure() > textBottom && (titlePt > (mobile ? 16 : 20) || nichePt > 9)) {
        if (titlePt > (mobile ? 16 : 20)) titlePt -= 0.5;
        if (nichePt > 9) nichePt -= 0.25;
      }
      while (top + measure() > bottom - 12 && (titlePt > 10 || nichePt > 8)) {
        if (titlePt > 10) titlePt -= 0.5;
        if (nichePt > 8) nichePt -= 0.25;
      }
      const textHeight = measure();
      if (top + textHeight > bottom - 12) throw new Error('Judul atau subjudul terlalu panjang untuk cover PDF.');
      const textTop = decodedCover ? top : top + Math.max(0, (textBottom - top - textHeight) * 0.38);
      const titleLineHeight = ptToMm(titlePt) * 1.23;
      applyPdfFontStyle(pdf, fontsReady, { bold: true, serif: editorialFontsReady });
      pdf.setFontSize(titlePt);
      setTextColor(pdf, COLORS.ink);
      titleLines.forEach((line, index) => pdf.text(line, margin, textTop + ptToMm(titlePt) + index * titleLineHeight));
      applyPdfFontStyle(pdf, fontsReady, {});
      pdf.setFontSize(nichePt);
      setTextColor(pdf, COLORS.muted);
      nicheLines.forEach((line, index) => pdf.text(line, margin, textTop + titleLines.length * titleLineHeight + gap + ptToMm(nichePt) + index * ptToMm(nichePt) * 1.35));

      const artTop = textTop + textHeight + gap;
      const artBottom = bottom - 12;
      if (decodedCover && artBottom - artTop >= 9) {
        const aspect = decodedCover.width / decodedCover.height;
        const drawW = Math.min(width, (artBottom - artTop) * aspect);
        const drawH = drawW / aspect;
        try {
          pdf.addImage(decodedCover.dataUrl, decodedCover.format, margin + (width - drawW) / 2,
            artBottom - drawH, drawW, drawH, undefined, 'FAST');
        } catch { imageFallbacks++; }
      } else if (decodedCover) imageFallbacks++;
      // A quiet publisher-style footer also completes covers without supplied artwork.
      setFillColor(pdf, COLORS.accentSoft);
      pdf.rect(0, bottom - 3, pageWidth, pageHeight - bottom + 3, 'F');
      setDrawColor(pdf, COLORS.accent);
      pdf.setLineWidth(0.45);
      pdf.line(margin, bottom - 3, pageWidth - margin, bottom - 3);
      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.supporting.coverBadgePt);
      setTextColor(pdf, COLORS.accent);
      pdf.text(profile.label, margin, bottom + (mobile ? 3 : 5));
    } else if (decodedCover) {
      // Cream editorial cover with proportional centered cover graphic (no image stretching!)
      setFillColor(pdf, COLORS.surface);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      const maxImgW = pageWidth - margin * 2;
      const maxImgH = pageHeight * (mobile ? 0.29 : 0.46);
      const aspect = decodedCover.width / decodedCover.height;
      let drawW = maxImgW;
      let drawH = drawW / aspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * aspect;
      }
      const imgX = (pageWidth - drawW) / 2;
      const imgY = mobile ? 18 : 28;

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
    const clampedLines = premium ? Math.max(1, lineCount) : Math.min(10, Math.max(1, lineCount));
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
      if (premium) {
        setFillColor(pdf, COLORS.surface);
        pdf.rect(startX, y - lineGapMm + typography.worksheet.lineBottomMm, width, lineGapMm, 'FD');
      } else {
        pdf.line(startX, y, startX + width, y);
      }
      y += typography.worksheet.lineBottomMm;
      pageHasBodyContent = true;
    }
    y += typography.worksheet.afterMm;
  };

  const renderSectionDiagram = (diagram: SectionDiagram): boolean => {
    const { usableWidth, bottomLimit } = getPageMetrics();
    const fontPt = mobile ? 11 : 10;
    const lineMm = ptToMm(fontPt) * 1.45;
    const x = margin + 4;
    const width = usableWidth - 8;
    type VisualLine = { text: string; bold: boolean; indent: number };
    const wrap = (text: string, bold: boolean, indent = 0): VisualLine[] => {
      applyPdfFontStyle(pdf, fontsReady, { bold });
      pdf.setFontSize(fontPt);
      const lines: string[] = pdf.splitTextToSize(sanitizeTextForPdf(text), width - 8 - indent);
      return lines.map(line => ({ text: line, bold, indent }));
    };
    const title = wrap(diagram.title, true);
    const panels = diagram.parts.map(part => {
      const lines = part.type === 'connector'
        ? wrap(part.text, true)
        : [...wrap(part.title, true), ...(part.note ? wrap(part.note, false) : []),
          ...part.bullets.flatMap(bullet => wrap('• ' + bullet, false, 2))];
      return { lines, connector: part.type === 'connector', height: lines.length * lineMm + 6 };
    });
    const titleHeight = title.length * lineMm + 4;
    const fullHeight = bottomLimit - contentTopMm;
    // Never place an indivisible panel beyond a page. Unsupported oversized
    // diagrams retain their original source representation.
    if (panels.some(panel => panel.height + titleHeight + 5 > fullHeight)) return false;
    const total = titleHeight + panels.reduce((sum, panel) => sum + panel.height + 3, 0) + 5;
    ensureSpace(Math.min(total, titleHeight + panels[0].height + 8));
    if (total <= fullHeight) ensureSpace(total);
    const drawText = (line: VisualLine, baseline: number, atX: number, color: ColorRgb) => {
      applyPdfFontStyle(pdf, fontsReady, { bold: line.bold });
      pdf.setFontSize(fontPt);
      setTextColor(pdf, color);
      pdf.text(line.text, atX + line.indent, baseline);
    };
    const drawTitle = () => {
      title.forEach((line, index) => drawText(line, y + index * lineMm, margin, COLORS.accent));
      y += titleHeight;
      pageHasBodyContent = true;
    };
    drawTitle();
    for (const panel of panels) {
      const page = pdf.getNumberOfPages();
      ensureSpace(panel.height + 3);
      if (pdf.getNumberOfPages() !== page) drawTitle();
      setFillColor(pdf, panel.connector ? COLORS.surface : COLORS.accentSoft);
      setDrawColor(pdf, COLORS.border);
      pdf.roundedRect(x, y - 3, width, panel.height, 1.5, 1.5, 'FD');
      panel.lines.forEach((line, index) => drawText(line, y + 1.5 + index * lineMm, x + 4,
        panel.connector ? COLORS.accent : COLORS.ink));
      y += panel.height + 3;
      pageHasBodyContent = true;
    }
    y += typography.code.blockAfterMm;
    return true;
  };

  const renderFlowNodes = (nodes: FlowNode[], title?: string): boolean => {
    const sourceReview=nodes.some(n=>n.grouped?.some(c=>/^SALAH$/i.test(c.title.trim()))&&n.grouped?.some(c=>/^BENAR$/i.test(c.title.trim())));
    if(nodes.length===2&&nodes[1].pairedRows){const [left,right]=nodes;nodes=left.details.map((d,i)=>({title:left.title,details:[],kind:'comparison',edgeBefore:'none',connectorLabel:right.connectorLabel,grouped:[{title:left.title,details:[d]},{title:right.title,details:[right.details[i]]}]}));}
    if(title)nodes=[{title,details:[]},...nodes.map((node,index)=>index?node:{...node,edgeBefore:'none' as const})];
    const { usableWidth, bottomLimit } = getPageMetrics();
    const fontPt = mobile ? 11 : 10.5;
    const lineMm = ptToMm(fontPt) * 1.35;
    const width = usableWidth - 9;
    const x = margin + 4.5;
    const wrap = (text: string, bold: boolean, targetWidth=width): { text: string; bold: boolean }[] => {
      applyPdfFontStyle(pdf, fontsReady, { bold });
      pdf.setFontSize(fontPt);
      let clean=sanitizeTextForPdf(text);
      if(/_{8,}/.test(clean)){const run=clean.match(/_{8,}/)![0];let n=run.length;while(n>8&&pdf.getTextWidth(clean.replace(run,'_'.repeat(n)))>width-8)n--;clean=clean.replace(run,'_'.repeat(n));}
      const lines: string[] = pdf.splitTextToSize(clean, targetWidth - 8);
      return lines.map(line => ({ text: line, bold }));
    };
    if (nodes.some(node => !node.title.trim())) return false;
    applyPdfFontStyle(pdf,fontsReady,{bold:true});pdf.setFontSize(fontPt);
    const rhythmScale=Math.min(3,...nodes.filter(n=>n.kind==='rhythm'&&n.grouped).map(n=>(width-8-.3-n.grouped!.reduce((sum,c)=>sum+pdf.getTextWidth(c.title)+2.6,0))/(n.rhythmGaps!.reduce((a,b)=>a+b,0)||1)));
    const panels = nodes.map(node => {
      const group=node.grouped;
      const isRhythm=node.kind==='rhythm'&&!!group;
      const separate=!!group&&!isRhythm&&(node.parallel||node.kind==='comparison'||node.kind==='branch');
      const columns=separate&&!mobile?group!.length:1;
      const merge=node.kind==='branch'&&nodes[nodes.indexOf(node)+1]&&nodes[nodes.indexOf(node)+1].edgeBefore!=='none';
      const cellWidth=(width-(columns-1)*6)/columns-(node.kind==='branch'&&mobile?(merge?14:7):0);
      const children=separate ? group!.map(child=>{
        const lines=[...wrap(child.title,true,cellWidth),...child.details.flatMap(d=>wrap(d,false,cellWidth))];
        return {lines,height:lines.length*lineMm+6,title:child.title};
      }):[];
      const lines = isRhythm ? [...wrap(node.title,true),...node.details.flatMap(d=>wrap(d,false))] :
        group&&!separate ? group.flatMap((child,index)=>[...(index?wrap("\u2193",true):[]),...wrap(child.title,true),...child.details.flatMap(detail=>wrap(detail,false))]) :
        [...wrap(node.title, true), ...node.details.flatMap(detail => wrap(detail, false))];
      const edgeLines=node.connectorLabel&&!separate?wrap(node.connectorLabel,false):[];
      const internalLabel=separate&&node.connectorLabel?wrap(node.connectorLabel,false):[];
      applyPdfFontStyle(pdf,fontsReady,{bold:true});pdf.setFontSize(fontPt);
      const tokenWidths=isRhythm?group!.map(c=>pdf.getTextWidth(c.title)+2.6):[];
      // Maintain qualitative short/long spacing while fitting the available width.
      const gapUnits=isRhythm?node.rhythmGaps!.reduce((a,b)=>a+b,0):0;
      const gapScale=gapUnits?Math.max(.55,rhythmScale):0;
      const rhythmGap=isRhythm?node.rhythmGaps!.map(g=>g*gapScale):[];
      const rhythmWidth=tokenWidths.reduce((a,b)=>a+b,0)+rhythmGap.reduce((a,b)=>a+b,0);
      const internalGap=internalLabel.length*lineMm+ (node.kind==='comparison'&&!node.parallel?5:0);
      const height=separate?(columns>1?Math.max(...children.map(c=>c.height))+internalGap:children.reduce((sum,c)=>sum+c.height,0)+(children.length-1)*5+internalGap):
        lines.length*lineMm+6+(isRhythm?lineMm+9:0);
      return { lines,height,edgeLines,edgeHeight:edgeLines.length*lineMm,children,columns,cellWidth,separate,isRhythm,tokenWidths,rhythmGap,rhythmWidth,internalLabel,internalGap,merge };
    });
    const fullHeight = bottomLimit - contentTopMm;
    if (panels.some(panel => panel.height + panel.edgeHeight + 10 > fullHeight || panel.rhythmWidth>width-8)) return false;
    if(sourceReview)semanticReviewCount++;
    const total = panels.reduce((sum, panel) => sum + panel.height + panel.edgeHeight, 0) + (panels.length - 1) * 6 + 5;
    // Avoid a nearly empty page when a full diagram fits a fresh page but
    // its first complete panel(s) already fit below a chapter heading.
    if (total <= fullHeight && (nodes.some(n=>n.edgeBefore==='both'||n.kind==='branch'||n.kind==='rhythm') || total <= bottomLimit - y || y - contentTopMm >= 30)) ensureSpace(total);
    else if (title && panels.length > 1) {
      const firstPairHeight = panels[0].height + panels[1].height + panels[1].edgeHeight + 12;
      if(firstPairHeight <= fullHeight) ensureSpace(firstPairHeight);
    }
    for (let index = 0; index < panels.length; index++) {
      const panel = panels[index];
      ensureSpace(panel.height + panel.edgeHeight + (index > 0 ? 6 : 0) + 3);
      if (index > 0) {
        const center = margin + usableWidth / 2;
        if(nodes[index].edgeBefore!=='none'){
        setDrawColor(pdf, COLORS.accent);
        pdf.setLineWidth(0.45);
        pdf.line(center, y - 3, center, y + 1);
        if(nodes[index].edgeBefore==='both'){
          pdf.line(center-1.5,y-1.2,center,y-3);pdf.line(center+1.5,y-1.2,center,y-3);
        }
        if(nodes[index].edgeBefore!=='line' && nodes[index].kind!=='branch'){
          pdf.line(center - 1.5, y - 0.5, center, y + 1);
          pdf.line(center + 1.5, y - 0.5, center, y + 1);
        }
        }
        y += 6;
        for(const line of panel.edgeLines){
          applyPdfFontStyle(pdf,fontsReady,{});pdf.setFontSize(fontPt);setTextColor(pdf,COLORS.muted);
          pdf.text(line.text,center,y,{align:'center'});y+=lineMm;
        }
      }
      const node=nodes[index];
      const drawLines=(lines:{text:string;bold:boolean}[],atX:number,atY:number)=>{
        lines.forEach((line,row)=>{
          applyPdfFontStyle(pdf,fontsReady,{bold:line.bold});pdf.setFontSize(fontPt);
          setTextColor(pdf,line.bold?COLORS.accent:COLORS.ink);
          pdf.text(line.text,atX,atY+row*lineMm);
        });
      };
      if(panel.separate){
        let top=y-3;
        if(panel.internalLabel.length && panel.columns>1){
          drawLines(panel.internalLabel,x+4,y+1.5);
          top+=panel.internalGap;
        }
        let offset=0;
        const centers:number[]=[];
        panel.children.forEach((child,i)=>{
          const childX=x+(panel.columns>1?i*(panel.cellWidth+6):node.kind==='branch'?7:0);
          const childY=top+(panel.columns>1?0:offset);
          const bg=/^SALAH$/i.test(child.title.trim())?{r:250,g:235,b:232}:/^BENAR$/i.test(child.title.trim())?{r:229,g:242,b:231}:i%2===0?COLORS.surface:COLORS.accentSoft;
          setFillColor(pdf,bg);setDrawColor(pdf,COLORS.border);pdf.setLineWidth(.25);
          pdf.roundedRect(childX,childY,panel.cellWidth,child.height,1.5,1.5,'FD');
          drawLines(child.lines,childX+4,childY+4.5);
          centers.push(childX+panel.cellWidth/2);
          if(panel.columns===1&&i<panel.children.length-1){
            offset+=child.height+5;
            if(node.kind==='comparison'&&!node.parallel){
              const cx=x+width/2;setDrawColor(pdf,COLORS.accent);pdf.setLineWidth(.35);
              if(panel.internalLabel.length){
                drawLines(panel.internalLabel,x+4,top+offset);offset+=panel.internalLabel.length*lineMm;
              }
              pdf.line(cx,top+offset-3,cx,top+offset+1);
              pdf.line(cx-1.3,top+offset-.5,cx,top+offset+1);pdf.line(cx+1.3,top+offset-.5,cx,top+offset+1);
              offset+=5;
            }
          }
        });
        if(node.kind==='branch'){
          setDrawColor(pdf,COLORS.accent);pdf.setLineWidth(.35);
          if(panel.columns>1){
            const barY=top-1.5;pdf.line(centers[0],barY,centers.at(-1)!,barY);
            for(const cx of centers){pdf.line(cx,barY,cx,top);pdf.line(cx-1,top-1,cx,top);pdf.line(cx+1,top-1,cx,top);}
            // Explicit merge: join branch bottoms before the following edge.
            if(nodes[index+1]&&nodes[index+1].edgeBefore!=='none'){
              const bottom=top+Math.max(...panel.children.map(c=>c.height))+1.5;
              pdf.line(centers[0],bottom,centers.at(-1)!,bottom);
              centers.forEach((cx,i)=>pdf.line(cx,top+panel.children[i].height,cx,bottom));
            }
          }else{
            const rail=x+2, rightRail=x+width-2;let childTop=top;
            const lastCenter=top+panel.height-panel.children.at(-1)!.height/2;
            pdf.line(x+width/2,top-2,rail,top-2);pdf.line(rail,top-2,rail,lastCenter);
            panel.children.forEach((child,i)=>{
              const cy=childTop+child.height/2;pdf.line(rail,cy,x+7,cy);pdf.line(x+5.5,cy-1,x+7,cy);pdf.line(x+5.5,cy+1,x+7,cy);
              if(panel.merge){
                pdf.line(x+7+panel.cellWidth,cy,rightRail,cy);
                if(i===0)pdf.line(rightRail,cy,rightRail,top+panel.height+1);
              }
              childTop+=child.height+5;
            });
            if(panel.merge)pdf.line(rightRail,top+panel.height+1,x+width/2,top+panel.height+1);
          }
        }else if(panel.columns>1&&node.kind==='comparison'&&!node.parallel){
          const cx=x+panel.cellWidth+3, cy=top+Math.min(...panel.children.map(c=>c.height))/2;
          setDrawColor(pdf,COLORS.accent);pdf.setLineWidth(.35);pdf.line(cx-2,cy,cx+2,cy);pdf.line(cx+.5,cy-1.3,cx+2,cy);pdf.line(cx+.5,cy+1.3,cx+2,cy);
        }
      }else{
        setFillColor(pdf,node.kind==='dialogue'?(index%2?COLORS.surface:COLORS.accentSoft):node.kind==='worksheet'||node.kind==='annotation'?COLORS.surface:COLORS.accentSoft);
        setDrawColor(pdf,COLORS.border);pdf.setLineWidth(.25);
        pdf.roundedRect(x,y-3,width,panel.height,1.5,1.5,'FD');
        if(node.kind==='dialogue'||node.kind==='worksheet'){
          setDrawColor(pdf,COLORS.accent);pdf.setLineWidth(.65);pdf.line(x+1.4,y-1,x+1.4,y+panel.height-5);
        }
        drawLines(panel.lines,x+4,y+1.5);
        if(panel.isRhythm){
          let tx=x+4;
          const ty=y+panel.lines.length*lineMm+2;
          node.grouped!.forEach((token,i)=>{
            const tw=panel.tokenWidths[i];setFillColor(pdf,COLORS.surface);setDrawColor(pdf,COLORS.accent);pdf.setLineWidth(.3);
            pdf.roundedRect(tx,ty,tw,lineMm+3,1.2,1.2,'FD');
            applyPdfFontStyle(pdf,fontsReady,{bold:true});pdf.setFontSize(fontPt);setTextColor(pdf,COLORS.accent);
            pdf.text(token.title,tx+tw/2,ty+lineMm,{align:'center'});
            if(i<panel.rhythmGap.length){
              const gap=panel.rhythmGap[i];const cy=ty+(lineMm+3)/2;
              pdf.line(tx+tw,cy,tx+tw+gap,cy);
              tx+=tw+gap;
            }
          });
        }
      }
      y += panel.height;
      pageHasBodyContent = true;
    }
    y += typography.code.blockAfterMm + 4;
    return true;
  };

  const renderCodeBlock = (block: Extract<DocumentBlock, { type: 'code' }>) => {
    const { usableWidth, bottomLimit } = getPageMetrics();
    const codeFontPt = typography.code.sizePt;
    const lineHeight = typography.code.lineMm;
    const padX = 4;
    const maxCodeTextWidth = usableWidth - padX * 2;

    const editorialBlock=premium&&!block.isPromptBlock&&/^(|text|plaintext|diagram|flow|ascii)$/.test(block.lang)?parseScenarioWorksheet(block.value)??parseEditorialDialogue(block.value):undefined;
    if(editorialBlock&&renderFlowNodes(editorialBlock.nodes,editorialBlock.title))return;

    const sectionDiagram = premium && !block.isPromptBlock && /^(|text|plaintext|diagram|flow|ascii)$/.test(block.lang)
      ? parseSectionDiagram(block.value) : undefined;
    if (sectionDiagram && renderSectionDiagram(sectionDiagram)) return;

    const legacyFlow = premium && !block.isPromptBlock && /^(|text|plaintext|diagram|flow|ascii)$/.test(block.lang)
      ? parseLegacyFlow(block.value) : undefined;
    if (legacyFlow && renderFlowNodes(legacyFlow)) return;

    const structured = premium && !block.isPromptBlock && /^(|text|plaintext|diagram|flow|ascii)$/.test(block.lang) ? parseStructuredVisual(block.value) : undefined;
    if(structured && renderFlowNodes(structured.nodes,structured.title))return;

    // Explicit flow diagrams: only render unambiguous single-chain syntax as cards.
    // Any other code/ASCII remains unchanged rather than guessing its meaning.
    const chain = premium && !block.isPromptBlock && /^(diagram|flow)$/.test(block.lang)
      ? block.value.trim().split(/\s*(?:->|→)\s*/).map(value => value.trim()) : [];
    if (chain.length >= 2 && chain.length <= 12 && chain.every(value => value && value.length <= 160 && !value.includes('\n')) &&
        renderFlowNodes(chain.map(title => ({ title, details: [] })))) return;

    if (block.isPromptBlock || profile.highlightPromptBlocks) {
      applyPdfFontStyle(pdf, fontsReady, { bold: true });
      pdf.setFontSize(typography.supporting.codeLabelPt);
      const titleLines:string[]=pdf.splitTextToSize(sanitizeTextForPdf(block.promptTitle || 'Prompt Siap Salin'),usableWidth-6);
      const titleMm=ptToMm(typography.supporting.codeLabelPt)*1.35;
      applyPdfFontStyle(pdf, fontsReady, { mono: true });
      pdf.setFontSize(typography.supporting.codeVariablesPt);
      const varLines:string[]=block.variables?.length?pdf.splitTextToSize(sanitizeTextForPdf('Variabel: '+block.variables.join(' ')),usableWidth-6):[];
      const varMm=ptToMm(typography.supporting.codeVariablesPt)*1.35;
      const headerHeight=titleLines.length*titleMm+varLines.length*varMm+5;
      ensureSpace(headerHeight+lineHeight*2+7);
      setFillColor(pdf,COLORS.accentSoft);setDrawColor(pdf,COLORS.border);pdf.setLineWidth(.25);
      pdf.rect(margin,y-3,usableWidth,headerHeight,'FD');
      applyPdfFontStyle(pdf,fontsReady,{bold:true});pdf.setFontSize(typography.supporting.codeLabelPt);setTextColor(pdf,COLORS.accent);
      titleLines.forEach((line,index)=>pdf.text(line,margin+3,y+index*titleMm+.5));
      applyPdfFontStyle(pdf,fontsReady,{mono:true});pdf.setFontSize(typography.supporting.codeVariablesPt);setTextColor(pdf,COLORS.muted);
      varLines.forEach((line,index)=>pdf.text(line,margin+3,y+titleLines.length*titleMm+index*varMm+.5));
      y+=headerHeight+1;pageHasBodyContent=true;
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

    const visualFallback = premium && !block.isPromptBlock && (/^(diagram|flow)$/.test(block.lang)||looksLikeVisualDiagram(block.value));
    if(visualFallback){
      diagramFallbacks++;
      const fullHeight=bottomLimit-contentTopMm;
      if(wrappedCodeLines.length>rawLines.length||wrappedCodeLines.length*lineHeight+5>fullHeight)brokenDiagramFallbacks++;
      else ensureSpace(wrappedCodeLines.length*lineHeight+7);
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

        const major=explicitChapter.test(cleanHeading.trim());
        const backMatter=/^(?:penutup|kesimpulan|daftar pustaka|referensi|bibliografi|lampiran|appendix|conclusion|references)(?:\s*[:.]|$)/i.test(cleanHeading.trim());
        if(isTopLevel && major && (block.depth===2||block.depth===3)) insideExplicitChapter=true;
        const headingDepth = isTopLevel && explicitChapterMode && (block.depth===2||block.depth===3) ? (major||backMatter?2:insideExplicitChapter?3:block.depth) : block.depth;

        // Major section break for actual chapters, never mislabeled subsections.
        if (
          isTopLevel &&
          profile.pageBreakBeforeMajorSections &&
          headingDepth === 2
        ) {
          chapterHeadingSeenCount++;
          if (chapterHeadingSeenCount > 1 && pageHasBodyContent) {
            startNewPage('portrait');
          }
        }

        const fontSizePt = typography.heading.sizePt[headingDepth];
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
        const before = y > contentTopMm + 1 ? (headingDepth <= 2 ? typography.heading.majorBeforeMm : typography.heading.minorBeforeMm) : 0;
        const after = headingDepth <= 2 ? typography.heading.majorAfterMm : typography.heading.minorAfterMm;
        if (y + before + headingHeight + after + minFollowMm > bottomLimit && pageHasBodyContent) {
          startNewPage(currentPageOrientation);
        }

        if (y > contentTopMm + 1) {
          y += headingDepth <= 2 ? typography.heading.majorBeforeMm : typography.heading.minorBeforeMm;
        }

        if (isTopLevel && (headingDepth === 2 || headingDepth === 3)) {
          recordedToc.push({
            text: cleanHeading,
            depth: headingDepth,
            pageNumber: pdf.getCurrentPageInfo().pageNumber,
          });
        }

        const headingColor = headingDepth === 3 || (premium && headingDepth === 2) ? COLORS.accent : COLORS.ink;
        y = drawWrappedLines(pdf, fontsReady, lines, margin, y, fontSizePt, headingColor);

        if (headingDepth <= 2) {
          setDrawColor(pdf, headingDepth === 1 ? COLORS.accent : COLORS.border);
          pdf.setLineWidth(headingDepth === 1 ? 0.5 : 0.25);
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
        for (let index=0;index<lines.length;) {
          const { bottomLimit: currBottom } = getPageMetrics();
          const remaining=lines.length-index;
          const lineHeight=lines[index].height;
          let fit=Math.max(0,Math.floor((currBottom-y+0.001)/lineHeight));
          if (premium && isTopLevel && remaining>1 && fit<remaining) {
            // A single opening/closing line should not be stranded on a page.
            // Move a short paragraph together, or reserve two lines for the next page.
            if (pageHasBodyContent && (fit<2 || (fit===2 && remaining===3))) {
              startNewPage(currentPageOrientation);
              continue;
            }
            if (remaining-fit===1 && fit>=3) fit--;
          }
          if(fit<1 && pageHasBodyContent){startNewPage(currentPageOrientation);continue;}
          const chunk=lines.slice(index,index+Math.max(1,Math.min(fit,remaining)));
          y = drawWrappedLines(
            pdf,
            fontsReady,
            chunk,
            margin,
            y,
            profile.bodyFontSizePt,
            COLORS.ink,
            justifyBody ? { ...typography.paragraph, width: usableWidth } : undefined
          );
          pageHasBodyContent = true;
          index+=chunk.length;
          if(index<lines.length) startNewPage(currentPageOrientation);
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

        // One source record becomes one indivisible AutoTable row. Its first
        // cell identifies the group, and all remaining labelled values travel
        // together (unless the record is taller than an entire page).
        const stacked = mobile && colCount >= 3 && premium;
        const legacyStacked = mobile && colCount >= 3 && !premium;
        const tableHeaders = stacked ? [headRow[0] || 'Keterangan', 'Detail'] : legacyStacked ? ['Field', 'Isi'] : headRow;
        const tableRows = stacked
          ? bodyRows.map(row => [row[0] ?? '', headRow.slice(1).map((label, index) =>
              (label ? label + ':\n' : '') + (row[index + 1] ?? '')).join('\n\n')])
          : legacyStacked
          ? bodyRows.flatMap((row, rowIndex) => [
              ['#' + (rowIndex + 1), ''],
              ...headRow.map((label, index) => [label, row[index] ?? '']),
            ])
          : bodyRows;
        const tableStartPage = pdf.getNumberOfPages();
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
          rowPageBreak: stacked ? 'avoid' : 'auto',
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
            fillColor: premium ? [COLORS.accent.r, COLORS.accent.g, COLORS.accent.b] : [COLORS.surface.r, COLORS.surface.g, COLORS.surface.b],
            textColor: premium ? [255, 255, 255] : [COLORS.ink.r, COLORS.ink.g, COLORS.ink.b],
            lineColor: [COLORS.border.r, COLORS.border.g, COLORS.border.b],
            lineWidth: 0.3,
          },
          alternateRowStyles: profile.inkLightChecklist
            ? { fillColor: [252, 251, 249] }
            : { fillColor: [COLORS.surface.r, COLORS.surface.g, COLORS.surface.b] },
          columnStyles: stacked || legacyStacked ? { 0: { cellWidth: activeMetrics.usableWidth * 0.38, fontStyle: 'bold' }, 1: { cellWidth: activeMetrics.usableWidth * 0.62 } } : columnStyles,
          didDrawPage: () => {
            if (pdf.getNumberOfPages() > tableStartPage) drawRunningHeader();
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
        let segmentY = y;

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
                if (!premium) pdf.line(margin + 1, segmentY - 3, margin + 1, y - 1);
                startNewPage(currentPageOrientation);
                segmentY = y;
              }
              if (premium) {
                setFillColor(pdf, COLORS.accentSoft);
                pdf.rect(margin, y - 3.5, usableWidth, line.height, 'F');
                setFillColor(pdf, COLORS.accent);
                pdf.rect(margin, y - 3.5, 1.5, line.height, 'F');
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

        if (!premium) {
          setDrawColor(pdf, COLORS.accent);
          pdf.setLineWidth(1.1);
          pdf.line(margin + 1, segmentY - 3, margin + 1, Math.max(segmentY, y - 2));
        }
        y += typography.quote.afterMm;
        break;
      }

      case 'code': {
        const table = premium && !block.isPromptBlock && /^(|text|plaintext|table|ascii)$/.test(block.lang)
          ? parseAsciiGridTable(block.value) : undefined;
        if (table) renderSingleBlock(table, nextBlock, isTopLevel);
        else renderCodeBlock(block);
        break;
      }

      case 'answer_space': {
        renderAnswerSpace(block.label, block.lines);
        break;
      }

      case 'image': {
        const decoded = block.safe ? decodeDataUrlImage(block.url) : null;
        const caption = sanitizeTextForPdf(block.title || block.alt || '');
        const drawCaption = (text: string, centered: boolean) => {
          const fontPt = typography.supporting.captionPt;
          applyPdfFontStyle(pdf, fontsReady, { italic: true });
          pdf.setFontSize(fontPt);
          const lines: string[] = pdf.splitTextToSize(text, usableWidth);
          const lineMm = ptToMm(fontPt) * 1.45;
          for (const line of lines) {
            ensureSpace(lineMm);
            applyPdfFontStyle(pdf, fontsReady, { italic: true });
            pdf.setFontSize(fontPt);
            setTextColor(pdf, COLORS.muted);
            pdf.text(line, centered ? margin + usableWidth / 2 : margin, y, { align: centered ? 'center' : 'left' });
            y += lineMm;
            pageHasBodyContent = true;
          }
          y += typography.supporting.captionAfterMm;
        };
        if (!decoded) { imageFallbacks++; drawCaption('[Ilustrasi: ' + (caption || 'Gambar') + ']', false); break; }
        const aspect = decoded.width / decoded.height;
        const maxW = Math.min(usableWidth, premium ? usableWidth : 145);
        applyPdfFontStyle(pdf, fontsReady, { italic: true });
        pdf.setFontSize(typography.supporting.captionPt);
        const captionLines = caption ? pdf.splitTextToSize(caption, usableWidth).length : 0;
        const captionHeight = captionLines * ptToMm(typography.supporting.captionPt) * 1.45;
        const maxImageHeight = premium
          ? Math.max(18, Math.min(mobile ? 90 : 115, getPageMetrics().bottomLimit - contentTopMm - captionHeight - typography.supporting.imageAfterMm - 5))
          : 95;
        const drawW = Math.min(maxW, maxImageHeight * aspect);
        const drawH = drawW / aspect;
        ensureSpace(drawH + typography.supporting.imageAfterMm + (premium ? captionHeight : Math.min(captionLines, 2) * ptToMm(typography.supporting.captionPt) * 1.45) + 3);
        const imgX = margin + (usableWidth - drawW) / 2;
        try {
          pdf.addImage(decoded.dataUrl, decoded.format, imgX, y, drawW, drawH, undefined, 'FAST');
          if (premium) { setDrawColor(pdf, COLORS.border); pdf.setLineWidth(0.3); pdf.rect(imgX, y, drawW, drawH); }
          y += drawH + typography.supporting.imageAfterMm;
          pageHasBodyContent = true;
          if (caption) drawCaption(caption, true);
        } catch { imageFallbacks++; drawCaption('[Ilustrasi: ' + (caption || 'Gambar') + ']', false); }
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
  const targets = premium ? illustrationTargetsFromBlocks(docModel.blocks) : [];
  const anchored = new Map(targets.flatMap(target => {
    const asset = (product.editorialIllustrations ?? []).find(item => matchingIllustration(item, target));
    return asset && decodeDataUrlImage(asset.dataUrl) ? [[target.anchorId, {target, asset}] as const] : [];
  }));
  const renderedEditorialImages = new Set<string>();
  let pending: (typeof anchored extends Map<string, infer T> ? T : never) | undefined;
  for (let i = 0; i < renderBlocks.length; i++) {
    const block = renderBlocks[i];
    if (block.type === 'heading') {
      if (pending && block.depth <= pending.target.depth) pending = undefined;
      pending = anchored.get(block.id) ?? pending;
    }
    renderSingleBlock(block, renderBlocks[i + 1], true);
    if (pending && block.type === 'paragraph') {
      const asset = pending.asset;
      renderSingleBlock({type:'image',url:asset.dataUrl,safe:true,alt:asset.caption}, renderBlocks[i+1]);
      renderedEditorialImages.add(asset.dataUrl);
      pending = undefined;
    }
  }

  // Saved assets without a semantic position are placed in a dedicated appendix;
  // never attach an unlabelled picture to an arbitrary chapter.
  if (premium) {
    const usedImages = new Set(docModel.blocks.filter((block): block is Extract<DocumentBlock, { type: 'image' }> => block.type === 'image').map(block => block.url));
    if (product.coverImage) usedImages.add(product.coverImage);
    for (const url of renderedEditorialImages) usedImages.add(url);
    const images = [...new Set(product.illustrations ?? [])].filter(url => !usedImages.has(url) && !!decodeDataUrlImage(url));
    if (images.length) {
      const title = 'Ilustrasi Pendukung';
      renderSingleBlock({ type: 'heading', depth: 2, id: 'editorial-illustrations', plainText: title, inlines: [{ type: 'text', value: title }] }, undefined);
      images.forEach((url, index) => renderSingleBlock({ type: 'image', url, safe: true, alt: 'Ilustrasi ' + (index + 1) }, undefined));
    }
  }

  // Build all TOC pages after body pagination, then insert continuation pages before body.
  if (tocPageNumber !== null) {
    pdf.setPage(tocPageNumber);
    const { usableWidth, bottomLimit } = getPageMetrics();
    const firstY = contentTopMm + 2 + typography.toc.titleAfterMm + typography.toc.ruleAfterMm;
    const tocPages: Array<Array<{ entry: RenderedTocItem; line: string; y: number; last: boolean }>> = [[]];
    let tocY = firstY;
    const visibleEntries = mobile && premium && recordedToc.some(entry => entry.depth === 2)
      ? recordedToc.filter(entry => entry.depth === 2) : recordedToc;
    for (const entry of visibleEntries) {
      const indent = entry.depth === 3 ? (mobile ? 4 : 6) : 0;
      const fontPt = entry.depth === 2 ? typography.toc.majorPt : typography.toc.minorPt;
      applyPdfFontStyle(pdf, fontsReady, { bold: entry.depth === 2 });
      pdf.setFontSize(fontPt);
      const lines: string[] = pdf.splitTextToSize(entry.text, usableWidth - indent - 18);
      const lineHeight = ptToMm(fontPt) * 1.4;
      const entryHeight=lines.length*lineHeight;
      if(entryHeight<=bottomLimit-firstY && tocY+entryHeight>bottomLimit && tocPages.at(-1)!.length){tocPages.push([]);tocY=firstY;}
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
    // Keep every subheading accessible in the document bookmark tree.
    let outlineParent: ReturnType<typeof pdf.outline.add> | null = null;
    for (const entry of recordedToc) {
      if (entry.depth === 2) outlineParent = pdf.outline.add(null, entry.text, { pageNumber: entry.pageNumber + extraPages });
      else pdf.outline.add(outlineParent, entry.text, { pageNumber: entry.pageNumber + extraPages });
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

  // Non-ebook documents have no TOC or navigation links. Auto-table may create
  // a trailing header-only page; remove pages without actual body operators.
  if (!premium) {
    for (let page = pdf.getNumberOfPages(); page > 1; page--) {
      const stream = pageStreams[page];
      const body = stream.slice(headerEnds.get(stream) ?? 0).join("\n");
      if (!/(?:\bTj|\bTJ|\bDo|(?:^|\n)(?:S|s|f|f\*|B|B\*)\s*(?:\n|$))/.test(body)) pdf.deletePage(page);
    }
  }
  // 3. Final pass: Add page numbers & optional user watermark across all non-cover pages
  const totalPages = pdf.getNumberOfPages();
  // Inspect actual pre-footer page operators, excluding running headers. TOC movement preserves stream identity.
  const diagnosticsPages = Array.from({length:totalPages},(_,i)=>{
    const page=i+1; pdf.setPage(page);
    const stream=pageStreams[page];
    const body=stream.slice(headerEnds.get(stream)??0).join("\n");
    const hasBody=/(?:\bTj|\bTJ|\bDo|(?:^|\n)(?:S|s|f|f\*|B|B\*)\s*(?:\n|$))/.test(body);
    return {page,width:pdf.internal.pageSize.getWidth(),height:pdf.internal.pageSize.getHeight(),hasBody};
  });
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
    if (premium && tocPageNumber !== null) {
      const pageLabelWidth = pdf.getTextWidth(`Halaman ${p} dari ${totalPages}`);
      const linkLabel = 'Daftar isi';
      const linkWidth = pdf.getTextWidth(linkLabel);
      const centerX = margin + (pageWidth - 2 * margin - pageLabelWidth - linkWidth) / 2;
      // Separate navigation line from brand/watermark, avoiding overlap.
      setTextColor(pdf, COLORS.accent);
      pdf.text(linkLabel, Math.max(margin, centerX), footerY - 6);
      pdf.link(Math.max(margin, centerX), footerY - 10, linkWidth, 5, { pageNumber: tocPageNumber });
    }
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
    editorialDiagnostics: {pages:diagnosticsPages,bodyFontReady:fontsReady,headingFontReady:editorialFontsReady,imageFallbacks,diagramFallbacks,brokenDiagramFallbacks,semanticReviewCount},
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
    const snapshot = { ...options, brandKit: options.product.type === "ebook" ? resolveEditorialKit(options.brandName, options.brandKit) : undefined, product: { ...options.product, illustrations: [...(options.product.illustrations ?? [])], editorialIllustrations: (options.product.editorialIllustrations ?? []).map(asset => ({...asset})) } };
    const { product, brandName, niche, watermark } = snapshot;
    const inputs = [product.id, product.type, product.title, product.content, product.coverImage,
      brandName, niche, watermark, snapshot.format ?? 'a4', product.type === 'ebook' ? editorialKitKey(brandName, snapshot.brandKit) : '', ...(product.illustrations ?? []), ...(product.editorialIllustrations ?? []).flatMap(asset => [asset.anchorId,asset.contextKey,asset.caption,asset.dataUrl])];
    const previous = cached;
    if (previous && inputs.length === previous.inputs.length && inputs.every((input, index) => input === previous.inputs[index])) return previous.result;
    const result = render(snapshot).then(({ bytes, filename, pageCount }) => ({
      bytes, filename, pageCount, mimeType: 'application/pdf' as const,
    }));
    cached = { inputs, result };
    void result.catch(() => { if (cached?.result === result) cached = undefined; });
    return result;
  };
}
