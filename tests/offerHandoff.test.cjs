const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { readOfferHandoff, createCompletionHandoff, offerFingerprint } = require('../src/lib/offerHandoff.ts');

function wrap(envelope) {
  return { envelope, checksum: createHash('sha256').update(JSON.stringify(envelope)).digest('hex') };
}

const fixture = {
  type: 'alco.offer-to-forge',
  version: '1.0.0',
  handoffId: '11111111-1111-4111-8111-111111111111',
  sourceApp: 'com.alco.creative.system',
  targetApp: 'ai.alco.productforge',
  createdAt: '2026-12-08T11:00:00Z',
  payload: {
    sourceProject: { id: 'ACS:01', name: 'Proyek' },
    brand: { name: 'Brand', niche: 'Edukasi' },
    audience: { primary: 'Orang tua', painPoints: ['Waktu'], goals: [] },
    offer: { title: 'Panduan', mainOffer: 'Panduan digital', priceText: 'IDR 79000' },
    provenance: Object.fromEntries(
      ['brand.name','offer.title','offer.mainOffer','offer.priceText'].map(field => [field, { sourcePath: field, status: 'source' }])
    ),
  },
};

test('accepts the V1 fixture and preserves exact source ID, project, brand, title and price', async () => {
  const result = await readOfferHandoff(wrap(fixture));
  assert.equal(result.project.sourceCreativeProjectId, 'ACS:01');
  assert.equal(result.project.name, 'Proyek');
  assert.equal(result.project.brandIntelligence.brand_name, 'Brand');
  assert.equal(result.project.brandIntelligence.offer_blueprint.product_title, 'Panduan');
  assert.equal(result.project.brandIntelligence.offer_blueprint.price, 'IDR 79000');
  assert.equal(result.productType, undefined);
  const retry = await readOfferHandoff(wrap({ ...fixture, handoffId: '22222222-2222-4222-8222-222222222222' }));
  assert.equal(await offerFingerprint(result), await offerFingerprint(retry));
});

test('rejects incorrect target, version, corrupted checksum and incomplete provenance', async () => {
  await assert.rejects(readOfferHandoff(wrap({ ...fixture, targetApp: 'other' })), /Envelope/);
  await assert.rejects(readOfferHandoff(wrap({ ...fixture, version: '2.0.0' })), /Envelope/);
  await assert.rejects(readOfferHandoff({ ...wrap(fixture), checksum: 'bad' }), /checksum/);
  await assert.rejects(readOfferHandoff(wrap({ ...fixture, payload: { ...fixture.payload, provenance: {} } })), /Provenance/);
});

test('normalizes legacy file, deduplicates aliases and discloses price conflicts', async () => {
  const result = await readOfferHandoff({
    blueprint_type: 'alco_ecosystem_blueprint', blueprint_version: '1.0.0',
    source_project: { id: 'ACS:01', name: 'Proyek' },
    brand_identity: { brand_name: 'Brand', category: 'Edukasi' },
    target_audience: { primary_audience: 'Orang tua', problems: ['Waktu'], audience_problem: ['Waktu'] },
    offer: { main_offer: 'Panduan digital', pricing: 'IDR 79000' },
    app_targets: { product_forge: { product_name: 'Panduan', core_offer: 'Panduan digital', pricing: 'IDR 99000', product_type: 'Digital Product / SaaS' } },
  });
  assert.deepEqual(result.project.brandIntelligence.pain_points, ['Waktu']);
  assert.match(result.warnings.join(' '), /IDR 99000.*IDR 79000/);
  assert.equal(result.productType, undefined);
});

test('exports a checksummed completion with exact IDs, correlation and availability only', async () => {
  const preview = await readOfferHandoff(wrap(fixture));
  const project = { ...preview.project, id: 'forge-A', offerHandoff: { id: preview.handoffId } };
  const product = { id: 'prod-A', projectId: 'forge-A', title: 'Panduan', type: 'sop', content: 'Private markdown',
    coverImage: 'blob:private', audioUrl: null, marketingKit: 'Private kit' };
  const completion = JSON.parse(await createCompletionHandoff(project, product));
  assert.deepEqual(completion, wrap(completion.envelope));
  assert.deepEqual(completion.envelope.payload, {
    targetProject: { id: 'ACS:01' }, sourceProject: { id: 'forge-A' },
    product: { id: 'prod-A', title: 'Panduan', type: 'sop' },
    readiness: { content: true, cover: true, audioPreview: false, marketingKit: true },
  });
  assert.equal(completion.envelope.correlationId, fixture.handoffId);
  await assert.rejects(createCompletionHandoff(project, { ...product, projectId: 'forge-B' }), /Identitas/);
});
