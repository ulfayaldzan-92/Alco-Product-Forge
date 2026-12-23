/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type {
  Blockquote,
  Code,
  Content,
  Heading,
  Html,
  Image,
  InlineCode,
  Link,
  List,
  ListItem,
  Paragraph,
  PhrasingContent,
  Root,
  Table,
  TableCell,
  TableRow,
  Text,
} from 'mdast';
import type { ProductType } from '../types';

export type TextAlignment = 'left' | 'center' | 'right' | null;

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'emphasis'; children: InlineNode[] }
  | { type: 'delete'; children: InlineNode[] }
  | { type: 'inlineCode'; value: string }
  | { type: 'link'; url: string; safe: boolean; children: InlineNode[] }
  | { type: 'image'; url: string; alt: string; title?: string; safe: boolean }
  | { type: 'break' };

export interface ListItemNode {
  checked: boolean | null;
  children: DocumentBlock[];
}

export type AnswerSpaceStyle = 'lines' | 'box' | 'field';

export type DocumentBlock =
  | {
      type: 'heading';
      depth: 1 | 2 | 3 | 4 | 5 | 6;
      id: string;
      inlines: InlineNode[];
      plainText: string;
    }
  | {
      type: 'paragraph';
      inlines: InlineNode[];
    }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: ListItemNode[];
    }
  | {
      type: 'table';
      align: TextAlignment[];
      headers: InlineNode[][];
      rows: InlineNode[][][];
    }
  | {
      type: 'blockquote';
      children: DocumentBlock[];
    }
  | {
      type: 'code';
      lang: string;
      value: string;
      isPromptBlock: boolean;
      promptTitle?: string;
      variables?: string[];
    }
  | {
      type: 'image';
      url: string;
      alt: string;
      title?: string;
      safe: boolean;
    }
  | {
      type: 'answer_space';
      label?: string;
      lines: number;
      style: AnswerSpaceStyle;
    }
  | {
      type: 'thematicBreak';
    };

export interface TocEntry {
  id: string;
  depth: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export interface PromptSnippet {
  index: number;
  title: string;
  lang: string;
  content: string;
  variables: string[];
}

export type TableSectionKind = 'blank_template' | 'filled_example' | 'field_definition' | 'general';

export interface ExtractedTable {
  index: number;
  title: string;
  sectionKind: TableSectionKind;
  headers: string[];
  rows: string[][];
}

export interface DocumentModel {
  title: string;
  blocks: DocumentBlock[];
  tocEntries: TocEntry[];
  promptBlocks: PromptSnippet[];
  tableBlocks: ExtractedTable[];
}

const markdownProcessor = unified().use(remarkParse).use(remarkGfm);

export function sanitizeLinkUrl(rawUrl: string | undefined | null): { url: string; safe: boolean } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { url: '', safe: false };
  if (trimmed.startsWith('#')) return { url: trimmed, safe: true };
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return { url: trimmed, safe: true };
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return { url: trimmed, safe: true };

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') {
      return { url: trimmed, safe: true };
    }
    return { url: '', safe: false };
  } catch {
    return { url: '', safe: false };
  }
}

export function sanitizeImageUrl(rawUrl: string | undefined | null): { url: string; safe: boolean } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { url: '', safe: false };

  // Explicitly allow base64 raster data URIs (block SVG & HTML data URIs)
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return { url: trimmed, safe: true };
  }
  if (trimmed.toLowerCase().startsWith('data:')) {
    return { url: '', safe: false };
  }

  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('./')) {
    return { url: trimmed, safe: true };
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:') {
      return { url: trimmed, safe: true };
    }
    if (
      protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return { url: trimmed, safe: true };
    }
    return { url: '', safe: false };
  } catch {
    return { url: '', safe: false };
  }
}

const DANGEROUS_HTML_TAG_RE = /<\/?(script|style|iframe|object|embed|svg|form|input|button|meta|link|base)[^>]*>/i;
const FULL_DANGEROUS_BLOCK_RE = /<(script|style|iframe|object|embed|svg)[\s\S]*?<\/\1>/gi;
const EVENT_HANDLER_RE = /\bon[a-z]+\s*=/i;

