export const VISIBILITIES = ['public', 'members', 'private'];

export function fileUrl(asset) {
  return `/files/${asset.stored}`;
}

export function pageUrl(asset) {
  return `/i/${asset.slug}`;
}

export function assetAspect(asset) {
  if (asset.width && asset.height) return asset.width / asset.height;
  return 4 / 3;
}

export function canView(asset, user) {
  if (!asset) return false;
  const isStaff = Boolean(user && (user.role === 'admin' || (user.permissions || []).includes('asset.moderate')));
  if (!asset.published && !isStaff) return false;
  if (asset.visibility === 'private') return isStaff;
  if (asset.visibility === 'members') return Boolean(user);
  return true;
}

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
