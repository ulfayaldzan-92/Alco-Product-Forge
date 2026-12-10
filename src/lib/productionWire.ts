export const ACS = "com.alco.creative.system";
export const APF = "ai.alco.productforge";
export const version = "1.1.0";
export const productTypes = ["ebook", "workbook", "checklist", "sop", "prompt-pack", "template-pack", "mini-course", "lead-magnet"] as const;
export type ProductionType = typeof productTypes[number];
export type Role = "main" | "bonus" | "bump" | "upsell";
export type Fulfillment = "produce_apf" | "existing_apf" | "external";
export type ItemStatus = "pending" | "in_progress" | "ready" | "needs_review";
export type Identity = { ecosystemProjectId: string; productionPlanId: string; offerRevisionId: string };
export type Item = { itemId: string; title: string; description: string; suggestedType?: ProductionType };
export type Package = { packageId: string; title: string; priceText?: string; placements: { itemId: string; role: Role; required: boolean }[] };
type CommercialItem = { id: string; name: string; description?: string };
type Guarantee = { id?: string; title: string; duration?: string; description?: string };
type Pricing = {
  normalPrice?: number; finalPrice?: number; discountType?: "percentage" | "fixed"; discountValue?: number;
  urgencyNote?: string; ctaText?: string; totalMainOffersValue?: number; totalBonusesValue?: number; totalValueStack?: number;
};
export type OfferDetails = {
  structureType: "single" | "tiered" | "upsell"; promise?: string; priceText?: string;
  pricing: Pricing; mainOffers: (CommercialItem & { price?: number })[];
  bonuses: (CommercialItem & { value?: number })[]; guarantees: Guarantee[];
  tierPackages: (Pricing & { id: string; name: string; tagline?: string; isRecommended: boolean; features: string[];
    bonuses: (CommercialItem & { value?: number })[]; guarantee?: Guarantee; totalValue?: number })[];
  orderBump?: CommercialItem & { price?: number; normalPrice?: number };
  upsells: (CommercialItem & { normalPrice?: number; upsellPrice?: number })[];
};
export type Plan = Identity & {
  sourceProject: { id: string; name: string; schemaVersion?: string; workflowVersion?: string };
  brand: { name: string; niche: string }; audience: { primary: string; painPoints: string[]; goals: string[] };
  offer: { title: string; mainOffer: string; productType?: string; promise?: string; priceText?: string;
    mechanism?: string; upsell?: string; guarantee?: string; bonuses?: string[]; constraints?: string[] };
  context?: { transformation?: string; deliveryNotes?: string; benefits?: string[]; modulesOrFeatures?: string[] };
  usp?: string[]; positioning?: string; toneOfVoice?: string;
  provenance: Record<string, { sourcePath: string; status: "source" | "fallback" | "unverified" }>;
  offerMode: "approved" | "express_confirmed"; items: Item[]; packages: Package[]; offerDetails: OfferDetails;
};
export type ProductionResult = {
  itemId: string; status: ItemStatus; fulfillment: Fulfillment; resultRevisionId?: string;
  product?: { id: string; title: string; type: ProductionType };
  productSummary?: string; scope?: string;
  readiness?: { content: boolean; cover: boolean; audioPreview: boolean; marketingKit: boolean };
  externalNote?: string;
  assets?: { kind: string; name?: string; available: boolean; relativePath?: string }[];
};
export type Report = Identity & {
  targetProject: { id: string }; sourceProject: { id: string };
  reportId: string; selectedPackageIds: string[]; results: ProductionResult[]; offerSnapshot: Plan;
};
type WireType = "alco.offer-to-forge" | "alco.forge-to-creative";
export type Envelope<T> = { type: WireType; version: string; handoffId: string; sourceApp: string; targetApp: string;
  createdAt: string; correlationId?: string; payload: T };

export const isUuid = (v: unknown): v is string => typeof v === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(v);
export const canonical = (value: unknown) => JSON.stringify(value, (_k, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v);
export async function sha(value: string) {
  const bytes = new TextEncoder().encode(value);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), x => x.toString(16).padStart(2, "0")).join("");
}
export const fingerprint = (value: unknown) => sha(canonical(value));
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && Boolean(v.trim());
const string = (v: unknown) => typeof v === "string";
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const boolean = (v: unknown) => typeof v === "boolean";
const enumOf = (values: readonly unknown[]) => (v: unknown) => values.includes(v);
const array = (check: Check) => (v: unknown) => Array.isArray(v) && v.every(check);
type Check = (v: unknown) => boolean;
type Shape = Record<string, Check>;
function shape(required: Shape, optional: Shape = {}): Check {
  return v => record(v) && Object.keys(v).every(k => Object.hasOwn(required, k) || Object.hasOwn(optional, k)) &&
    Object.entries(required).every(([k, check]) => Object.hasOwn(v, k) && check(v[k])) &&
    Object.entries(optional).every(([k, check]) => !Object.hasOwn(v, k) || check(v[k]));
}
const identity = { ecosystemProjectId: isUuid, productionPlanId: isUuid, offerRevisionId: isUuid };
const productType = enumOf(productTypes);
const commercialItem = { id: text, name: text };
const pricing = { normalPrice: number, finalPrice: number, discountType: enumOf(["percentage", "fixed"]),
  discountValue: number, urgencyNote: string, ctaText: string, totalMainOffersValue: number, totalBonusesValue: number, totalValueStack: number };
