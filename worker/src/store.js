import { nowISO, uid } from './util.js';
import { defaultSite, normalizeSite } from './site.js';

function parseJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

export function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    title: row.title || '',
    role: row.role,
    grants: parseJson(row.grants, []),
    revokes: parseJson(row.revokes, []),
    passwordHash: row.password_hash,
    disabled: Boolean(row.disabled),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

export function rowToAsset(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    ext: row.ext,
    mime: row.mime,
    stored: row.storage_key,
    sha256: row.sha256,
    size: row.size,
    width: row.width,
    height: row.height,
    originalName: row.original_name,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    tags: parseJson(row.tags, []),
    visibility: row.visibility,
    published: Boolean(row.published),
    featured: Boolean(row.featured),
    order: row.sort_order,
    doc: parseJson(row.doc, null),
    searchText: row.search_text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    uploadedBy: row.uploaded_by,
    uploadedByName: row.uploaded_by_name,
  };
}

export async function listUsers(env) {
  const { results } = await env.DB.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
  return results.map(rowToUser);
}

export async function getUserById(env, id) {
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return rowToUser(row);
}

export async function getUserByName(env, username) {
  const row = await env.DB.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').bind(String(username || '')).first();
  return rowToUser(row);
}

export async function countUsers(env) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  return Number(row?.n || 0);
}

export async function insertUser(env, user) {
  await env.DB.prepare(`INSERT INTO users
    (id, username, display_name, title, role, grants, revokes, password_hash, disabled, created_at, last_login_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      user.id, user.username, user.displayName || '', user.title || '', user.role,
      JSON.stringify(user.grants || []), JSON.stringify(user.revokes || []),
      user.passwordHash, user.disabled ? 1 : 0, user.createdAt || nowISO(), user.lastLoginAt || null,
    ).run();
}

export async function updateUser(env, user) {
  await env.DB.prepare(`UPDATE users SET
    display_name = ?, title = ?, role = ?, grants = ?, revokes = ?,
    password_hash = ?, disabled = ?, last_login_at = ?
    WHERE id = ?`)
    .bind(
      user.displayName || '', user.title || '', user.role,
      JSON.stringify(user.grants || []), JSON.stringify(user.revokes || []),
      user.passwordHash, user.disabled ? 1 : 0, user.lastLoginAt || null, user.id,
    ).run();
}

export async function deleteUserRow(env, id) {
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
}

export async function listAssets(env) {
  const { results } = await env.DB.prepare('SELECT * FROM assets ORDER BY created_at DESC').all();
  return results.map(rowToAsset);
}

export async function getAssetById(env, id) {
  const row = await env.DB.prepare('SELECT * FROM assets WHERE id = ?').bind(id).first();
  return rowToAsset(row);
}

export async function getAssetBySlug(env, slug) {
  const row = await env.DB.prepare('SELECT * FROM assets WHERE slug = ?').bind(slug).first();
  return rowToAsset(row);
}

export async function getAssetByStorage(env, storageKey) {
  const row = await env.DB.prepare('SELECT * FROM assets WHERE storage_key = ? LIMIT 1').bind(storageKey).first();
  return rowToAsset(row);
}

export async function insertAsset(env, asset) {
  await env.DB.prepare(`INSERT INTO assets
    (id, kind, ext, mime, storage_key, sha256, size, width, height, original_name, title, slug, summary, tags,
     visibility, published, featured, sort_order, doc, search_text, created_at, updated_at, uploaded_by, uploaded_by_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      asset.id, asset.kind, asset.ext, asset.mime, asset.stored, asset.sha256, asset.size,
      asset.width || 0, asset.height || 0, asset.originalName, asset.title, asset.slug, asset.summary,
      JSON.stringify(asset.tags || []), asset.visibility, asset.published ? 1 : 0, asset.featured ? 1 : 0,
      asset.order || 0, asset.doc ? JSON.stringify(asset.doc) : null, asset.searchText || '',
      asset.createdAt, asset.updatedAt, asset.uploadedBy || '', asset.uploadedByName || '',
    ).run();
}

export async function updateAssetRow(env, asset) {
  await env.DB.prepare(`UPDATE assets SET
    title = ?, slug = ?, summary = ?, tags = ?, visibility = ?, published = ?, featured = ?,
    sort_order = ?, doc = ?, search_text = ?, updated_at = ?
    WHERE id = ?`)
    .bind(
      asset.title, asset.slug, asset.summary || '', JSON.stringify(asset.tags || []),
      asset.visibility, asset.published ? 1 : 0, asset.featured ? 1 : 0, asset.order || 0,
      asset.doc ? JSON.stringify(asset.doc) : null, asset.searchText || '', asset.updatedAt, asset.id,
    ).run();
}

export async function deleteAssetRow(env, id) {
  await env.DB.prepare('DELETE FROM assets WHERE id = ?').bind(id).run();
}

export async function getSite(env) {
  const row = await env.DB.prepare('SELECT data FROM site WHERE id = 1').first();
  if (!row) return normalizeSite(defaultSite());
  try {
    return normalizeSite(JSON.parse(row.data));
  } catch {
    return normalizeSite(defaultSite());
  }
}

export async function saveSite(env, site) {
  const data = JSON.stringify(site);
  await env.DB.prepare(`INSERT INTO site (id, data, updated_at) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
    .bind(data, site.updatedAt || nowISO()).run();
}

export async function insertSession(env, session) {
  await env.DB.prepare(`INSERT INTO sessions (id, user_id, csrf, created_at, expires_at, last_seen_at, ip, ua)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(session.id, session.userId, session.csrf, session.createdAt, session.expiresAt, session.lastSeenAt, session.ip || '', session.ua || '')
    .run();
}

export async function getSessionById(env, id) {
  return env.DB.prepare('SELECT * FROM sessions WHERE id = ?').bind(id).first();
}

export async function deleteSessionRow(env, id) {
  await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
}

export async function deleteUserSessions(env, userId, exceptId = '') {
  if (exceptId) {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(userId, exceptId).run();
  } else {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
  }
}

export async function pruneSessions(env) {
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowISO()).run();
}

export async function addAudit(env, entry) {
  await env.DB.prepare(`INSERT INTO audit (id, at, actor_id, actor_name, action, target, detail, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      entry.id || uid('log_'), entry.at || nowISO(), entry.actorId || '', entry.actorName || '',
      entry.action || '', entry.target || '', entry.detail || '', entry.ip || '',
    ).run();
  // 保留最近 800 条，避免日志无限增长
  await env.DB.prepare(`DELETE FROM audit WHERE id NOT IN (
    SELECT id FROM audit ORDER BY at DESC LIMIT 800
  )`).run();
}

export async function listAudit(env, limit = 120) {
  const { results } = await env.DB.prepare('SELECT * FROM audit ORDER BY at DESC LIMIT ?')
    .bind(Math.min(500, Math.max(1, Number(limit) || 120))).all();
  return results;
}