function sanitizeHtmlNodeToTextOrBreak(rawHtml: string): 'break' | 'hr' | string {
  const trimmed = rawHtml.trim();
  if (/^<br\s*\/?>$/i.test(trimmed)) {
    return 'break';
  }
  if (/^<hr\s*\/?>$/i.test(trimmed)) {
    return 'hr';
  }
  const withoutDangerousBlocks = trimmed.replace(FULL_DANGEROUS_BLOCK_RE, '');
  if (
    DANGEROUS_HTML_TAG_RE.test(withoutDangerousBlocks) ||
    EVENT_HANDLER_RE.test(withoutDangerousBlocks) ||
    /javascript:/i.test(withoutDangerousBlocks)
  ) {
    return '';
  }
  // Strip tags safely while preserving benign human text if any
  return withoutDangerousBlocks.replace(/<[^>]+>/g, '').trim();
}

export function inlinesToPlainText(inlines: InlineNode[]): string {
  return inlines
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'inlineCode':
          return node.value;
        case 'break':
          return '\n';
        case 'image':
          return node.alt ? `[${node.alt}]` : '';
        case 'strong':
        case 'emphasis':
        case 'delete':
        case 'link':
          return inlinesToPlainText(node.children);
      }
    })
    .join('');
}

function slugifyHeading(text: string, seen: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'bagian';
  const count = seen.get(base) || 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function convertPhrasing(nodes: PhrasingContent[]): InlineNode[] {
  const result: InlineNode[] = [];

  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        if (node.value) {
          result.push({ type: 'text', value: node.value });
        }
        break;
      case 'strong':
        result.push({ type: 'strong', children: convertPhrasing(node.children) });
        break;
      case 'emphasis':
        result.push({ type: 'emphasis', children: convertPhrasing(node.children) });
        break;
      case 'delete':
        result.push({ type: 'delete', children: convertPhrasing(node.children) });
        break;
      case 'inlineCode':
        result.push({ type: 'inlineCode', value: (node as InlineCode).value });
        break;
      case 'break':
        result.push({ type: 'break' });
        break;
      case 'link': {
        const linkNode = node as Link;
        const sanitized = sanitizeLinkUrl(linkNode.url);
        result.push({
          type: 'link',
          url: sanitized.url,
          safe: sanitized.safe,
          children: convertPhrasing(linkNode.children),
        });
        break;
      }
      case 'image': {
        const imgNode = node as Image;
        const sanitized = sanitizeImageUrl(imgNode.url);
        result.push({
          type: 'image',
          url: sanitized.url,
          alt: imgNode.alt || 'Ilustrasi',
          title: imgNode.title || undefined,
          safe: sanitized.safe,
        });
        break;
      }
      case 'html': {
        const clean = sanitizeHtmlNodeToTextOrBreak((node as Html).value);
        if (clean === 'break') {
          result.push({ type: 'break' });
        } else if (clean) {
          result.push({ type: 'text', value: clean });
        }
        break;
      }
      default:
        break;
    }
  }

  return result;
}

const PURE_BLANK_LINE_RE = /^[.\u2026_\-=\s]{5,}$/;
const LABELED_FIELD_RE = /^(.+?):\s*[.\u2026_]{5,}\s*$/;
const PROMPT_VAR_RE = /\[([A-Z0-9_]{2,})\]/g;

export function extractPromptVariables(code: string): string[] {
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  const re = new RegExp(PROMPT_VAR_RE.source, 'g');
  while ((match = re.exec(code)) !== null) {
    found.add(`[${match[1]}]`);
  }
  return Array.from(found);
}