const bonus = shape(commercialItem, { description: string, value: number });
const guarantee = shape({ title: text }, { id: text, duration: string, description: string });
const details = shape({
  structureType: enumOf(["single", "tiered", "upsell"]), pricing: shape({}, pricing),
  mainOffers: array(shape(commercialItem, { description: string, price: number })), bonuses: array(bonus), guarantees: array(guarantee),
  tierPackages: array(shape({ id: text, name: text, isRecommended: boolean, features: array(text), bonuses: array(bonus) },
    { ...pricing, tagline: string, guarantee, totalValue: number })),
  upsells: array(shape(commercialItem, { description: string, normalPrice: number, upsellPrice: number })),
}, { promise: text, priceText: text, orderBump: shape(commercialItem, { description: string, price: number, normalPrice: number }) });
const role = enumOf(["main", "bonus", "bump", "upsell"]);
const planFields = shape({
  ...identity, sourceProject: shape({ id: text, name: text }, { schemaVersion: text, workflowVersion: text }),
  brand: shape({ name: text, niche: text }), audience: shape({ primary: text, painPoints: array(text), goals: array(text) }),
  offer: shape({ title: text, mainOffer: text }, { productType, promise: text, priceText: text,
    mechanism: text, upsell: text, guarantee: text, bonuses: array(text), constraints: array(text) }),
  provenance: v => record(v) && Object.values(v).every(shape({ sourcePath: text, status: enumOf(["source", "unverified", "fallback"]) })),
  offerMode: enumOf(["approved", "express_confirmed"]),
  items: array(shape({ itemId: isUuid, title: text, description: string }, { suggestedType: productType })),
  packages: array(shape({ packageId: isUuid, title: text, placements: array(shape({ itemId: isUuid, role, required: boolean })) }, { priceText: text })),
  offerDetails: details,
}, { positioning: text, toneOfVoice: text, usp: array(text),
  context: shape({}, { transformation: text, deliveryNotes: text, benefits: array(text), modulesOrFeatures: array(text) }) });
const unique = (values: unknown[]) => new Set(values).size === values.length;

export function validatePlan(value: unknown): Plan {
  invariant(planFields(value), "Schema Production Plan V1.1 tidak valid.");
  const plan = value as Plan;
  const ids = new Set(plan.items.map(item => item.itemId));
  invariant(ids.size > 0 && ids.size === plan.items.length && plan.packages.length > 0 &&
    unique(plan.packages.map(pkg => pkg.packageId)), "ID item atau paket Production Plan tidak valid.");
  const placed = new Set<string>();
  for (const pkg of plan.packages) {
    invariant(pkg.placements.some(p => p.role === "main") && unique(pkg.placements.map(p => p.itemId)), "Paket memerlukan produk utama dan referensi unik.");
    for (const p of pkg.placements) {
      invariant(ids.has(p.itemId) && (p.role !== "main" && p.role !== "bonus" || p.required), "Referensi atau kewajiban item tidak valid.");
      placed.add(p.itemId);
    }
  }
  invariant(placed.size === ids.size, "Setiap item harus dipakai dalam paket.");
  const fields = ["brand.name", "offer.title", "offer.mainOffer"];
  for (const name of ["priceText", "promise", "bonuses", "guarantee", "productType"]) {
    if (Object.hasOwn(plan.offer, name)) fields.push("offer." + name);
  }
  if (plan.usp) fields.push("usp");
  for (const item of plan.items) {
    fields.push("items." + item.itemId + ".description");
    if (item.suggestedType) fields.push("items." + item.itemId + ".suggestedType");
  }
  for (const pkg of plan.packages) {
    fields.push("packages." + pkg.packageId + ".placements");
    if (pkg.priceText) fields.push("packages." + pkg.packageId + ".priceText");
  }
  invariant(fields.every(key => Object.hasOwn(plan.provenance, key)), "Provenance Production Plan belum lengkap.");
  return plan;
}

