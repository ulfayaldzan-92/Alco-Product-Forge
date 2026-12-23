import { runArtifactQC, type ArtifactQCReport } from "./productionArtifactQC";
import { runContentQC, approveContentReport, type ContentApproval, type ContentQCReport } from './contentQuality';
import { runEditorialQC, approveEditorialReport, editorialQCKey, type EditorialQCReport } from './editorialQuality';
import { readOfferHandoff } from "./offerHandoff";
import { canonical, fingerprint, invariant, productTypes, readPlan, sha,
  type Envelope, type Fulfillment, type Item, type ItemStatus, type Plan, type ProductionType } from "./productionWire";
import { evaluateItemQuality, formatQualityFailureMessage } from "./productionQuality";
import type { BrandIntelligence, Product, Project } from "../types";
import type { ForgeBackup } from "./forgeBackup";
import type { SavedReport } from "./productionReport";

export type CommitProduction = (prepare: (snapshot: ForgeBackup) => ForgeBackup | Promise<ForgeBackup>) => Promise<ForgeBackup>;
export type Decision = { fulfillment: Fulfillment; productType?: ProductionType; productId?: string; externalNote?: string };
export type WorkItem = Decision & {
  status: ItemStatus; reservedProductId?: string; resultRevisionId?: string; resultFingerprint?: string; editorialQC?: EditorialQCReport; contentQC?: ContentQCReport; artifactQC?: ArtifactQCReport;
};
export type WorkRevision = {
  envelope: Envelope<Plan>; checksum: string; items: Record<string, WorkItem>;
  brandIntelligence: BrandIntelligence; report?: SavedReport;
};
export type Workspace = { active: string; revisions: Record<string, WorkRevision> };
export type PlanPreview = Awaited<ReturnType<typeof previewPlan>>;

export async function previewPlan(raw: string) {
  const { envelope, checksum } = await readPlan(raw);
  const { ecosystemProjectId, productionPlanId, offerRevisionId, offerMode, items, packages, offerDetails, ...payload } = envelope.payload;
  const legacy = { ...envelope, version: "1.0.0", payload };
  const summary = await readOfferHandoff({ envelope: legacy, checksum: await sha(JSON.stringify(legacy)) });
  const bonusIds = new Set(packages.flatMap(pkg => pkg.placements.filter(entry => entry.role === "bonus").map(entry => entry.itemId)));
  const brandIntelligence = summary.project.brandIntelligence;
  const blueprint = brandIntelligence.offer_blueprint;
  const productionBrand = { ...brandIntelligence,
    ...(blueprint ? { offer_blueprint: { ...blueprint, bonuses: items.filter(item => bonusIds.has(item.itemId)).map(item => item.title) } } : {}),
  };
  return { envelope, checksum, summary, productionBrand };
}

export function matchPlan(preview: PlanPreview, projects: Project[]) {
  const plan = preview.envelope.payload;
  const matches = projects.filter(p => p.sourceCreativeProjectId === plan.sourceProject.id ||
    p.ecosystemProjectId === plan.ecosystemProjectId ||
    Object.values(p.productionWorkspace?.revisions ?? {}).some(r => r.envelope.payload.productionPlanId === plan.productionPlanId ||
      r.envelope.handoffId === preview.envelope.handoffId));
  invariant(matches.length <= 1, "HOLD: Lebih dari satu kandidat workspace.");
  const project = matches[0];
  if (!project) return { project, identical: false };
  const workspace = project.productionWorkspace;
  invariant(project.sourceCreativeProjectId === plan.sourceProject.id &&
    (!project.ecosystemProjectId || project.ecosystemProjectId === plan.ecosystemProjectId) &&
    (!workspace || workspace.revisions[workspace.active].envelope.payload.productionPlanId === plan.productionPlanId),
  "HOLD: Identitas workspace bertentangan.");
  const known = workspace?.revisions[plan.offerRevisionId];
  if (known) {
    invariant(known.checksum === preview.checksum && known.envelope.handoffId === preview.envelope.handoffId,
      "HOLD: ID revisi yang sama memiliki isi berbeda.");
    invariant(workspace?.active === plan.offerRevisionId, "HOLD: Revisi historis tidak dapat menjadi aktif.");
    return { project, identical: true };
  }
  if (workspace) {
    invariant(!Object.values(workspace.revisions).some(r => r.envelope.handoffId === preview.envelope.handoffId) &&
      Date.parse(preview.envelope.createdAt) > Date.parse(workspace.revisions[workspace.active].envelope.createdAt),
    "HOLD: UUID konflik atau revisi lebih lama dari workspace aktif.");
  }
  return { project, identical: false };
}

