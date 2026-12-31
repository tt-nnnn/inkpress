import crypto from 'node:crypto';
import { nowISO } from './util.js';
import { detectUpload, storeUpload, deleteStoredFile, uploadPath } from './upload.js';
import { extractDocument } from './docparse.js';

export const VISIBILITIES = ['public', 'members', 'private'];

export function allAssets(storeRef) {
  return storeRef.load('assets', () => ({ assets: [] })).assets;
}

export function findAsset(storeRef, id) {
  return allAssets(storeRef).find((asset) => asset.id === id) || null;
}

export function findAssetBySlug(storeRef, slug) {
  return allAssets(storeRef).find((asset) => asset.slug === slug) || null;
}

export function canView(asset, user) {
  if (!asset) return false;
  const isStaff = Boolean(user && (user.role === 'admin' || (user.permissions || []).includes('asset.moderate')));
  if (!asset.published && !isStaff) return false;
  if (asset.visibility === 'private') return isStaff;
  if (asset.visibility === 'members') return Boolean(user);
  return true;
}

export function visibleAssets(storeRef, user) {
  return allAssets(storeRef).filter((asset) => canView(asset, user));
}

export function assetAspect(asset) {
  if (asset.width && asset.height) return asset.width / asset.height;
  return 4 / 3;
}

export function fileUrl(asset) {
  return `/files/${asset.stored}`;
}

export function pageUrl(asset) {
  return `/i/${asset.slug}`;
}

/** 列表/详情 API 用的安全视图（不泄露上传目录） */
export function assetView(asset, { detail = false } = {}) {
  if (!asset) return null;
  const doc = asset.doc || null;
  return {
    id: asset.id,
    kind: asset.kind,
    format: asset.kind === 'image' ? asset.ext : doc?.format || asset.ext,
    title: asset.title,
    slug: asset.slug,
    summary: asset.summary || '',
    tags: asset.tags || [],
    visibility: asset.visibility,
    published: Boolean(asset.published),
    featured: Boolean(asset.featured),
    order: asset.order || 0,
    size: asset.size,
    width: asset.width || 0,
    height: asset.height || 0,
    aspect: assetAspect(asset),
    originalName: asset.originalName,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
    uploadedByName: asset.uploadedByName || '',
    url: pageUrl(asset),
    fileUrl: fileUrl(asset),
    downloadUrl: `${fileUrl(asset)}?download=1`,
    doc: doc ? {
      format: doc.format,
      headings: (doc.headings || []).slice(0, 30),
      minutes: doc.minutes || 1,
      chars: doc.chars || 0,
      words: doc.words || 0,
      table: doc.table
        ? { headers: doc.table.headers, rows: (doc.table.rows || []).slice(0, 6), totalRows: doc.table.totalRows }
        : undefined,
      html: detail ? doc.html || '' : undefined,
    } : undefined,
  };
}