function classifyTableSection(headingHistory: string[]): TableSectionKind {
  const combined = headingHistory.slice(-2).join(' ').toLowerCase();
  if (
    combined.includes('template kosong') ||
    combined.includes('siap pakai') ||
    combined.includes('blank template') ||
    combined.includes('formulir kosong')
  ) {
    return 'blank_template';
  }
  if (
    combined.includes('contoh terisi') ||
    combined.includes('contoh pengerjaan') ||
    combined.includes('ilustrasi') ||
    combined.includes('filled example')
  ) {
    return 'filled_example';
  }
  if (
    combined.includes('daftar field') ||
    combined.includes('definisi field') ||
    combined.includes('aturan perhitungan') ||
    combined.includes('unit &')
  ) {
    return 'field_definition';
  }
  return 'general';
}

function tryParagraphAsSpecialBlocks(paragraph: Paragraph): DocumentBlock[] | null {
  const inlines = convertPhrasing(paragraph.children);
  if (inlines.length === 0) return [];

  // Image-only paragraph (single or consecutive image lines) -> top-level image block(s)
  const nonEmptyInlines = inlines.filter(
    (node) => !(node.type === 'text' && node.value.trim() === '') && node.type !== 'break'
  );
  if (nonEmptyInlines.length > 0 && nonEmptyInlines.every((node) => node.type === 'image')) {
    return nonEmptyInlines.map((img) => {
      const imageNode = img as Extract<InlineNode, { type: 'image' }>;
      return {
        type: 'image',
        url: imageNode.url,
        alt: imageNode.alt,
        title: imageNode.title,
        safe: imageNode.safe,
      };
    });
  }

  // Check if paragraph is a pure answer space or labeled fillable lines
  const plain = inlinesToPlainText(inlines).trim();
  if (!plain) return [];

  const lines = plain.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length > 0 && lines.every((line) => PURE_BLANK_LINE_RE.test(line))) {
    return [
      {
        type: 'answer_space',
        lines: Math.max(2, lines.length),
        style: 'lines',
      },
    ];
  }

  // A labeled writing field can continue on consecutive empty writing lines.
  // Only consume a paragraph when every remaining line is an explicit blank marker.
  if (lines.length > 1 && LABELED_FIELD_RE.test(lines[0]) && lines.slice(1).every((line) => PURE_BLANK_LINE_RE.test(line))) {
    const match = lines[0].match(LABELED_FIELD_RE)!;
    return [{ type: 'answer_space', label: match[1].trim(), lines: lines.length, style: 'lines' }];
  }
  // If every line is `Label: ........` and there is no rich inline formatting other than breaks/text
  const hasOnlyTextOrBreaks = inlines.every((n) => n.type === 'text' || n.type === 'break');
  if (hasOnlyTextOrBreaks && lines.length > 0 && lines.every((line) => LABELED_FIELD_RE.test(line))) {
    return lines.map((line) => {
      const m = line.match(LABELED_FIELD_RE);
      return {
        type: 'answer_space',
        label: m ? m[1].trim() : line,
        lines: 1,
        style: 'field',
      };
    });
  }

  // Also detect single line ending with `Label: .....` even with bold prefix
  if (lines.length === 1 && LABELED_FIELD_RE.test(lines[0])) {
    const m = lines[0].match(LABELED_FIELD_RE);
    return [
      {
        type: 'answer_space',
        label: m ? m[1].trim() : lines[0],
        lines: 1,
        style: 'field',
      },
    ];
  }

  return null;
}

function normalizeListItemCheckAndBlocks(
  item: ListItem,
  convertBlock: (node: Content) => DocumentBlock[]
): ListItemNode {
  const blocks: DocumentBlock[] = [];
  for (const child of item.children) {
    blocks.push(...convertBlock(child as Content));
  }

  let checked: boolean | null = typeof item.checked === 'boolean' ? item.checked : null;

  // Upgrade unicode checkbox characters `☐ ` / `☑ ` / `[ ] ` if author wrote plain list item
  if (checked === null && blocks.length > 0 && blocks[0].type === 'paragraph') {
    const firstPara = blocks[0];
    const firstInline = firstPara.inlines[0];
    if (firstInline && firstInline.type === 'text') {
      const uncheckedMatch = firstInline.value.match(/^\s*(?:☐|\[\s?\])\s+(.*)$/);
      const checkedMatch = firstInline.value.match(/^\s*(?:☑|✅|\[[xX]\])\s+(.*)$/);
      if (uncheckedMatch) {
        checked = false;
        firstPara.inlines[0] = { type: 'text', value: uncheckedMatch[1] };
      } else if (checkedMatch) {
        checked = true;
        firstPara.inlines[0] = { type: 'text', value: checkedMatch[1] };
      }
    }
  }

  return { checked, children: blocks };
}

