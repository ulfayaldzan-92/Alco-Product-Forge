import type { Product, ProductType, Project } from '../types';

const ACS = 'com.alco.creative.system';
const APF = 'ai.alco.productforge';
const LIMIT = 10 * 1024 * 1024;
const types = new Set<string>(['ebook', 'workbook', 'checklist', 'sop', 'prompt-pack', 'template-pack', 'mini-course', 'lead-magnet']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Fields = Record<string, unknown>;
const row = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const string = (value: unknown): string => typeof value === 'string' && value.trim() ? value : '';
const list = (value: unknown) => Array.isArray(value) ? [...new Set(value.map(string).filter(Boolean))] : [];
const bytes = (value: string) => new TextEncoder().encode(value);

async function checksum(value: unknown) {
  const hash = await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export interface OfferPreview {
  fingerprint: string;
  project: Pick<Project, 'name' | 'sourceCreativeProjectId' | 'brandIntelligence'>;
  productType?: ProductType;
  handoffId?: string;
  checksum?: string;
  warnings: string[];
  provenance: { field: string; sourcePath: string; status: string }[];
  context: string[];
}

export function isOfferHandoff(value: unknown) {
  const root = row(value);
  return 'envelope' in root || 'type' in root && typeof root.type === 'string' && root.type.startsWith('alco.') ||
    root.blueprint_type === 'alco_ecosystem_blueprint' || root.blueprint_type === 'product_forge_offer_blueprint';
}

export async function readOfferHandoff(value: unknown): Promise<OfferPreview> {
  if (bytes(JSON.stringify(value)).length > LIMIT) throw new Error('Handoff melebihi batas 10 MiB.');
  const root = row(value);
  const warnings: string[] = [];
  const provenance: OfferPreview['provenance'] = [];
  let handoffId: string | undefined;
  let fileChecksum: string | undefined;
  let payload = row(root.payload);
  if ('envelope' in root || 'type' in root) {
    const env = row(root.envelope);
    if (env.type !== 'alco.offer-to-forge' || env.version !== '1.0.0' || env.sourceApp !== ACS || env.targetApp !== APF ||
        !uuid.test(string(env.handoffId)) || ('correlationId' in env && !uuid.test(string(env.correlationId))) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(string(env.createdAt)) ||
        !Number.isFinite(Date.parse(string(env.createdAt))) || root.checksum !== await checksum(env)) {
      throw new Error('Envelope handoff, versi, tujuan, atau checksum tidak valid.');
    }
    handoffId = string(env.handoffId);
    fileChecksum = string(root.checksum);
    payload = row(env.payload);
    const p = row(payload.provenance);
    const offer = row(payload.offer);
    const required = ['brand.name', 'offer.title', 'offer.mainOffer'];
    for (const key of ['priceText', 'promise', 'bonuses', 'guarantee', 'productType']) {
      if (Object.hasOwn(offer, key)) required.push('offer.' + key);
    }
    if (Object.hasOwn(payload, 'usp')) required.push('usp');
    for (const key of new Set([...required, ...Object.keys(p)])) {
      const entry = row(p[key]);
      const sourcePath = string(entry.sourcePath);
      const status = string(entry.status);
      if (!sourcePath || !['source', 'fallback', 'unverified'].includes(status)) {
        throw new Error('Provenance tidak valid untuk ' + key);
      }
      provenance.push({ field: key, sourcePath, status });
      if (status !== 'source') warnings.push(key + ' perlu diperiksa (' + status + ').');
    }
    const requiredLists = [row(payload.audience).painPoints, row(payload.audience).goals];
    const optionalLists = [payload.usp, offer.bonuses, offer.constraints, row(payload.context).benefits, row(payload.context).modulesOrFeatures];
    for (const items of [...requiredLists, ...optionalLists.filter(items => items !== undefined)]) {
      if (!Array.isArray(items) || items.some(item => !string(item))) throw new Error('Daftar handoff tidak valid.');
    }
    for (const [container, keys] of [
      [offer, ['productType', 'priceText', 'promise', 'mechanism', 'upsell', 'guarantee']],
      [row(payload.sourceProject), ['schemaVersion', 'workflowVersion']],
      [payload, ['positioning', 'toneOfVoice']],
      [row(payload.context), ['transformation', 'deliveryNotes']],
    ] as const) {
      for (const key of keys) if (Object.hasOwn(container, key) && !string(container[key])) {
        throw new Error('Field handoff tidak valid: ' + key);
      }
    }
  } else if (root.blueprint_type === 'alco_ecosystem_blueprint') {
    if (root.blueprint_version !== '1.0.0') throw new Error('Versi Ecosystem Blueprint belum didukung.');
    const brand = row(root.brand_identity);
    const audience = row(root.target_audience);
    const positioning = row(root.positioning);
    const messaging = row(root.messaging);
    const offer = row(root.offer);
    const strategy = row(root.product_strategy);
    const pf = row(row(root.app_targets).product_forge);
    const pick = (label: string, first: unknown, second: unknown) => {
      const a = string(first), b = string(second);
      if (a && b && a !== b) warnings.push(label + ': ' + a + ' (Product Forge), ' + b + ' (global).');
      return a || b;
    };
    warnings.push('Ecosystem Blueprint lama: verifikasi brand, kategori, penawaran, harga, janji dan USP sebelum menerima.');
    payload = {
      sourceProject: root.source_project,
      brand: { name: brand.brand_name, niche: pick('Kategori', pf.category, brand.category) },
      audience: {
        primary: pick('Audiens', pf.target_audience, audience.primary_audience),
        painPoints: [...list(audience.problems), ...list(audience.audience_problem)],
        goals: [...list(audience.desires), ...list(audience.audience_desire)],
      },
      usp: positioning.usp, positioning: positioning.core_positioning,
      toneOfVoice: string(messaging.brand_voice) || brand.tone,
      offer: {
        title: pick('Judul', pf.product_name, brand.product_name),
        mainOffer: pick('Penawaran', pf.core_offer, offer.main_offer),
        priceText: pick('Harga', pf.pricing, offer.pricing),
        promise: pick('Janji', pf.promise, strategy.product_promise),
        productType: pick('Tipe', pf.product_type, strategy.product_type),
      },
      context: { transformation: pf.transformation, deliveryNotes: pf.delivery_notes,
        benefits: pf.benefits, modulesOrFeatures: pf.modules_or_features },
    };
  } else if (root.blueprint_type === 'product_forge_offer_blueprint') {
    const brand = row(root.brand_intelligence), offer = row(root.product_creation_brief);
    warnings.push('Offer Blueprint lama: periksa asal nilai strategi dan offer sebelum menerima.');
    payload = {
      sourceProject: root.source_project,
      brand: { name: brand.brand_name, niche: brand.niche },
      audience: { primary: string(offer.target_audience) || brand.target_audience, painPoints: brand.pain_points, goals: brand.goals },
      usp: brand.usp, positioning: brand.positioning, toneOfVoice: brand.tone_of_voice,
      offer: { title: offer.product_title, mainOffer: offer.main_offer, productType: offer.product_type,
        promise: offer.product_promise, mechanism: offer.mechanism_or_solution, priceText: offer.price,
        bonuses: offer.bonuses, upsell: offer.upsell, guarantee: offer.guarantee, constraints: offer.constraints },
    };
  } else {
    throw new Error('Format handoff tidak didukung.');
  }
  const source = row(payload.sourceProject), brand = row(payload.brand);
  const audience = row(payload.audience), offer = row(payload.offer);
  const required = { 'sourceProject.id': source.id, 'sourceProject.name': source.name,
    'brand.name': brand.name, 'brand.niche': brand.niche, 'audience.primary': audience.primary,
    'offer.title': offer.title, 'offer.mainOffer': offer.mainOffer };
  const missing = Object.entries(required).filter(([, value]) => !string(value)).map(([key]) => key);
  if (missing.length) throw new Error('Lengkapi field wajib di ACS: ' + missing.join(', '));
  const productType = types.has(string(offer.productType)) ? string(offer.productType) as ProductType : undefined;
  if (!productType) warnings.push('Pilih tipe produk sebelum menerima.');
  if (!list(audience.painPoints).length || !list(audience.goals).length) warnings.push('Pain point atau tujuan audiens belum tersedia.');
  const context = row(payload.context);
  const preview = {
    productType, handoffId, checksum: fileChecksum, warnings, provenance,
    context: [string(context.transformation), string(context.deliveryNotes), ...list(context.deliveryNotes),
      ...list(context.benefits), ...list(context.modulesOrFeatures)].filter(Boolean),
    project: {
      name: string(source.name), sourceCreativeProjectId: string(source.id),
      brandIntelligence: {
        project_name: string(source.name), brand_name: string(brand.name), niche: string(brand.niche),
        target_audience: string(audience.primary), pain_points: list(audience.painPoints), goals: list(audience.goals),
        usp: list(payload.usp), positioning: string(payload.positioning), tone_of_voice: string(payload.toneOfVoice),
        offer: string(offer.mainOffer),
        offer_blueprint: {
          product_title: string(offer.title), product_promise: string(offer.promise), mechanism_or_solution: string(offer.mechanism),
          price: string(offer.priceText), bonuses: list(offer.bonuses), upsell: string(offer.upsell),
          guarantee: string(offer.guarantee), constraints: list(offer.constraints),
        },
      },
    },
  };
  return { ...preview, fingerprint: await offerFingerprint(preview) };
}

export async function createCompletionHandoff(project: Project, product: Product) {
  if (!string(project.sourceCreativeProjectId) || !string(project.id) || !string(product.id) ||
      !string(product.title) || !types.has(product.type) || product.projectId !== project.id) {
    throw new Error('Identitas proyek atau produk untuk handoff ACS tidak valid.');
  }
  const bi = project.brandIntelligence;
  const offer = bi.offer_blueprint;
  const offerSnapshot = Object.fromEntries(Object.entries({
    title: string(offer?.product_title),
    mainOffer: string(bi.offer),
    promise: string(offer?.product_promise),
    mechanism: string(offer?.mechanism_or_solution),
    priceText: string(offer?.price),
    bonuses: list(offer?.bonuses),
    upsell: string(offer?.upsell),
    guarantee: string(offer?.guarantee),
    constraints: list(offer?.constraints),
  }).filter(([, value]) => value.length > 0));
  const envelope = {
    type: 'alco.forge-to-creative', version: '1.0.0', handoffId: crypto.randomUUID(),
    ...(uuid.test(string(project.offerHandoff?.id)) ? { correlationId: project.offerHandoff?.id } : {}),
    sourceApp: APF, targetApp: ACS, createdAt: new Date().toISOString(),
    payload: {
      targetProject: { id: project.sourceCreativeProjectId }, sourceProject: { id: project.id },
      product: { id: product.id, title: product.title, type: product.type },
      ...(Object.keys(offerSnapshot).length ? { offerSnapshot } : {}),
      readiness: {
        content: !!string(product.content), cover: !!string(product.coverImage),
        audioPreview: !!string(product.audioUrl), marketingKit: !!string(product.marketingKit),
      },
    },
  };
  const raw = JSON.stringify({ envelope, checksum: await checksum(envelope) });
  if (bytes(raw).length > LIMIT) throw new Error('Handoff melebihi batas 10 MiB.');
  return raw;
}

export const offerProductTypes = [...types] as ProductType[];

export function offerFingerprint(preview: Omit<OfferPreview, 'fingerprint'>) {
  return checksum({ project: preview.project, productType: preview.productType, context: preview.context,
    provenance: [...preview.provenance].sort((a, b) => a.field < b.field ? -1 : a.field > b.field ? 1 : 0) });
}

export function matchOffer(preview: OfferPreview, projects: Project[]) {
  const candidates = projects.filter(project => project.sourceCreativeProjectId === preview.project.sourceCreativeProjectId);
  const receipt = preview.handoffId && projects.find(project => project.offerHandoff?.id === preview.handoffId);
  const uuidConflict = !!receipt && receipt.offerHandoff?.checksum !== preview.checksum;
  const identical = !uuidConflict && candidates.length === 1 &&
    candidates[0].offerHandoff?.fingerprint === preview.fingerprint;
  return { candidates, uuidConflict, identical };
}
