import { nowISO } from './util.js';
import { TEMPLATES, currentRelease, releaseLabel } from './site.js';
import { assetAspect } from './assets.js';

const TITLES = {
  mosaic: '图像札记',
  feature: '本期主文',
  documents: '文档与手记',
  dataset: '数据一览',
  stats: '册页',
  timeline: '最近更新',
  cta: '继续阅读',
};

const ORDER = {
  magazine: ['hero', 'feature', 'mosaic', 'documents', 'dataset', 'stats', 'timeline'],
  gallery: ['hero', 'mosaic', 'documents', 'dataset', 'stats', 'timeline'],
  journal: ['hero', 'feature', 'documents', 'dataset', 'timeline', 'stats'],
  showcase: ['hero', 'mosaic', 'documents', 'stats', 'timeline'],
};

export function templateOf(key) {
  return TEMPLATES.find((template) => template.key === key) || TEMPLATES[0];
}

function byRecency(a, b) {
  return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
}

function pickHeroImage(images, featuredId = '') {
  if (!images.length) return null;
  const scored = images.map((asset) => {
    const aspect = assetAspect(asset);
    const aspectScore = 1 - Math.min(1, Math.abs(aspect - 1.5) / 1.3);
    const resolution = Math.min(1, (asset.width || 0) / 2400);
    return {
      asset,
      score: aspectScore * 2 + resolution + (asset.featured ? 1.5 : 0) + (asset.id === featuredId ? 3 : 0),
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].asset;
}

function pickFeatureDoc(documents) {
  if (!documents.length) return null;
  const scored = documents.map((doc) => ({
    doc,
    score: (doc.doc?.headings?.length || 0) * 4 + Math.min(30, (doc.doc?.chars || 0) / 300) + (doc.featured ? 10 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0].doc;
}

function fmtCount(n) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`;
  return String(n);
}

/**
 * 根据当前素材自动组合页面区块。
 * 这是“自动排版”的核心：图片按比例入图集，文档按篇幅选主文，CSV 自动出表格。
 */
export function generateBlocks({ site, assets, now = new Date() }) {
  const pool = (assets || [])
    .filter((asset) => asset.published && asset.visibility === 'public')
    .sort(byRecency);
  const images = pool.filter((asset) => asset.kind === 'image');
  const documents = pool.filter((asset) => asset.kind === 'document');
  const csvDocs = documents.filter((doc) => doc.doc?.format === 'csv' && doc.doc?.table?.rows?.length);
  const release = currentRelease(site);
  const totalWords = documents.reduce((sum, doc) => sum + (doc.doc?.chars || 0), 0);
  const template = templateOf(site.layout?.template);
  const order = ORDER[template.key] || ORDER.magazine;

  const heroImage = pickHeroImage(images);
  const featureDoc = pickFeatureDoc(documents);
  const featuredIds = new Set([heroImage?.id, featureDoc?.id].filter(Boolean));

  const mosaicImages = images.filter((asset) => !featuredIds.has(asset.id)).slice(0, 12);
  const galleryImages = mosaicImages.length ? mosaicImages : images.slice(1, 11);
  const docList = documents.filter((asset) => asset.id !== featureDoc?.id).slice(0, 6);
  const allDocs = docList.length ? docList : documents.slice(0, 6);
  const heroStyle = template.key === 'gallery' || template.key === 'showcase' ? 'full'
    : template.key === 'journal' ? 'minimal' : 'split';

  const context = {
    site,
    release,
    images,
    documents,
    totalWords,
    heroImage,
    featureDoc,
    galleryImages,
    allDocs,
    csvDocs,
    template,
    now,
  };

  const builders = {
    hero: () => ({
      id: 'blk_hero',
      type: 'hero',
      title: '',
      enabled: true,
      props: {
        style: heroStyle,
        imageId: heroImage?.id || '',
        kicker: `${release ? releaseLabel(release) : '在线刊物'} · ${pool.length} 件素材`,
        title: site.tagline || '把图文，排成一册刊物。',
        body: site.description || '',
        primaryLabel: '浏览图文库',
        primaryHref: '/library',
        secondaryLabel: featureDoc ? '本期主文' : '最新更新',
        secondaryHref: featureDoc ? `/i/${featureDoc.slug}` : '#timeline',
      },
    }),
    mosaic: () => (galleryImages.length ? {
      id: 'blk_mosaic',
      type: 'mosaic',
      title: TITLES.mosaic,
      enabled: true,
      props: {
        imageIds: galleryImages.map((asset) => asset.id),
        caption: '图集按原始比例自动拼版',
      },
    } : null),
    feature: () => (featureDoc ? {
      id: 'blk_feature',
      type: 'feature',
      title: TITLES.feature,
      enabled: true,
      props: {
        assetId: featureDoc.id,
        showToc: true,
        excerptOnly: true,
      },
    } : null),
    documents: () => (allDocs.length ? {
      id: 'blk_documents',
      type: 'documents',
      title: TITLES.documents,
      enabled: true,
      props: {
        assetIds: allDocs.map((asset) => asset.id),
        style: template.key === 'journal' || template.key === 'gallery' ? 'list' : 'cards',
        showExcerpt: true,
      },
    } : null),
    dataset: () => (csvDocs.length ? {
      id: 'blk_dataset',
      type: 'dataset',
      title: TITLES.dataset,
      enabled: true,
      props: {
        assetId: csvDocs[0].id,
        rows: 6,
      },
    } : null),
    stats: () => ({
      id: 'blk_stats',
      type: 'stats',
      title: '',
      enabled: true,
      props: {
        images: images.length,
        documents: documents.length,
        words: fmtCount(totalWords),
      },
    }),
    timeline: () => (pool.length ? {
      id: 'blk_timeline',
      type: 'timeline',
      title: TITLES.timeline,
      enabled: true,
      props: { limit: 6 },
    } : null),
    cta: () => ({
      id: 'blk_cta',
      type: 'cta',
      title: '',
      enabled: false,
      props: {
        title: '把下一份图文交给 Inkpress',
        body: '登录后台，上传图片或文档，版式会自动重排。',
        label: '进入后台',
        href: '/admin',
      },
    }),
  };

  return order.map((type) => builders[type]?.()).filter(Boolean);
}

/** 重新生成并保留管理员对区块的开关与标题 */
export function regenerateLayout(site, assets) {
  const previous = new Map((site.layout.blocks || []).map((block) => [block.id || block.type, block]));
  const generated = generateBlocks({ site, assets });
  const merged = generated.map((block) => {
    const before = previous.get(block.id);
    return {
      ...block,
      enabled: before ? before.enabled !== false : block.enabled !== false,
      title: before && typeof before.title === 'string' && before.title !== '' ? before.title : block.title,
    };
  });
  site.layout.blocks = merged;
  site.layout.generatedAt = nowISO();
  return merged;
}

/** 自动排版开关打开时，在素材变更后重建首页 */
export function maybeAutoLayout(store, site) {
  if (!site.settings.autoLayout || site.layout.mode === 'manual') return false;
  const assets = store.load('assets', () => ({ assets: [] })).assets;
  regenerateLayout(site, assets);
  site.updatedAt = nowISO();
  site.updatedBy = 'auto-layout';
  store.set('site', site);
  return true;
}

export function blockLabel(type) {
  return TITLES[type] || type;
}

export function describeBlocks(blocks) {
  return (blocks || []).map((block) => ({
    id: block.id,
    type: block.type,
    title: block.title || blockLabel(block.type),
    enabled: block.enabled !== false,
  }));
}
