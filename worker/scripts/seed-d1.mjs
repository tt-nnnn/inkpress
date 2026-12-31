/** 把本地 data/ 中的站点、素材与管理员同步进 Cloudflare D1 + KV。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../src/auth.js';

const token = process.env.CF_TOKEN;
const accountId = process.env.CF_ACCOUNT_ID;
const d1Id = process.env.CF_D1_ID;
const kvId = process.env.CF_KV_ID;
const adminPassword = process.env.INKPRESS_ADMIN_PASSWORD;

if (!token || !accountId || !d1Id || !kvId) {
  console.error('需要 CF_TOKEN / CF_ACCOUNT_ID / CF_D1_ID / CF_KV_ID');
  process.exit(1);
}
if (!adminPassword) {
  console.error('需要 INKPRESS_ADMIN_PASSWORD（Worker 端管理员密码）');
  process.exit(1);
}

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const dataDir = path.join(root, 'data');
const uploadDir = path.join(dataDir, 'uploads');
const apiBase = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;

async function cf(pathname, options = {}) {
  const res = await fetch(apiBase + pathname, {
    ...options,
    headers: { authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw new Error(`${pathname} -> ${res.status} ${String(text).slice(0, 300)}`);
  return data;
}

async function d1(sql, params = []) {
  const data = await cf(`/d1/database/${d1Id}/query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sql, params }),
  });
  if (data.success === false) throw new Error(JSON.stringify(data.errors));
  return data.result?.[0]?.results || [];
}

const site = JSON.parse(await fs.readFile(path.join(dataDir, 'site.json'), 'utf8'));
const assets = JSON.parse(await fs.readFile(path.join(dataDir, 'assets.json'), 'utf8')).assets;
const users = JSON.parse(await fs.readFile(path.join(dataDir, 'users.json'), 'utf8')).users;

site.settings.maxUploadMB = 20;
site.updatedAt = new Date().toISOString();
site.updatedBy = 'worker-seed';

const admin = users.find((user) => user.role === 'admin') || {
  id: 'u_admin',
  username: 'admin',
  displayName: '主编',
  title: '站长',
  role: 'admin',
  grants: [],
  revokes: [],
  createdAt: new Date().toISOString(),
  lastLoginAt: null,
};

const passwordHash = await hashPassword(adminPassword);
const existingUser = await d1('SELECT id FROM users WHERE id = ?', [admin.id]);
if (existingUser.length) {
  await d1('UPDATE users SET display_name = ?, title = ?, role = ?, password_hash = ?, disabled = 0 WHERE id = ?', [
    admin.displayName || '主编', admin.title || '站长', 'admin', passwordHash, admin.id,
  ]);
  console.log('admin updated:', admin.id);
} else {
  await d1(`INSERT INTO users
    (id, username, display_name, title, role, grants, revokes, password_hash, disabled, created_at, last_login_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL)`, [
    admin.id, admin.username, admin.displayName || '主编', admin.title || '站长', 'admin',
    JSON.stringify(admin.grants || []), JSON.stringify(admin.revokes || []),
    passwordHash, admin.createdAt || new Date().toISOString(),
  ]);
  console.log('admin inserted:', admin.id);
}

await d1(`INSERT INTO site (id, data, updated_at) VALUES (1, ?, ?)
  ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`, [
  JSON.stringify(site), site.updatedAt,
]);
console.log('site saved:', site.name, site.releases.find((item) => item.current)?.name);

for (const asset of assets) {
  const filePath = path.join(uploadDir, asset.stored);
  const bytes = await fs.readFile(filePath).catch(() => null);
  if (!bytes) {
    console.warn('missing file:', asset.stored);
    continue;
  }
  const kvKey = asset.stored;
  const put = await fetch(`${apiBase}/storage/kv/namespaces/${kvId}/values/${encodeURIComponent(kvKey)}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
    body: bytes,
  });
  if (!put.ok) throw new Error(`KV ${kvKey} -> ${put.status} ${(await put.text()).slice(0, 200)}`);

  const exists = await d1('SELECT id FROM assets WHERE id = ?', [asset.id]);
  const params = [
    asset.id, asset.kind, asset.ext, asset.mime, asset.stored, asset.sha256, asset.size,
    asset.width || 0, asset.height || 0, asset.originalName, asset.title, asset.slug,
    asset.summary || '', JSON.stringify(asset.tags || []), asset.visibility,
    asset.published ? 1 : 0, asset.featured ? 1 : 0, asset.order || 0,
    asset.doc ? JSON.stringify(asset.doc) : null, asset.searchText || '',
    asset.createdAt, asset.updatedAt, asset.uploadedBy || '', asset.uploadedByName || '',
  ];
  if (exists.length) {
    await d1(`UPDATE assets SET title=?, slug=?, summary=?, tags=?, visibility=?, published=?, featured=?,
      sort_order=?, doc=?, search_text=?, updated_at=? WHERE id=?`, [
      asset.title, asset.slug, asset.summary || '', JSON.stringify(asset.tags || []), asset.visibility,
      asset.published ? 1 : 0, asset.featured ? 1 : 0, asset.order || 0,
      asset.doc ? JSON.stringify(asset.doc) : null, asset.searchText || '', asset.updatedAt, asset.id,
    ]);
  } else {
    await d1(`INSERT INTO assets
      (id, kind, ext, mime, storage_key, sha256, size, width, height, original_name, title, slug,
       summary, tags, visibility, published, featured, sort_order, doc, search_text, created_at,
       updated_at, uploaded_by, uploaded_by_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, params);
  }
  console.log('asset:', asset.id, asset.title);
}

await d1('DELETE FROM sessions');
await d1('DELETE FROM audit');

const counts = await d1('SELECT COUNT(*) AS n FROM assets');
const userCount = await d1('SELECT COUNT(*) AS n FROM users');
console.log(JSON.stringify({ assets: counts[0]?.n, users: userCount[0]?.n, site: site.name }));
