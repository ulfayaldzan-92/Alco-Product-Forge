/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  inlinesToPlainText,
  parseDocument,
  type DocumentBlock,
  type DocumentModel,
  type ListItemNode,
} from "./documentIr";
import { PRODUCT_PROFILES } from "./productProfiles";
import { productTypes, type Item } from "./productionWire";
import type { WorkItem } from "./productionWorkspace";
import type { Product, ProductType } from "../types";

export type PromisedOutputFormat = "PDF" | "TXT" | "XLSX" | "DOCX";

export type QualityCheckId =
  | "non_empty_content"
  | "correct_item_binding"
  | "product_type_structure"
  | "promised_output_formats";

export interface QualityCheckResult {
  id: QualityCheckId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface OutputFormatAvailability {
  format: PromisedOutputFormat;
  contentValid: boolean;
  fileGenerated: boolean;
  available: boolean;
  detail: string;
}

export interface ItemQualityAssessment {
  readyAllowed: boolean;
  itemTitle?: string;
  productType?: ProductType;
  boundProductId?: string;
  checks: QualityCheckResult[];
  outputFormats: OutputFormatAvailability[];
  failureReasons: string[];
}

export function getPromisedOutputFormats(
  productType?: ProductType,
  item?: Pick<Item, "title" | "description">,
): PromisedOutputFormat[] {
  switch (productType) {
    case "prompt-pack":
      return ["PDF", "TXT"];
    case "template-pack": {
      const briefText = `${item?.title || ""} ${item?.description || ""}`.toLowerCase();
      const explicitlyMentionsDocx =
        briefText.includes("docx") || briefText.includes("word") || briefText.includes("dokumen word");
      return explicitlyMentionsDocx ? ["PDF", "XLSX", "DOCX"] : ["PDF", "XLSX"];
    }
    default:
      return productType ? ["PDF"] : [];
  }
}

type HeadingBlock = Extract<DocumentBlock, { type: "heading" }>;
type ParagraphBlock = Extract<DocumentBlock, { type: "paragraph" }>;
type ListBlock = Extract<DocumentBlock, { type: "list" }>;
type AnswerSpaceBlock = Extract<DocumentBlock, { type: "answer_space" }>;

function walkBlocks(blocks: DocumentBlock[], visit: (block: DocumentBlock) => void): void {
  for (const block of blocks) {
    visit(block);
    if (block.type === "blockquote") {
      walkBlocks(block.children, visit);
    } else if (block.type === "list") {
      for (const listItem of block.items) {
        walkBlocks(listItem.children, visit);
      }
    }
  }
}

function collectListItems(blocks: DocumentBlock[]): ListItemNode[] {
  const listItems: ListItemNode[] = [];
  walkBlocks(blocks, block => {
    if (block.type === "list") {
      listItems.push(...block.items);
    }
  });
  return listItems;
}

function countVisibleWords(blocks: DocumentBlock[]): number {
  const chunks: string[] = [];
  walkBlocks(blocks, block => {
    switch (block.type) {
      case "heading":
        chunks.push(block.plainText);
        break;
      case "paragraph":
        chunks.push(inlinesToPlainText(block.inlines));
        break;
      case "code":
        chunks.push(block.value);
        break;
      case "table":
        chunks.push(block.headers.map(h => inlinesToPlainText(h)).join(" "));
        for (const row of block.rows) {
          chunks.push(row.map(c => inlinesToPlainText(c)).join(" "));
        }
        break;
      case "answer_space":
        if (block.label) chunks.push(block.label);
        break;
      default:
        break;
    }
  });
  const text = chunks.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

function evaluateStructureForType(
  productType: ProductType,
  model: DocumentModel,
  visibleWords: number,
  config?: Product["productionConfig"],
): { passed: boolean; reasons: string[]; detail: string } {
  const headings: HeadingBlock[] = [];
  const paragraphs: ParagraphBlock[] = [];
  const lists: ListBlock[] = [];
  const answerSpaces: AnswerSpaceBlock[] = [];

  walkBlocks(model.blocks, block => {
    if (block.type === "heading") headings.push(block);
    else if (block.type === "paragraph") paragraphs.push(block);
    else if (block.type === "list") lists.push(block);
    else if (block.type === "answer_space") answerSpaces.push(block);
  });

  const subheadings = headings.filter(h => h.depth >= 2);
  const deepSubheadings = headings.filter(h => h.depth >= 3);
  const orderedLists = lists.filter(l => l.ordered);
  const listItems = collectListItems(model.blocks);
  const taskItems = listItems.filter(li => li.checked !== null);
  const tables = model.tableBlocks;
  const promptBlocks = model.promptBlocks;
  const reasons: string[] = [];

  if (headings.length < 1) {
    reasons.push("Dokumen belum memiliki heading judul Markdown (#).");
  }

  switch (productType) {
    case "checklist": {
      if (subheadings.length < 2) {
        reasons.push("Struktur Audit Checklist membutuhkan minimal 2 subbagian/kategori (heading ##).");
      }
      if (taskItems.length < 2) {
        reasons.push("Struktur Audit Checklist wajib memuat minimal 2 butir periksa berkotak centang (- [ ] ...).");
      }
      break;
    }

    case "workbook": {
      if (subheadings.length < 2) {
        reasons.push("Struktur Interactive Workbook membutuhkan minimal 2 subbagian latihan/tujuan (heading ##).");
      }
      if (answerSpaces.length < 1 && tables.length < 1) {
        reasons.push("Struktur Interactive Workbook belum memuat ruang jawaban (garis isian/field ..... atau tabel latihan).");
      }
      if (paragraphs.length < 1 && lists.length < 1) {
        reasons.push("Struktur Interactive Workbook belum memuat instruksi atau pertanyaan latihan.");
      }
      break;
    }

    case "template-pack": {
      if (subheadings.length < 2) {
        reasons.push("Struktur Operational Templates membutuhkan minimal 2 subbagian (petunjuk dan template).");
      }
      if (tables.length < 1 || !tables.some(t => t.headers.filter(Boolean).length >= 2)) {
        reasons.push("Struktur Operational Templates wajib memuat minimal 1 tabel template Markdown berkolom jelas.");
      }
      break;
    }

    case "sop": {
      if (subheadings.length < 3) {
        reasons.push("Struktur Enterprise SOP membutuhkan minimal 3 subbagian (tujuan, peran, prosedur/kontrol).");
      }
      const hasProceduralStepCue =
        orderedLists.length >= 1 ||
        headings.some(h => /\b(langkah|tahap|prosedur|step)\b/i.test(h.plainText));
      if (!hasProceduralStepCue) {
        reasons.push("Struktur Enterprise SOP belum memuat langkah prosedur berurutan.");
      }
      if (lists.length < 1 && tables.length < 1) {
        reasons.push("Struktur Enterprise SOP belum memuat daftar tindakan atau tabel kontrol/peran.");
      }
      break;
    }

    case "prompt-pack": {
      if (subheadings.length < 2) {
        reasons.push("Struktur Expert Prompt Pack membutuhkan minimal 2 subbagian (panduan/indeks dan prompt).");
      }
      if (promptBlocks.length < 1) {
        reasons.push("Struktur Expert Prompt Pack wajib memuat minimal 1 blok prompt siap salin (```text ... ```).");
      }
      if (paragraphs.length < 1 && lists.length < 1 && tables.length < 1) {
        reasons.push("Struktur Expert Prompt Pack belum memuat panduan penggunaan atau keterangan variabel.");
      }
      break;
    }

    case "mini-course": {
      if (subheadings.length < 3) {
        reasons.push("Struktur Mini Course membutuhkan minimal 3 subbagian (tujuan/kurikulum, modul, dan evaluasi/rangkuman).");
      }
      if (paragraphs.length < 2 && visibleWords < 40) {
        reasons.push("Materi inti Mini Course masih terlalu singkat.");
      }
      if (lists.length < 1 && tables.length < 1 && deepSubheadings.length < 1) {
        reasons.push("Struktur Mini Course belum memuat aktivitas praktis, evaluasi, atau subbagian modul (###).");
      }
      break;
    }

    case "lead-magnet": {
      if (subheadings.length < 2) {
        reasons.push("Struktur Lead Magnet membutuhkan minimal 2 subbagian (masalah/solusi dan langkah praktis).");
      }
      if (lists.length < 1 && tables.length < 1) {
        reasons.push("Struktur Lead Magnet belum memuat daftar langkah praktis atau alat bantu ringkas.");
      }
      if (paragraphs.length < 1 || visibleWords < 25) {
        reasons.push("Isi Lead Magnet masih terlalu singkat untuk langsung menyelesaikan masalah audiens.");
      }
      break;
    }

    case "ebook":
    default: {
      if (subheadings.length < 2) {
        reasons.push("Struktur Ebook Premium membutuhkan minimal 2 subbagian/bab (heading ## atau lebih dalam).");
      }
      if (paragraphs.length < 2 || visibleWords < 40) {
        reasons.push("Isi bacaan Ebook Premium masih terlalu singkat atau belum memiliki paragraf materi yang memadai.");
      }
      break;
    }
  }

  // Check the actual requested quantities for newly generated products.
  // Existing products without a saved configuration retain the legacy structural checks.
  if (config) {
    const groups = (pattern: RegExp) => {
      const result: DocumentBlock[][] = [];
      let current: DocumentBlock[] | undefined;
      let depth = 0;
      for (const block of model.blocks) {
        if (block.type === "heading" && block.depth <= depth) current = undefined;
        if (block.type === "heading" && pattern.test(block.plainText)) {
          current = []; result.push(current); depth = block.depth;
        } else if (current) current.push(block);
      }
      return result;
    };
    const exact = (actual: number, expected: number, label: string) => {
      if (Number.isInteger(expected) && expected > 0 && actual !== expected)
        reasons.push(label + ": " + actual + " dari " + expected + " yang dikonfigurasi.");
    };
    const has = (blocks: DocumentBlock[], pattern: RegExp) =>
      blocks.some(b => b.type === "heading" && pattern.test(b.plainText));
    const requireHeadings = (blocks: DocumentBlock[], checks: [RegExp, string][]) => {
      for (const [pattern, label] of checks) if (!has(blocks, pattern)) reasons.push("Bagian wajib belum ditemukan: " + label + ".");
    };
    const perGroup = (pattern: RegExp, expected: number, label: string, inspect: (blocks: DocumentBlock[], index: number) => void) => {
      const sections = groups(pattern);
      exact(sections.length, expected, label);
      sections.forEach(inspect);
    };
    switch (productType) {
      case "ebook": exact(groups(/^(?:bab|chapter)\s+\d+\b/i).length, config.chapters, "Jumlah bab"); break;
      case "checklist":
        perGroup(/^(?:kategori|category)\s+\d+\b/i, config.checklistCategories, "Jumlah kategori", (blocks,i) =>
          exact(collectListItems(blocks).filter(x => typeof x.checked === "boolean").length, config.itemsPerCategory, "Butir kategori " + (i+1)));
        requireHeadings(model.blocks, [[/rekap|summary|recap/i,"Rekap pemeriksaan"], ...(config.includeFollowUp ? [[/tindak lanjut|follow.up/i,"Tindak lanjut"]] as [RegExp,string][] : [])]);
        break;
      case "workbook":
        perGroup(/^(?:latihan|exercise)\s+\d+\b/i, config.workbookExercises, "Jumlah latihan", (blocks,i) => {
          requireHeadings(blocks, [[/instruksi|instruction/i,"Instruksi latihan "+(i+1)],[/contoh|example/i,"Contoh latihan "+(i+1)]]);
          const answer = blocks.findIndex(b => b.type === "heading" && /ruang jawaban|answer space/i.test(b.plainText));
          const body = answer < 0 ? [] : blocks.slice(answer+1);
          if (!body.some(b => b.type === "answer_space" || (b.type === "table" && b.rows.some(row => row.some(c => !inlinesToPlainText(c).trim())))))
            reasons.push("Ruang jawaban nyata belum ditemukan pada latihan "+(i+1)+".");
        });
        requireHeadings(model.blocks, [[/refleksi|reflection/i,"Refleksi"]]);
        break;
      case "template-pack":
        perGroup(/^(?:template)\s+\d+\b/i, config.templateCount, "Jumlah template", (blocks,i) => {
          const blank = blocks.findIndex(b => b.type === "heading" && /kosong|blank/i.test(b.plainText));
          const sample = blocks.findIndex(b => b.type === "heading" && /contoh|example/i.test(b.plainText));
          if (blank < 0 || sample <= blank || !blocks.slice(blank+1,sample).some(b => b.type === "table" && b.rows.some(row => row.some(c => !inlinesToPlainText(c).trim()))) || !blocks.slice(sample+1).some(b => b.type === "table" && b.rows.some(row => row.filter(c=>inlinesToPlainText(c).trim()).length>=2)))
            reasons.push("Template "+(i+1)+" perlu tabel kosong dan contoh terisi yang terpisah.");
        });
        requireHeadings(model.blocks, [[/field|unit|kolom/i,"Definisi field dan unit"]]);
        break;
      case "sop":
        exact(groups(/^(?:langkah|step)\s+\d+\b/i).length, config.sopSteps, "Jumlah langkah SOP");
        requireHeadings(model.blocks, [[/versi|version/i,"Kontrol versi"],[/ruang lingkup|scope/i,"Ruang lingkup"],[/peran|role/i,"Peran"],[/prasyarat|prerequisite/i,"Prasyarat"],[/titik kontrol|checkpoint/i,"Kontrol"],[/eskalasi|escalation/i,"Eskalasi"],[/rekaman|record/i,"Rekaman kerja"]]);
        break;
      case "prompt-pack":
        exact(promptBlocks.length, config.promptCount, "Jumlah blok prompt");
        perGroup(/^prompt\s+\d+\b/i, config.promptCount, "Jumlah bagian prompt", (blocks,i) => {
          requireHeadings(blocks, [[/variabel|variable/i,"Variabel prompt "+(i+1)],[/cara pakai|usage/i,"Cara pakai prompt "+(i+1)], ...(config.includePromptExamples ? [[/contoh|example/i,"Contoh prompt "+(i+1)]] as [RegExp,string][] : [])]);
          if (!blocks.some(b=>b.type==="code" && b.value.trim())) reasons.push("Blok prompt "+(i+1)+" kosong atau hilang.");
        });
        requireHeadings(model.blocks, [[/batasan|limitation/i,"Batasan penggunaan"]]);
        break;
      case "mini-course":
        perGroup(/^(?:modul|module)\s+\d+\b/i, config.modules, "Jumlah modul", (blocks,i) =>
          requireHeadings(blocks, [[/tujuan|objective/i,"Tujuan modul "+(i+1)],[/materi|lesson|content/i,"Materi modul "+(i+1)],[/aktivitas|activity|praktik/i,"Aktivitas modul "+(i+1)]]));
        requireHeadings(model.blocks, [[/evaluasi|assessment|evaluation/i,"Evaluasi"],[/rangkuman|summary/i,"Rangkuman"]]);
        break;
      case "lead-magnet":
        requireHeadings(model.blocks, [[/masalah|problem/i,"Masalah"],[/solusi|solution/i,"Solusi"],[/langkah|step/i,"Langkah praktis"],[/contoh|example|alat bantu|tool/i,"Contoh atau alat bantu"]]);
        break;
    }
  }
  const label = PRODUCT_PROFILES[productType]?.label || productType;
  return {
    passed: reasons.length === 0,
    reasons,
    detail:
      reasons.length === 0
        ? `Struktur ${label} lengkap (${subheadings.length} subbagian, ${visibleWords} kata).`
        : reasons.join(" "),
  };
}

function evaluateOutputFormats(
  product: Product,
  model: DocumentModel,
  visibleWords: number,
  item?: Pick<Item, "title" | "description">,
): OutputFormatAvailability[] {
  const promised = getPromisedOutputFormats(product.type, item);
  const hasValidContent = model.blocks.length > 0 && visibleWords >= 3;

  return promised.map(format => {
    switch (format) {
      case "PDF": {
        const contentValid = hasValidContent;
        const fileGenerated = false;
        const available = false;
        return {
          format,
          contentValid,
          fileGenerated,
          available,
          detail: contentValid
            ? "Prasyarat konten PDF terpenuhi dan file siap dirender."
            : "Format PDF belum tersedia karena konten masih kosong.",
        };
      }
      case "TXT": {
        const validPrompts = model.promptBlocks.filter(p => p.content.trim().length > 0);
        const contentValid = validPrompts.length >= 1;
        const fileGenerated = false;
        const available = false;
        return {
          format,
          contentValid,
          fileGenerated,
          available,
          detail: contentValid
            ? `Prasyarat TXT terpenuhi (${validPrompts.length} blok prompt siap diekspor).`
            : "Format TXT belum tersedia karena tidak ditemukan blok prompt siap salin (```text ... ```).",
        };
      }
      case "XLSX": {
        const validTables = model.tableBlocks.filter(t => t.headers.filter(Boolean).length >= 2);
        const contentValid = validTables.length >= 1;
        const fileGenerated = false;
        const available = false;
        return {
          format,
          contentValid,
          fileGenerated,
          available,
          detail: contentValid
            ? `Prasyarat XLSX terpenuhi (${validTables.length} tabel template siap diekspor).`
            : "Format XLSX belum tersedia karena belum ada tabel template Markdown berkolom jelas.",
        };
      }
      case "DOCX": {
        const contentValid = model.blocks.length >= 2 && model.tableBlocks.length >= 1;
        const fileGenerated = false;
        const available = false;
        return {
          format,
          contentValid,
          fileGenerated,
          available,
          detail: contentValid
            ? "Prasyarat DOCX terpenuhi dan dokumen siap diekspor."
            : "Format DOCX belum tersedia karena struktur bagian dan tabel template belum lengkap.",
        };
      }
    }
  });
}

export function evaluateItemQuality(options: {
  projectId: string;
  item?: { itemId: string; title?: string; description?: string };
  work?: WorkItem;
  products: Product[];
  allWorkItems?: Record<string, WorkItem>;
}): ItemQualityAssessment {
  const { projectId, item, work, products, allWorkItems } = options;
  const itemTitle = item?.title;

  if (!work) {
    const missingReason = "Item produksi belum memiliki konfigurasi pemenuhan.";
    return {
      readyAllowed: false,
      itemTitle,
      checks: [
        { id: "non_empty_content", label: "Konten tidak kosong", passed: false, detail: missingReason },
        { id: "correct_item_binding", label: "Tersimpan pada item yang tepat", passed: false, detail: missingReason },
        { id: "product_type_structure", label: "Kelengkapan struktur ProductType", passed: false, detail: missingReason },
        { id: "promised_output_formats", label: "Format output yang dijanjikan", passed: false, detail: missingReason },
      ],
      outputFormats: [],
      failureReasons: [missingReason],
    };
  }

  // External fulfillment path (no APF document generated inside Product Forge)
  if (work.fulfillment === "external") {
    const hasNote = Boolean(work.externalNote?.trim());
    const cleanBinding = !work.productId && !work.productType;
    const checks: QualityCheckResult[] = [
      {
        id: "non_empty_content",
        label: "Catatan/bukti eksternal terisi",
        passed: hasNote,
        detail: hasNote
          ? "Bukti/catatan pemenuhan eksternal tersedia."
          : "Catatan atau bukti pemenuhan eksternal masih kosong.",
      },
      {
        id: "correct_item_binding",
        label: "Terikat pada jalur item yang tepat",
        passed: cleanBinding,
        detail: cleanBinding
          ? "Item eksternal tidak bercampur dengan produk APF."
          : "Item eksternal tidak boleh memiliki referensi produk APF.",
      },
      {
        id: "product_type_structure",
        label: "Kelengkapan struktur ProductType",
        passed: true,
        detail: "Item eksternal tidak memakai struktur dokumen APF.",
      },
      {
        id: "promised_output_formats",
        label: "Format output yang dijanjikan",
        passed: hasNote,
        detail: hasNote
          ? "Pemenuhan eksternal dikonfirmasi via catatan pengguna."
          : "Catatan bukti pemenuhan eksternal belum tersedia.",
      },
    ];
    const failureReasons = Array.from(new Set(checks.filter(c => !c.passed).map(c => c.detail)));
    return {
      readyAllowed: failureReasons.length === 0,
      itemTitle,
      checks,
      outputFormats: [],
      failureReasons,
    };
  }

  // APF fulfillment paths (produce_apf or existing_apf)
  const expectedProductId =
    work.fulfillment === "produce_apf" ? work.reservedProductId : work.productId;
  const candidateById = expectedProductId
    ? products.find(p => p.id === expectedProductId)
    : undefined;

  // Check 2: Item & Project & ProductType binding
  let bindingPassed = true;
  let bindingReason = "";

  if (!work.productType || !productTypes.includes(work.productType)) {
    bindingPassed = false;
    bindingReason = "Format produk item belum ditentukan di Product Configurator.";
  } else if (!expectedProductId) {
    bindingPassed = false;
    bindingReason =
      work.fulfillment === "produce_apf"
        ? "Item belum memiliki ID produk yang diproduksi pada sesi ini."
        : "Produk APF existing belum dipilih untuk item ini.";
  } else if (!candidateById) {
    bindingPassed = false;
    bindingReason = `Produk tersimpan untuk item ini (${expectedProductId}) tidak ditemukan di Product Library.`;
  } else if (work.fulfillment === "produce_apf" && candidateById.projectId !== projectId) {
    bindingPassed = false;
    bindingReason = `Produk "${candidateById.title}" tersimpan di proyek lain dan bukan milik proyek aktif.`;
  } else if (candidateById.type !== work.productType) {
    bindingPassed = false;
    bindingReason = `Format produk tersimpan (${PRODUCT_PROFILES[candidateById.type]?.label || candidateById.type}) tidak sesuai dengan format item (${PRODUCT_PROFILES[work.productType].label}).`;
  } else if (allWorkItems && item?.itemId && work.fulfillment === "produce_apf") {
    const conflictingItem = Object.entries(allWorkItems).find(
      ([otherId, otherWork]) =>
        otherId !== item.itemId &&
        otherWork.fulfillment === "produce_apf" &&
        otherWork.reservedProductId === expectedProductId,
    );
    if (conflictingItem) {
      bindingPassed = false;
      bindingReason = `ID produk (${expectedProductId}) terikat ke lebih dari satu item produksi (${conflictingItem[0]}).`;
    }
  }

  const boundProduct = bindingPassed ? candidateById : undefined;
  const inspectableProduct = boundProduct ?? candidateById;

  // Parse document via unified Q3/Q4 Document IR
  const inspectionType: ProductType | undefined =
    work.productType && productTypes.includes(work.productType)
      ? work.productType
      : inspectableProduct?.type;

  const model = inspectableProduct?.content.trim()
    ? parseDocument(inspectableProduct.content, {
        fallbackTitle: inspectableProduct.title || itemTitle,
        productType: inspectionType,
      })
    : null;
  const visibleWords = model ? countVisibleWords(model.blocks) : 0;

  // Check 1: Non-empty content
  let nonEmptyPassed = false;
  let nonEmptyDetail = "";
  if (!inspectableProduct) {
    nonEmptyDetail = "Produk untuk item ini belum tersimpan atau belum memiliki konten.";
  } else if (!inspectableProduct.content.trim()) {
    nonEmptyDetail = "Konten produk masih kosong. Lengkapi isi produk sebelum mengonfirmasi siap.";
  } else if (!model || model.blocks.length === 0 || visibleWords < 3) {
    nonEmptyDetail = "Konten produk tidak memuat teks materi yang memadai.";
  } else {
    nonEmptyPassed = true;
    nonEmptyDetail = `Konten tersedia (${visibleWords} kata terbaca).`;
  }

  // Check 3: Structure matching ProductType
  let structurePassed = false;
  let structureDetail = "";
  if (!inspectionType) {
    structureDetail = "Format ProductType belum ditetapkan sehingga struktur tidak dapat diverifikasi.";
  } else if (!model || visibleWords < 3) {
    structureDetail = `Struktur ${PRODUCT_PROFILES[inspectionType].label} belum dapat diperiksa karena konten masih kosong.`;
  } else {
    const struct = evaluateStructureForType(inspectionType, model, visibleWords, inspectableProduct?.productionConfig);
    structurePassed = struct.passed;
    structureDetail = struct.detail;
  }

  // Check 4: Promised output formats availability (distinguishing promised formats vs supported)
  const outputFormats =
    inspectionType && inspectableProduct && model
      ? evaluateOutputFormats({ ...inspectableProduct, type: inspectionType }, model, visibleWords, item ? { title: item.title ?? "", description: item.description ?? "" } : undefined)
      : getPromisedOutputFormats(inspectionType, item ? { title: item.title ?? "", description: item.description ?? "" } : undefined).map(format => ({
          format,
          contentValid: false,
          fileGenerated: false,
          available: false,
          detail: `Format ${format} belum tersedia karena konten produk belum lengkap.`,
        }));

  const formatsPassed =
    outputFormats.length > 0 && outputFormats.every(entry => entry.contentValid);
  const missingFormatDetails = outputFormats
    .filter(entry => !entry.contentValid)
    .map(entry => entry.detail);
  const formatsDetail = formatsPassed
    ? `Prasyarat konten format output terpenuhi; artefak diperiksa saat konfirmasi (${outputFormats.map(f => f.format).join(", ")}).`
    : missingFormatDetails.join(" ") || "Format output yang dijanjikan belum tersedia.";

  const checks: QualityCheckResult[] = [
    {
      id: "non_empty_content",
      label: "Konten tidak kosong",
      passed: nonEmptyPassed,
      detail: nonEmptyDetail,
    },
    {
      id: "correct_item_binding",
      label: "Tersimpan pada item yang tepat",
      passed: bindingPassed,
      detail: bindingPassed
        ? `Tersimpan dan terikat ke item dengan format ${PRODUCT_PROFILES[work.productType!].label}.`
        : bindingReason,
    },
    {
      id: "product_type_structure",
      label: "Kelengkapan struktur ProductType",
      passed: structurePassed,
      detail: structureDetail,
    },
    {
      id: "promised_output_formats",
      label: "Format output yang dijanjikan",
      passed: formatsPassed,
      detail: formatsDetail,
    },
  ];

  const failureReasons = Array.from(
    new Set(checks.filter(check => !check.passed).map(check => check.detail)),
  );

  return {
    readyAllowed: failureReasons.length === 0,
    itemTitle,
    productType: inspectionType,
    boundProductId: boundProduct?.id,
    checks,
    outputFormats,
    failureReasons,
  };
}

export function formatQualityFailureMessage(assessment: ItemQualityAssessment): string {
  if (assessment.readyAllowed) return "";
  const header = assessment.itemTitle
    ? `Pemeriksaan kualitas "${assessment.itemTitle}" belum lolos:`
    : "Pemeriksaan kualitas belum lolos:";
  const list = assessment.failureReasons.map(reason => `- ${reason}`).join("\n");
  return `${header}\n${list}\nDraft dan hasil produksi tetap tersimpan, dan status belum dinyatakan siap jual.`;
}