export function validateDecision(choice: Decision | undefined, products: Product[]) {
  invariant(choice, "Pilih pemenuhan seluruh item.");
  if (choice.fulfillment === "external") {
    invariant(choice.externalNote?.trim() && !choice.productId && !choice.productType, "Konfirmasi catatan pemenuhan eksternal.");
  } else if (choice.fulfillment === "produce_apf") {
    invariant(!choice.productId && (!choice.productType || productTypes.includes(choice.productType)),
      "Format produk APF tidak valid.");
  } else {
    invariant(choice.productType && productTypes.includes(choice.productType) &&
      choice.fulfillment === "existing_apf",
      "Pilih format produk APF.");
    invariant(products.some(p => p.id === choice.productId && p.type === choice.productType && p.content.trim()),
      "Produk existing harus tersedia, berisi konten dan sesuai format.");
  }
  return choice;
}

export function fulfillmentDecision(item: WorkItem): Decision {
  return {
    fulfillment: item.fulfillment,
    ...(item.productType ? { productType: item.productType } : {}),
    ...(item.fulfillment === "existing_apf" && item.productId ? { productId: item.productId } : {}),
    ...(item.fulfillment === "external" && item.externalNote ? { externalNote: item.externalNote } : {}),
  };
}

function productionContext(plan: Plan) {
  return canonical({
    brand: plan.brand, audience: plan.audience, usp: plan.usp, positioning: plan.positioning, toneOfVoice: plan.toneOfVoice,
    mainOffer: plan.offer.mainOffer, promise: plan.offer.promise, mechanism: plan.offer.mechanism, constraints: plan.offer.constraints,
    transformation: plan.context?.transformation, deliveryNotes: plan.context?.deliveryNotes,
  });
}

export function acceptPlan(preview: PlanPreview, projects: Project[], products: Product[], decisions: Record<string, Decision>) {
  const { project, identical } = matchPlan(preview, projects);
  if (identical) return project!;
  const plan = preview.envelope.payload;
  const workspace = project?.productionWorkspace;
  const previous = workspace?.revisions[workspace.active];
  const previousPlan = previous?.envelope.payload;
  const sameContext = previousPlan && productionContext(previousPlan) === productionContext(plan);
  const items = Object.fromEntries(plan.items.map(item => {
    const review = validateDecision(decisions[item.itemId], products);
    const old = previous?.items[item.itemId];
    if (!old) return [item.itemId, { ...review, status: "pending" } satisfies WorkItem];
    const sameDecision = canonical(fulfillmentDecision(old)) === canonical(review);
    const unchanged = sameContext && sameDecision &&
      canonical(previousPlan?.items.find(prior => prior.itemId === item.itemId)) === canonical(item);
    const productMissing = old.status === "ready" && old.fulfillment !== "external" &&
      !productForItem(project!.id, old, products);
    return [item.itemId, {
      ...(sameDecision ? old : review),
      status: unchanged && !productMissing ? old.status : "needs_review",
    } satisfies WorkItem];
  }));
  const now = Date.now();
  return {
    ...(project ?? { id: crypto.randomUUID(), name: plan.sourceProject.name, createdAt: now,
      brandIntelligence: preview.productionBrand }),
    sourceCreativeProjectId: plan.sourceProject.id, ecosystemProjectId: plan.ecosystemProjectId, updatedAt: now,
    productionWorkspace: { active: plan.offerRevisionId, revisions: {
      ...workspace?.revisions, [plan.offerRevisionId]: { envelope: preview.envelope, checksum: preview.checksum, items,
        brandIntelligence: preview.productionBrand },
    } },
  } satisfies Project;
}

export function updateWorkItem(project: Project, revisionId: string, itemId: string, update: (item: WorkItem) => WorkItem) {
  const ws = project.productionWorkspace;
  invariant(ws?.active === revisionId, "Revisi produksi sudah berubah.");
  const revision = ws.revisions[revisionId];
  invariant(Object.hasOwn(revision.items, itemId), "Item produksi tidak ditemukan.");
  return { ...project, productionWorkspace: { ...ws, revisions: { ...ws.revisions,
    [revisionId]: { ...revision, items: { ...revision.items, [itemId]: update(revision.items[itemId]) } },
  } } };
}

