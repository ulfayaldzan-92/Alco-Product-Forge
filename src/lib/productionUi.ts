import type { Product, ProductType } from "../types";
import type { Fulfillment, Item, ItemStatus, Package, Plan, Role } from "./productionWire";
import { evaluateItemQuality } from "./productionQuality";
import { productForItem, type WorkItem, type WorkRevision } from "./productionWorkspace";

export const ROLE_ORDER: readonly Role[] = ["main", "bonus", "bump", "upsell"];

export const ROLE_LABELS: Record<Role, string> = {
  main: "Produk Utama",
  bonus: "Bonus",
  bump: "Order Bump",
  upsell: "Upsell",
};

export const STATUS_LABELS: Record<ItemStatus, string> = {
  pending: "Belum dibuat",
  in_progress: "Sedang dikerjakan",
  needs_review: "Perlu ditinjau",
  ready: "Siap",
};

export const FULFILLMENT_LABELS: Record<Fulfillment, string> = {
  produce_apf: "Produksi di APF",
  existing_apf: "Produk APF Existing",
  external: "Eksternal",
};

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  ebook: "Ebook Premium",
  workbook: "Interactive Workbook",
  checklist: "Audit Checklist",
  sop: "Enterprise SOP",
  "prompt-pack": "Expert Prompt Pack",
  "template-pack": "Operational Templates",
  "mini-course": "Mini Course Outline",
  "lead-magnet": "Lead Magnet Product",
};

export const PROVENANCE_STATUS_LABELS: Record<"source" | "fallback" | "unverified", string> = {
  source: "Sumber asli",
  fallback: "Nilai bawaan",
  unverified: "Perlu ditinjau",
};

export function formatProvenanceStatus(status: string): string {
  if (status === "source" || status === "fallback" || status === "unverified") {
    return PROVENANCE_STATUS_LABELS[status];
  }
  return status;
}

const PROVENANCE_FIELD_LABELS: Record<string, string> = {
  "brand.name": "Nama Brand",
  "offer.title": "Judul Penawaran",
  "offer.mainOffer": "Penawaran Utama",
  "offer.priceText": "Harga Penawaran",
  "offer.promise": "Janji Produk",
  "offer.bonuses": "Daftar Bonus",
  "offer.guarantee": "Garansi",
  "offer.productType": "Format Penawaran",
  usp: "Keunggulan Utama",
};

export function formatProvenanceLabel(field: string, plan?: Plan): string {
  if (PROVENANCE_FIELD_LABELS[field]) return PROVENANCE_FIELD_LABELS[field];
  if (field.startsWith("items.") && plan) {
    const [, itemId, prop] = field.split(".");
    const item = plan.items.find(entry => entry.itemId === itemId);
    const propLabel = prop === "suggestedType" ? "Saran Format" : "Brief Item";
    return item ? `${propLabel}: ${item.title}` : propLabel;
  }
  if (field.startsWith("packages.") && plan) {
    const [, packageId, prop] = field.split(".");
    const pkg = plan.packages.find(entry => entry.packageId === packageId);
    const propLabel = prop === "priceText" ? "Harga Paket" : "Susunan Paket";
    return pkg ? `${propLabel}: ${pkg.title}` : propLabel;
  }
  return field;
}

export interface GroupedProductionPlacement {
  packageId: string;
  packageTitle: string;
  role: Role;
  required: boolean;
}

export interface GroupedProductionItem {
  item: Item;
  primaryRole: Role;
  placements: GroupedProductionPlacement[];
}

export interface ProductionGroup {
  role: Role;
  label: string;
  items: GroupedProductionItem[];
}

export function groupProductionItems(plan: Plan): ProductionGroup[] {
  const byRole: Record<Role, GroupedProductionItem[]> = {
    main: [],
    bonus: [],
    bump: [],
    upsell: [],
  };

  for (const item of plan.items) {
    const placements: GroupedProductionPlacement[] = [];
    for (const pkg of plan.packages) {
      for (const entry of pkg.placements) {
        if (entry.itemId === item.itemId) {
          placements.push({
            packageId: pkg.packageId,
            packageTitle: pkg.title,
            role: entry.role,
            required: entry.required,
          });
        }
      }
    }
    const primaryRole =
      ROLE_ORDER.find(role => placements.some(entry => entry.role === role)) ?? "main";
    byRole[primaryRole].push({ item, primaryRole, placements });
  }

  return ROLE_ORDER.map(role => ({
    role,
    label: ROLE_LABELS[role],
    items: byRole[role],
  })).filter(group => group.items.length > 0);
}

export function getProductionProgress(plan: Plan, itemsMap: Record<string, WorkItem>) {
  const total = plan.items.length;
  const ready = plan.items.filter(item => itemsMap[item.itemId]?.status === "ready").length;
  const percent = total > 0 ? Math.round((ready / total) * 100) : 0;
  return { ready, total, percent };
}

export interface PackageReadinessSummary {
  pkg: Package;
  ready: boolean;
  readyRequiredCount: number;
  totalRequiredCount: number;
  missingItems: { itemId: string; title: string; status: ItemStatus }[];
}

export function getPackageReadiness(
  pkg: Package,
  revision: WorkRevision,
  projectId: string,
  products: Product[],
): PackageReadinessSummary {
  const itemLookup = new Map(revision.envelope.payload.items.map(item => [item.itemId, item]));
  const requiredPlacements = pkg.placements.filter(entry => entry.required);
  const missingItems: { itemId: string; title: string; status: ItemStatus }[] = [];
  let readyRequiredCount = 0;

  for (const entry of requiredPlacements) {
    const work = revision.items[entry.itemId];
    const item = itemLookup.get(entry.itemId);
    const hasEvidence = work
      ? work.fulfillment === "external"
        ? Boolean(work.externalNote?.trim())
        : Boolean(productForItem(projectId, work, products)) && (work.productType === "ebook" || work.artifactQC?.version === 2)
      : false;
    const qualityPassed = work
      ? evaluateItemQuality({
          projectId,
          item: item ?? { itemId: entry.itemId, title: entry.itemId },
          work,
          products,
          allWorkItems: revision.items,
        }).readyAllowed
      : false;
    if (work?.status === "ready" && hasEvidence && qualityPassed) {
      readyRequiredCount += 1;
    } else {
      missingItems.push({
        itemId: entry.itemId,
        title: item?.title ?? entry.itemId,
        status: work?.status === "ready" && (!hasEvidence || !qualityPassed) ? "needs_review" : (work?.status ?? "pending"),
      });
    }
  }

  return {
    pkg,
    ready: requiredPlacements.length > 0 && missingItems.length === 0,
    readyRequiredCount,
    totalRequiredCount: requiredPlacements.length,
    missingItems,
  };
}

export function findNextProductionItem(
  groups: ProductionGroup[],
  currentItemId: string,
  itemsMap: Record<string, WorkItem>,
): Item | null {
  const ordered = groups.flatMap(group => group.items.map(entry => entry.item));
  const currentIndex = ordered.findIndex(item => item.itemId === currentItemId);
  if (currentIndex === -1) {
    return ordered.find(item => itemsMap[item.itemId]?.status !== "ready") ?? null;
  }
  const after = ordered.slice(currentIndex + 1).find(item => itemsMap[item.itemId]?.status !== "ready");
  if (after) return after;
  const before = ordered.slice(0, currentIndex).find(item => itemsMap[item.itemId]?.status !== "ready");
  return before ?? null;
}