function mergeAdjacentAnswerSpaces(blocks: DocumentBlock[]): DocumentBlock[] {
  const merged: DocumentBlock[] = [];
  for (const block of blocks) {
    const prev = merged[merged.length - 1];
    if (
      block.type === 'answer_space' &&
      prev?.type === 'answer_space' &&
      block.style === 'lines' &&
      prev.style === 'lines' &&
      !block.label &&
      !prev.label
    ) {
      prev.lines += block.lines;
    } else {
      merged.push(block);
    }
  }
  return merged;
}

function preprocessMarkdown(markdown: string): string {
  // Normalize CRLF, remove BOM, and strip full dangerous <script>/<style>/<iframe> blocks outside code fences
  const normalized = (markdown || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const lines = normalized.split('\n');
  let inFence = false;
  let fenceChar = '';
  const safeLines: string[] = [];

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      safeLines.push(line);
      continue;
    }

    if (inFence) {
      safeLines.push(line);
      continue;
    }

    // Outside code fences: sanitize dangerous raw HTML tags on line if present
    let cleanedLine = line.replace(FULL_DANGEROUS_BLOCK_RE, '');
    if (DANGEROUS_HTML_TAG_RE.test(cleanedLine) || EVENT_HANDLER_RE.test(cleanedLine)) {
      cleanedLine = cleanedLine.replace(/<[^>]+>/g, '');
    }
    safeLines.push(cleanedLine);
  }

  return safeLines.join('\n');
}