export function assignProductionFormat(item: WorkItem, productType: ProductionType, products: Product[] = [], projectId?: string): WorkItem {
  const hasSavedProduct = Boolean(projectId && productForItem(projectId, item, products));
  invariant(item.fulfillment === "produce_apf" && productTypes.includes(productType) &&
    item.status !== "ready" && !hasSavedProduct,
  "Format produk hanya dapat ditetapkan sebelum hasil tersimpan.");
  return { ...item, productType };
}

export function startProduction(item: WorkItem) {
  invariant(item.fulfillment === "produce_apf" && item.productType && item.status !== "ready", "Item ini tidak dapat mulai diproduksi.");
  return { ...item, status: "in_progress" as const, reservedProductId: item.reservedProductId ?? crypto.randomUUID() };
}

export function startReplacement(item: WorkItem) {
  invariant(item.fulfillment === "produce_apf" && item.status === "needs_review" && item.reservedProductId,
    "Produksi pengganti hanya tersedia untuk hasil APF yang perlu direview.");
  const { productId, reservedProductId, resultRevisionId, resultFingerprint, editorialQC, contentQC, artifactQC, ...decision } = item;
  return startProduction(decision);
}

export function productForItem(projectId: string, item: WorkItem, products: Product[]) {
  return products.find(product => product.id === (item.fulfillment === "produce_apf" ? item.reservedProductId : item.productId) &&
    product.type === item.productType && (item.fulfillment !== "produce_apf" || product.projectId === projectId) && product.content.trim());
}

export function resultFingerprint(item: WorkItem, product?: Product) {
  return fingerprint(product ? {
    id: product.id, type: product.type, title: product.title, content: product.content, marketingKit: product.marketingKit,
    coverImage: product.coverImage, audioUrl: product.audioUrl, videoUrl: product.videoUrl, illustrations: product.illustrations,
    ...(product.productionConfig ? { productionConfig: product.productionConfig } : {}),
    ...(product.editorialIllustrations?.length ? { editorialIllustrations: product.editorialIllustrations } : {}),
  } : { note: item.externalNote });
}

export async function confirmResult(
  project: Project,
  item: WorkItem,
  products: Product[],
  itemMeta?: Pick<Item, "itemId" | "title"> & {description?:string},
  reviewKey?: string,
  contentApproval?: ContentApproval,
) {
  const activeRevision = project.productionWorkspace
    ? project.productionWorkspace.revisions[project.productionWorkspace.active]
    : undefined;
  const resolvedMeta =
    itemMeta ??
    (activeRevision
      ? (() => {
          const matchedEntry = Object.entries(activeRevision.items).find(([, entry]) => entry === item);
          const matchedItem = matchedEntry
            ? activeRevision.envelope.payload.items.find(planItem => planItem.itemId === matchedEntry[0])
            : undefined;
          return matchedItem ? { itemId: matchedItem.itemId, title: matchedItem.title, description: matchedItem.description } : undefined;
        })()
      : undefined);

  const assessment = evaluateItemQuality({
    projectId: project.id,
    item: resolvedMeta,
    work: item,
    products,
    allWorkItems: activeRevision?.items,
  });
  invariant(assessment.readyAllowed, formatQualityFailureMessage(assessment));

  const product = productForItem(project.id, item, products);
  invariant(item.fulfillment === "external" ? item.externalNote?.trim() : product, "Hasil aktual belum tersimpan atau bukti eksternal belum tersedia.");
  const contentQC = product?.type === "ebook" ? approveContentReport(await runContentQC(product,project.brandIntelligence,resolvedMeta),contentApproval) : undefined;
  if (product?.type === 'ebook') invariant(reviewKey && reviewKey===await editorialQCKey(product,project.brandIntelligence),'Jalankan Editorial QC dan konfirmasi kedua PDF terbaru terlebih dahulu.');
  const editorialQC = product?.type === "ebook" ? approveEditorialReport((await runEditorialQC(product,project.brandIntelligence)).report,reviewKey) : undefined;
  const artifactQC = product && product.type !== "ebook" ? await runArtifactQC(product, project.brandIntelligence, resolvedMeta) : undefined;
  const hash = await resultFingerprint(item, product);
  return { ...item, editorialQC, contentQC, artifactQC, status: "ready" as const, ...(product ? { productId: product.id } : {}),
    resultFingerprint: hash, resultRevisionId: item.resultFingerprint === hash && item.resultRevisionId && (product?.type !== 'ebook' || item.editorialQC?.key === editorialQC?.key && item.contentQC?.key === contentQC?.key) ? item.resultRevisionId : crypto.randomUUID() };
}
