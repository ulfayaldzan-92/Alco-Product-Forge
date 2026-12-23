import type { Product, BrandIntelligence } from "../types";
import { generateProductPdf } from "./documentPdf";
import { generateTemplateXlsx, generateProductDocx, generatePromptPackText } from "./documentExports";
import { editorialQCKey } from "./editorialQuality";
import { getPromisedOutputFormats, type PromisedOutputFormat } from "./productionQuality";
import { fingerprint } from "./productionWire";
import ExcelJS from "exceljs";

export const ARTIFACT_QC_VERSION = 2;
export type ArtifactQCReport = { version: number; key: string; formats: PromisedOutputFormat[]; checkedAt: number };
type Scope = { title: string; description?: string };
const keyFor = async (product: Product, brand: BrandIntelligence, scope?: Scope) =>
  fingerprint({ version: ARTIFACT_QC_VERSION, render: await editorialQCKey(product, brand), formats: getPromisedOutputFormats(product.type, scope ? {title:scope.title,description:scope.description??""} : undefined) });

export async function runArtifactQC(product: Product, brand: BrandIntelligence, scope?: Scope): Promise<ArtifactQCReport> {
  const formats = getPromisedOutputFormats(product.type, scope ? {title:scope.title,description:scope.description??""} : undefined);
  const fail = (format: string) => { throw Error("Validasi artefak " + format + " gagal. Draft tetap tersimpan."); };
  const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  for (const format of formats) {
    if (format === "PDF") {
      for (const layout of ["a4", "mobile"] as const) {
        const result = await generateProductPdf({ product, brandName: brand.brand_name, brandKit: brand.editorialKit, niche: brand.niche, watermark: "", format: layout });
        const xref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(decode(result.bytes.slice(-1024)));
        const pages = result.editorialDiagnostics?.pages;
        if (!decode(result.bytes.slice(0, 8)).startsWith("%PDF-") || !xref ||
            decode(result.bytes.slice(Number(xref[1]), Number(xref[1])+4)) !== "xref" ||
            result.pageCount < 1 || result.pdf.getNumberOfPages() !== result.pageCount ||
            !pages || pages.length !== result.pageCount || pages.some(p => !p.hasBody) ||
            result.editorialDiagnostics?.brokenDiagramFallbacks) fail("PDF " + layout);
      }
    } else if (format === "TXT") {
      const result = generatePromptPackText({ product, brandName: brand.brand_name });
      if (!result.bytes.length || !/\[#1\]/.test(decode(result.bytes))) fail(format);
    } else {
      const result = format === "XLSX" ? await generateTemplateXlsx({ product, brandName: brand.brand_name }) : await generateProductDocx({ product, brandName: brand.brand_name });
      const entries = decode(result.bytes);
      if (result.bytes[0] !== 80 || result.bytes[1] !== 75 || !entries.includes("[Content_Types].xml")) fail(format);
      if (format === "XLSX") {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(result.bytes as unknown as ExcelJS.Buffer);
        if (workbook.worksheets.length < 2 || !workbook.worksheets.some(s=>s.actualRowCount>1)) fail(format);
      } else if (!entries.includes("word/document.xml")) fail(format);
    }
  }
  return { version: ARTIFACT_QC_VERSION, key: await keyFor(product, brand, scope), formats, checkedAt: Date.now() };
}

export async function isArtifactQCCurrent(report: ArtifactQCReport | undefined, product: Product, brand: BrandIntelligence, scope?: Scope) {
  return Boolean(report?.version === ARTIFACT_QC_VERSION && Array.isArray(report.formats) &&
    JSON.stringify(report.formats) === JSON.stringify(getPromisedOutputFormats(product.type, scope ? {title:scope.title,description:scope.description??""} : undefined)) &&
    report.key === await keyFor(product, brand, scope));
}