const readiness = shape({ content: boolean, cover: boolean, audioPreview: boolean, marketingKit: boolean });
const relativeOutput = (v: unknown) => typeof v === "string" && /^(?:Produk|Media Iklan|Media Konten)\/[^<>:"/\\|?*\x00-\x1f]+$/.test(v) &&
  !/[ .]$/.test(v) && !/\/(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(v);
const resultFields = shape({
  itemId: isUuid, status: enumOf(["pending", "in_progress", "ready", "needs_review"]), fulfillment: enumOf(["produce_apf", "existing_apf", "external"]),
}, { resultRevisionId: isUuid, product: shape({ id: text, title: text, type: productType }),
  productSummary: text, scope: text, readiness, externalNote: text,
  assets: array(shape({ kind: enumOf(["content", "cover", "audioPreview", "marketingKit", "product"]), available: boolean }, { name: text, relativePath: relativeOutput })) });
const reportFields = shape({ ...identity, targetProject: shape({ id: text }), sourceProject: shape({ id: text }),
  reportId: isUuid, selectedPackageIds: array(isUuid), results: array(resultFields), offerSnapshot: planFields });

export function packageReady(pkg: Package, results: ProductionResult[]) {
  return pkg.placements.every(p => !p.required || results.some(result => result.itemId === p.itemId && result.status === "ready"));
}

export function validateReport(value: unknown): Report {
  invariant(reportFields(value), "Schema Production Report V1.1 tidak valid.");
  const report = value as Report;
  const plan = validatePlan(report.offerSnapshot);
  invariant(Object.keys(identity).every(key => report[key as keyof Identity] === plan[key as keyof Identity]) &&
    report.targetProject.id === plan.sourceProject.id, "Identitas Production Report berbeda dari snapshot.");
  invariant(report.results.length === plan.items.length && unique(report.results.map(result => result.itemId)) &&
    report.results.every(result => plan.items.some(item => item.itemId === result.itemId)),
  "Production Report harus memuat semua item aktif tepat sekali.");
  for (const result of report.results) {
    invariant(result.fulfillment !== "external" || (!result.product && !result.readiness), "Item eksternal tidak boleh membawa Product APF.");
    invariant(result.status !== "ready" || (result.resultRevisionId &&
      (result.fulfillment === "external" ? result.externalNote : result.product && result.readiness?.content)),
    "Bukti hasil item ready belum lengkap.");
  }
  invariant(report.selectedPackageIds.length && unique(report.selectedPackageIds) && report.selectedPackageIds.every(id =>
    plan.packages.some(pkg => pkg.packageId === id && packageReady(pkg, report.results))), "Paket terpilih belum siap.");
  return report;
}

const limit = 10 * 1024 * 1024;
export async function wrap<T>(envelope: Envelope<T>) {
  const raw = JSON.stringify({ envelope, checksum: await sha(JSON.stringify(envelope)) });
  invariant(new TextEncoder().encode(raw).length <= limit, "Handoff melebihi batas 10 MiB.");
  return raw;
}
export async function readWire(raw: string, type: WireType) {
  invariant(new TextEncoder().encode(raw).length <= limit, "Handoff melebihi batas 10 MiB.");
  const wrapper: unknown = JSON.parse(raw);
  const forward = type === "alco.offer-to-forge";
  const valid = shape({ envelope: shape({ type: enumOf([type]), version: enumOf([version]), handoffId: isUuid,
    sourceApp: enumOf([forward ? ACS : APF]), targetApp: enumOf([forward ? APF : ACS]),
    createdAt: v => text(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(v) && Number.isFinite(Date.parse(v)),
    payload: record }, { correlationId: isUuid }), checksum: v => typeof v === "string" && /^[\da-f]{64}$/.test(v) });
  invariant(valid(wrapper), "Envelope Production V1.1 tidak valid.");
  const { envelope, checksum } = wrapper as { envelope: Envelope<unknown>; checksum: string };
  invariant(forward || envelope.correlationId, "Correlation ID report wajib.");
  invariant(await sha(JSON.stringify(envelope)) === checksum, "Checksum Production V1.1 tidak cocok.");
  return { envelope, checksum };
}
export async function readPlan(raw: string) {
  const { envelope, checksum } = await readWire(raw, "alco.offer-to-forge");
  return { envelope: { ...envelope, payload: validatePlan(envelope.payload) }, checksum };
}
export async function readReport(raw: string) {
  const { envelope, checksum } = await readWire(raw, "alco.forge-to-creative");
  return { envelope: { ...envelope, payload: validateReport(envelope.payload) }, checksum };
}
