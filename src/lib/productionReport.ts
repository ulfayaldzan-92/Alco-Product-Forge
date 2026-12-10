import { productForItem, resultFingerprint, type WorkRevision } from "./productionWorkspace";
import { ACS, APF, fingerprint, invariant, validateReport, version, wrap,
  type Envelope, type ProductionResult, type Report } from "./productionWire";
import type { Product, Project } from "../types";

export type SavedReport = { signature: string; envelope: Envelope<Report> };

export async function prepareReport(project: Project, products: Product[], packageIds: string[]) {
  const ws = project.productionWorkspace;
  invariant(ws, "Workspace produksi tidak ditemukan.");
  const revision = ws.revisions[ws.active];
  const plan = revision.envelope.payload;
  invariant(project.sourceCreativeProjectId === plan.sourceProject.id && project.ecosystemProjectId === plan.ecosystemProjectId,
    "Identitas workspace berubah.");
  const results: ProductionResult[] = await Promise.all(plan.items.map(async ({ itemId }) => {
    const work = revision.items[itemId];
    invariant(work, "Status item tidak tersedia.");
    const base = { itemId, status: work.status, fulfillment: work.fulfillment };
    if (work.status !== "ready") return base;
    const product = productForItem(project.id, work, products);
    if ((work.fulfillment !== "external" && !product) || await resultFingerprint(work, product) !== work.resultFingerprint) {
      return { ...base, status: "needs_review" };
    }
    if (!product) return { ...base, resultRevisionId: work.resultRevisionId, externalNote: work.externalNote };
    return { ...base, resultRevisionId: work.resultRevisionId, product: { id: product.id, title: product.title, type: product.type },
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
