import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSite, normalizeSite } from '../src/site.js';
import { generateBlocks, regenerateLayout } from '../src/layout.js';

function site(template = 'magazine') {
  const value = normalizeSite(defaultSite());
  value.layout.template = template;
  return value;
}

function asset(overrides) {
  return {
    id: overrides.id,
    kind: overrides.kind || 'image',
    title: overrides.title || overrides.id,
    slug: overrides.slug || overrides.id,
    summary: '',
    tags: [],
    visibility: 'public',
    published: true,
    createdAt: overrides.createdAt || '2026-11-20T00:00:00.000Z',
    updatedAt: overrides.createdAt || '2026-11-20T00:00:00.000Z',
    width: overrides.width || 0,
    height: overrides.height || 0,
    stored: `${overrides.id}.jpg`,
    doc: overrides.doc,
    ...overrides,
  };
}

const assets = [
  asset({ id: 'wide', width: 1600, height: 900, featured: true }),
  asset({ id: 'portrait', width: 1200, height: 1600 }),
  asset({ id: 'square', width: 1400, height: 1400 }),
  asset({
    id: 'doc',
    kind: 'document',
    doc: { format: 'md', headings: [{ level: 2, text: '一' }, { level: 2, text: '二' }, { level: 2, text: '三' }], chars: 3200, minutes: 9, html: '<h2>一</h2>' },
  }),
  asset({
    id: 'shortdoc',
    kind: 'document',
    doc: { format: 'txt', headings: [], chars: 300, minutes: 1, html: '<p>短</p>' },
  }),
  asset({
    id: 'data',
    kind: 'document',
    doc: {
      format: 'csv',
      headings: [],
      chars: 100,
      minutes: 1,
      html: '<table></table>',
      table: { headers: ['栏目', '数量'], rows: [['图', '3']], totalRows: 1 },
    },
  }),
];

test('自动排版：杂志模板包含刊头、主文、图集与数据表', () => {
  const blocks = generateBlocks({ site: site('magazine'), assets });
  const types = blocks.map((block) => block.type);
  assert.equal(types[0], 'hero');
  assert.ok(types.includes('feature'));
  assert.ok(types.includes('mosaic'));
  assert.ok(types.includes('documents'));
  assert.ok(types.includes('dataset'));
  assert.equal(blocks.find((block) => block.type === 'feature').props.assetId, 'doc');
  assert.equal(blocks.find((block) => block.type === 'hero').props.imageId, 'wide');
});

test('自动排版：画廊模板不设主文，图集优先', () => {
  const blocks = generateBlocks({ site: site('gallery'), assets });
  const types = blocks.map((block) => block.type);
  assert.equal(types[0], 'hero');
  assert.equal(types[1], 'mosaic');
  assert.ok(!types.includes('feature'));
  assert.equal(blocks[0].props.style, 'full');
});

test('自动排版：图集避开刊头与主文使用的图片', () => {
  const blocks = generateBlocks({ site: site('magazine'), assets });
  const heroId = blocks.find((block) => block.type === 'hero').props.imageId;
  const featureId = blocks.find((block) => block.type === 'feature').props.assetId;
  const mosaic = blocks.find((block) => block.type === 'mosaic');
  assert.ok(!mosaic.props.imageIds.includes(heroId));
  assert.ok(!mosaic.props.imageIds.includes(featureId));
  assert.ok(mosaic.props.imageIds.length >= 2);
});

test('自动排版：重新生成保留区块开关与标题', () => {
  const value = site('magazine');
  const blocks = generateBlocks({ site: value, assets });
  const stats = blocks.find((block) => block.type === 'stats');
  value.layout.blocks = [{ ...stats, enabled: false, title: '数字一览' }];
  const regenerated = regenerateLayout(value, assets);
  const nextStats = regenerated.find((block) => block.type === 'stats');
  assert.equal(nextStats.enabled, false);
  assert.equal(nextStats.title, '数字一览');
  assert.ok(value.layout.generatedAt);
});

test('配置归一化：非法值回退到安全默认', () => {
  const value = normalizeSite({
    name: 'x'.repeat(200),
    accent: 'red',
    theme: 'neon',
    layout: { template: 'nope', columns: 99 },
    settings: { maxUploadMB: 999 },
    releases: [],
  });
  assert.equal(value.name.length, 60);
  assert.match(value.accent, /^#[0-9a-f]{6}$/i);
  assert.equal(value.theme, 'auto');
  assert.equal(value.layout.template, 'magazine');
  assert.equal(value.layout.columns, 4);
  assert.equal(value.settings.maxUploadMB, 100);
  assert.equal(value.releases.length, 1);
  assert.equal(value.releases[0].current, true);
});
