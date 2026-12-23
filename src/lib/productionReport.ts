import { isArtifactQCCurrent } from "./productionArtifactQC";
import { isContentReportCurrent } from './contentQuality';
import { isEditorialReportCurrent } from './editorialQuality';
import { productForItem, resultFingerprint, type WorkRevision } from "./productionWorkspace";
import { evaluateItemQuality } from "./productionQuality";
import { ACS, APF, fingerprint, invariant, validateReport, version, wrap,
  type Envelope, type ProductionResult, type Report } from "./productionWire";
import type { Product, Project } from "../types";

export type SavedReport = { signature: string; envelope: Envelope<Report> };

const summaryHeading = /^(?:ringkasan(?: produk)?|ikhtisar|rangkuman|summary|overview|executive summary|abstract)$/i;
const navigationHeading = /^(?:daftar isi|table of contents)$/i;
const plainText = (line: string) => line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/<[^>]*>/g, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();

export function describeStoredProduct(content: string): Pick<ProductionResult, "productSummary" | "scope"> {
  const headings = new Set<string>();
  const paragraphs: { text: string; summary: boolean }[] = [];
  let lines: string[] = [];
  let fenced = false;
  let section = "";
  const flush = () => {
    const text = plainText(lines.join(" "));
    if (text.length >= 60 && !navigationHeading.test(section) && !/https?:\/\/|\b(?:Bearer|api[_ -]?key|token)\s*[:=]/i.test(text)) {
      paragraphs.push({ text, summary: summaryHeading.test(section) });
    }
    lines = [];
  };
  for (const line of content.split(/\r?\n/)) {
    if (/^ {0,3}(?:```|~~~)/.test(line)) { flush(); fenced = !fenced; continue; }
    if (fenced) continue;
    const heading = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      section = plainText(heading[2]);
      if (heading[1].length > 1 && section && section.length <= 100 &&
        !summaryHeading.test(section) && !navigationHeading.test(section)) headings.add(section);
      continue;
    }
    if (!line.trim() || /^\s*(?:[-*+]\s|\d+[.)]\s|>|\|)|^(?: {4}|\t)/.test(line)) { flush(); continue; }
    lines.push(line);
  }
  flush();
  const paragraph = paragraphs.find(p => p.summary) ?? paragraphs[0];
  const excerpt = paragraph && (paragraph.text.length <= 280 ? paragraph.text : paragraph.text.slice(0, 280).replace(/\s+\S*$/, "") + "…");
  return {
    ...(excerpt && excerpt !== plainText(content) ? { productSummary: excerpt } : {}),
    ...(headings.size ? { scope: [...headings].slice(0, 8).join(" · ") } : {}),
  };
}

export async function prepareReport(project: Project, products: Product[], packageIds: string[]) {
  const ws = project.productionWorkspace;
  invariant(ws, "Workspace produksi tidak ditemukan.");
  const revision = ws.revisions[ws.active];
  const plan = revision.envelope.payload;
  invariant(project.sourceCreativeProjectId === plan.sourceProject.id && project.ecosystemProjectId === plan.ecosystemProjectId,
    "Identitas workspace berubah.");
  const results: ProductionResult[] = await Promise.all(plan.items.map(async planItem => {
    const { itemId } = planItem;
    const work = revision.items[itemId];
    invariant(work, "Status item tidak tersedia.");
    const base = { itemId, status: work.status, fulfillment: work.fulfillment };
    if (work.status !== "ready") return base;
    const assessment = evaluateItemQuality({
      projectId: project.id,
      item: planItem,
      work,
      products,
      allWorkItems: revision.items,
    });
    const product = productForItem(project.id, work, products);
    if ((product && product.type !== "ebook" && !await isArtifactQCCurrent(work.artifactQC, product, project.brandIntelligence, planItem)) || !assessment.readyAllowed || (work.fulfillment !== "external" && !product) || await resultFingerprint(work, product) !== work.resultFingerprint || (product?.type === "ebook" && (!await isEditorialReportCurrent(work.editorialQC,product,project.brandIntelligence) || !await isContentReportCurrent(work.contentQC,product,project.brandIntelligence,planItem)))) {
      return { ...base, status: "needs_review" };
    }
    if (!product) return { ...base, resultRevisionId: work.resultRevisionId, externalNote: work.externalNote };
    return { ...base, resultRevisionId: work.resultRevisionId, product: { id: product.id, title: product.title, type: product.type },
      ...describeStoredProduct(product.content),
      readiness: { content: !!product.content.trim(), cover: !!product.coverImage,
        audioPreview: !!product.audioUrl, marketingKit: !!product.marketingKit?.trim() },
    };
  }));
  const value = {
    targetProject: { id: plan.sourceProject.id }, sourceProject: { id: project.id },
    ecosystemProjectId: plan.ecosystemProjectId, productionPlanId: plan.productionPlanId, offerRevisionId: plan.offerRevisionId,
    selectedPackageIds: packageIds, results, offerSnapshot: plan,
  };
  const signature = await fingerprint(value);
  const existing = revision.report;
  const envelope: Envelope<Report> = existing?.signature === signature ? existing.envelope : {
    type: "alco.forge-to-creative", version, sourceApp: APF, targetApp: ACS, handoffId: crypto.randomUUID(),
    correlationId: revision.envelope.handoffId,
    createdAt: new Date(Math.max(Date.now(), existing ? Date.parse(existing.envelope.createdAt) + 1 : 0)).toISOString(),
    payload: { ...value, reportId: crypto.randomUUID() },
  };
  validateReport(envelope.payload);
  const saved: WorkRevision = { ...revision, report: { signature, envelope } };
  return { raw: await wrap(envelope), project: { ...project, productionWorkspace: {
    ...ws, revisions: { ...ws.revisions, [ws.active]: saved },
  } } };
}