function normalizeTitle(raw, fallback = '未命名素材') {
  const name = String(raw || '')
    .replace(/\.[a-zA-Z0-9]{1,8}$/, '')
    .replace(/^\d{4}[-_.年]?\d{1,2}[-_.月]?\d{1,2}日?[\s_-]*/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (name || fallback).slice(0, 120);
}

function uniqueSlug(assets, title, fallback) {
  const base = slugifySafe(title) || fallback;
  if (!assets.some((asset) => asset.slug === base)) return base;
  for (let i = 2; i < 999; i += 1) {
    const candidate = `${base}-${i}`;
    if (!assets.some((asset) => asset.slug === candidate)) return candidate;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

function slugifySafe(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"“”‘’]/g, '')
    .replace(/[^\p{Script=Han}a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * 处理一次上传：识别类型 → 落盘 → 解析文档 → 写入内容库。
 */
export async function addAsset({ store: storeRef, buffer, filename, fields = {}, user }) {
  const detected = detectUpload(buffer, filename);
  const { hash, stored, size } = await storeUpload(buffer, detected.ext);

  const db = storeRef.load('assets', () => ({ assets: [] }));
  const assets = db.assets;

  let doc = null;
  let meta = {};
  if (detected.kind === 'document') {
    const extracted = extractDocument({ ext: detected.ext, buffer, text: detected.text });
    meta = extracted.meta || {};
    const plain = extracted.text || '';
    const reading = countReading(plain);
    doc = {
      format: extracted.format,
      html: extracted.html || '',
      headings: extracted.headings || [],
      chars: reading.chars,
      words: reading.words,
      minutes: reading.minutes,
      table: extracted.table
        ? {
            headers: extracted.table.headers,
            rows: (extracted.table.rows || []).slice(0, 8),
            totalRows: extracted.table.totalRows,
            truncated: extracted.table.truncated,
          }
        : undefined,
    };
  }

  const title = cleanTitle(fields.title || meta.title || normalizeTitle(filename));
  const summary = (fields.summary || meta.summary || meta.description || excerptOf(doc?.html ? stripHtml(doc.html) : '', 150)).slice(0, 300);
  const tags = parseTags([...(fields.tags ? [fields.tags] : []), ...(meta.tags || [])]);
  const visibility = VISIBILITIES.includes(fields.visibility) ? fields.visibility : 'public';
  const published = fields.published === 'false' ? false : fields.published === 'true' ? true : true;
  const order = assets.reduce((max, asset) => Math.max(max, asset.order || 0), 0) + 1;

  const asset = {
    id: `a_${crypto.randomBytes(8).toString('hex')}`,
    kind: detected.kind,
    ext: detected.ext,
    mime: detected.mime,
    stored,
    sha256: hash,
    size,
    width: detected.width || 0,
    height: detected.height || 0,
    originalName: filename,
    title,
    slug: uniqueSlug(assets, title, detected.kind === 'image' ? 'image' : 'document'),
    summary: summary || '',
    tags,
    visibility,
    published,
    featured: false,
    order,
    doc,
    searchText: doc
      ? stripHtml(doc.html || '').slice(0, 20000)
      : `${title} ${filename}`.slice(0, 4000),
    createdAt: nowISO(),
    updatedAt: nowISO(),
    uploadedBy: user?.id || '',
    uploadedByName: user?.displayName || user?.username || '',
  };

  assets.push(asset);
  storeRef.set('assets', db);
  return asset;
}

export function updateAsset(storeRef, id, patch = {}) {
  const db = storeRef.load('assets', () => ({ assets: [] }));
  const asset = db.assets.find((item) => item.id === id);
  if (!asset) return null;

  if (patch.title !== undefined) {
    const nextTitle = cleanTitle(patch.title) || asset.title;
    if (nextTitle !== asset.title) {
      asset.title = nextTitle.slice(0, 120);
      asset.slug = uniqueSlug(db.assets.filter((item) => item.id !== id), asset.title, 'item');
    }
  }
  if (patch.summary !== undefined) asset.summary = String(patch.summary || '').trim().slice(0, 300);
  if (patch.tags !== undefined) asset.tags = parseTags(patch.tags);
  if (patch.visibility !== undefined && VISIBILITIES.includes(patch.visibility)) asset.visibility = patch.visibility;
  if (patch.published !== undefined) asset.published = Boolean(patch.published);
  if (patch.featured !== undefined) asset.featured = Boolean(patch.featured);
  if (patch.order !== undefined && Number.isFinite(Number(patch.order))) asset.order = Number(patch.order);
  asset.updatedAt = nowISO();
  storeRef.set('assets', db);
  return asset;
}

export function removeAsset(storeRef, id) {
  const db = storeRef.load('assets', () => ({ assets: [] }));
  const index = db.assets.findIndex((item) => item.id === id);
  if (index < 0) return null;
  const [asset] = db.assets.splice(index, 1);
  storeRef.set('assets', db);
  const stillUsed = db.assets.some((item) => item.stored === asset.stored);
  if (!stillUsed) deleteStoredFile(asset.stored);
  return asset;
}

export function assetFilePath(asset) {
  return uploadPath(asset.stored);
}

export function counts(storeRef) {
  const assets = allAssets(storeRef);
  return {
    total: assets.length,
    images: assets.filter((a) => a.kind === 'image').length,
    documents: assets.filter((a) => a.kind === 'document').length,
    published: assets.filter((a) => a.published).length,
    draft: assets.filter((a) => !a.published).length,
    members: assets.filter((a) => a.visibility === 'members').length,
    private: assets.filter((a) => a.visibility === 'private').length,
    bytes: assets.reduce((sum, a) => sum + (a.size || 0), 0),
  };
}

export function storageBytes() {
  return 0;
}

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function cleanTitle(text) {
  return String(text || '')
    .replace(/[\r\n\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function countReading(text) {
  const source = String(text || '');
  const cjk = (source.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const words = (source.replace(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9][A-Za-z0-9'’\-]*/g) || []).length;
  return {
    chars: source.length,
    words,
    cjk,
    minutes: Math.max(1, Math.round(cjk / 350 + words / 220)),
  };
}

function parseTags(input) {
  const list = [];
  for (const raw of input || []) {
    const parts = String(raw).split(/[,，、#\n]/);
    for (const part of parts) {
      const tag = part.trim().replace(/^#/, '').slice(0, 24);
      if (tag && !list.some((item) => item.toLowerCase() === tag.toLowerCase()) && list.length < 8) list.push(tag);
    }
  }
  return list;
}

function excerptOf(text, limit) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit).trim()}…`;
}