export function parseDocument(
  markdown: string,
  options?: {
    fallbackTitle?: string;
    productType?: ProductType;
  }
): DocumentModel {
  const source = preprocessMarkdown(markdown);
  const tree = markdownProcessor.parse(source) as Root;

  const headingIds = new Map<string, number>();
  const tocEntries: TocEntry[] = [];
  const promptBlocks: PromptSnippet[] = [];
  const tableBlocks: ExtractedTable[] = [];
  const headingStack: string[] = [];
  let lastHeadingTitle = options?.fallbackTitle || 'Dokumen Produk';
  let extractedTitle = '';

  function convertBlock(node: Content): DocumentBlock[] {
    switch (node.type) {
      case 'heading': {
        const h = node as Heading;
        const inlines = convertPhrasing(h.children);
        const plainText = inlinesToPlainText(inlines).trim();
        if (!plainText) return [];
        const depth = Math.min(6, Math.max(1, h.depth)) as 1 | 2 | 3 | 4 | 5 | 6;
        const id = slugifyHeading(plainText, headingIds);

        if (depth === 1 && !extractedTitle) {
          extractedTitle = plainText;
        }
        if (depth <= 3) {
          lastHeadingTitle = plainText;
          while (headingStack.length >= depth) {
            headingStack.pop();
          }
          headingStack.push(plainText);
        }
        tocEntries.push({ id, depth, text: plainText });

        return [
          {
            type: 'heading',
            depth,
            id,
            inlines,
            plainText,
          },
        ];
      }

      case 'paragraph': {
        const p = node as Paragraph;
        const special = tryParagraphAsSpecialBlocks(p);
        if (special) return special;
        const inlines = convertPhrasing(p.children);
        if (inlines.length === 0) return [];
        return [{ type: 'paragraph', inlines }];
      }

      case 'list': {
        const list = node as List;
        const items = list.children.map((li) => normalizeListItemCheckAndBlocks(li, convertBlock));
        if (items.length === 0) return [];
        return [
          {
            type: 'list',
            ordered: Boolean(list.ordered),
            start: typeof list.start === 'number' && list.start > 0 ? list.start : 1,
            items,
          },
        ];
      }

      case 'table': {
        const table = node as Table;
        const rowsRaw = table.children as TableRow[];
        if (rowsRaw.length === 0) return [];

        const headerRow = rowsRaw[0];
        const colCount = Math.max(
          headerRow.children.length,
          ...rowsRaw.slice(1).map((r) => r.children.length)
        );
        if (colCount === 0) return [];

        const normalizeRow = (row: TableRow): InlineNode[][] => {
          const cells = row.children.map((cell: TableCell) =>
            convertPhrasing(cell.children)
          );
          while (cells.length < colCount) {
            cells.push([]);
          }
          return cells.slice(0, colCount);
        };

        const align: TextAlignment[] = Array.from({ length: colCount }, (_, idx) => {
          const a = table.align?.[idx];
          return a === 'left' || a === 'center' || a === 'right' ? a : null;
        });

        const headers = normalizeRow(headerRow);
        const rows = rowsRaw.slice(1).map(normalizeRow);

        const sectionKind = classifyTableSection(headingStack);
        const tableTitle = headingStack[headingStack.length - 1] || lastHeadingTitle;
        tableBlocks.push({
          index: tableBlocks.length + 1,
          title: tableTitle,
          sectionKind,
          headers: headers.map((cell) => inlinesToPlainText(cell).trim()),
          rows: rows.map((row) => row.map((cell) => inlinesToPlainText(cell).trim())),
        });

        return [
          {
            type: 'table',
            align,
            headers,
            rows,
          },
        ];
      }

      case 'blockquote': {
        const bq = node as Blockquote;
        const children: DocumentBlock[] = [];
        for (const child of bq.children) {
          children.push(...convertBlock(child as Content));
        }
        if (children.length === 0) return [];
        return [{ type: 'blockquote', children }];
      }

      case 'code': {
        const code = node as Code;
        const lang = (code.lang || 'text').trim().toLowerCase();
        const value = code.value || '';
        const variables = extractPromptVariables(value);
        const headingCue = headingStack.join(' ').toLowerCase();
        const isPromptBlock =
          options?.productType === 'prompt-pack' ||
          headingCue.includes('prompt') || lang === 'prompt' ||
          (options?.productType !== 'ebook' && variables.length > 0);
        const promptTitle =
          headingStack.find((h) => /prompt\s+\d+/i.test(h)) ||
          headingStack[headingStack.length - 1] ||
          `Prompt ${promptBlocks.length + 1}`;

        if (isPromptBlock && value.trim()) {
          promptBlocks.push({
            index: promptBlocks.length + 1,
            title: promptTitle,
            lang,
            content: value,
            variables,
          });
        }

        return [
          {
            type: 'code',
            lang,
            value,
            isPromptBlock,
            promptTitle,
            variables,
          },
        ];
      }

      case 'thematicBreak':
        return [{ type: 'thematicBreak' }];

      case 'html': {
        const clean = sanitizeHtmlNodeToTextOrBreak((node as Html).value);
        if (clean === 'hr') return [{ type: 'thematicBreak' }];
        if (clean === 'break' || !clean) return [];
        return [{ type: 'paragraph', inlines: [{ type: 'text', value: clean }] }];
      }

      default:
        return [];
    }
  }

  const rawBlocks: DocumentBlock[] = [];
  for (const child of tree.children) {
    rawBlocks.push(...convertBlock(child as Content));
  }

  const blocks = mergeAdjacentAnswerSpaces(rawBlocks);
  const title = extractedTitle || options?.fallbackTitle || 'Produk Digital';

  return {
    title,
    blocks,
    tocEntries,
    promptBlocks,
    tableBlocks,
  };
}

export function sanitizeExportFilename(title: string, extension: string): string {
  const ext = extension.replace(/^\.+/, '').toLowerCase() || 'pdf';
  const normalized = (title || 'Produk_Digital')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 80);

  const base = normalized || 'Produk_Digital';
  return `${base}.${ext}`;
}
