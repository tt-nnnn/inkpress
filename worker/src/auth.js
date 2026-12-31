import { SESSION_COOKIE, SESSION_TTL_MS } from './config.js';
import { HttpError, parseCookies, serializeCookie } from './http.js';
import { avatarTone, nowISO } from './util.js';
import * as store from './store.js';

const PBKDF2_ITERATIONS = 60000;
const encoder = new TextEncoder();

export const PERMISSIONS = [
  { key: 'site.manage', label: '站点与版本设置', group: '站点', hint: '改站名、版本名称、主题与文案' },
  { key: 'layout.manage', label: '排版与布局', group: '站点', hint: '重新生成自动排版、调整区块' },
  { key: 'asset.moderate', label: '查看全部素材', group: '内容', hint: '包括未发布、成员可见与私密素材' },
  { key: 'asset.upload', label: '上传素材', group: '内容', hint: '上传图片与文档' },
  { key: 'asset.update', label: '编辑素材', group: '内容', hint: '改标题、摘要、标签、可见性' },
  { key: 'asset.delete', label: '删除素材', group: '内容', hint: '从内容库移除并删除文件' },
  { key: 'asset.publish', label: '发布 / 下线', group: '内容', hint: '控制素材是否出现在公开站点' },
  { key: 'user.manage', label: '用户与权限', group: '系统', hint: '创建账号、分配角色与权限' },
  { key: 'audit.read', label: '查看审计日志', group: '系统', hint: '谁在什么时候做了什么' },
  { key: 'settings.manage', label: '系统设置', group: '系统', hint: '上传上限、维护模式等' },
];

export const PERMISSION_KEYS = PERMISSIONS.map((item) => item.key);

export const ROLES = {
  admin: { key: 'admin', label: '管理员', description: '全部权限，包括用户管理与系统设置', perms: [...PERMISSION_KEYS] },
  editor: {
    key: 'editor', label: '编辑', description: '上传、编辑、发布内容，可调整排版',
    perms: ['layout.manage', 'asset.moderate', 'asset.upload', 'asset.update', 'asset.publish'],
  },
  viewer: { key: 'viewer', label: '成员', description: '登录后可阅读成员可见内容，没有管理权限', perms: [] },
};

export const ROLE_KEYS = Object.keys(ROLES);

export function effectivePermissions(user) {
  if (!user) return [];
  if (user.role === 'admin') return [...PERMISSION_KEYS];
  if (user.disabled) return [];
  const base = new Set(ROLES[user.role]?.perms || []);
  for (const key of user.grants || []) if (PERMISSION_KEYS.includes(key)) base.add(key);
  for (const key of user.revokes || []) base.delete(key);
  return PERMISSION_KEYS.filter((key) => base.has(key));
}

export function hasPermission(user, key) {
  return effectivePermissions(user).includes(key);
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    title: user.title || '',
    role: user.role,
    roleLabel: ROLES[user.role]?.label || user.role,
    grants: user.grants || [],
    revokes: user.revokes || [],
    permissions: effectivePermissions(user),
    disabled: Boolean(user.disabled),
    tone: avatarTone(user.username),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || null,
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function sha256HexBytes(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iterations = Number(parts[1]);
    const salt = base64ToBytes(parts[2]);
    const expected = base64ToBytes(parts[3]);
    const key = await crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      key,
      expected.length * 8,
    ));
    if (bits.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i += 1) diff |= bits[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export function sessionCookie(token) {
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: SESSION_TTL_MS / 1000,
    httpOnly: true,
    sameSite: 'Lax',
    secure: true,
  });
}

export async function createSession(env, user, meta = {}) {
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const id = await sha256Hex(token);
  const session = {
    id,
    userId: user.id,
    csrf: base64url(crypto.getRandomValues(new Uint8Array(24))),
    createdAt: nowISO(),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    lastSeenAt: nowISO(),
    ip: meta.ip || '',
    ua: String(meta.ua || '').slice(0, 200),
  };
  await store.pruneSessions(env);
  await store.insertSession(env, session);
  return { token, session };
}

export async function resolveSession(request, env) {
  const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
  if (!token) return null;
  const id = await sha256Hex(token);
  const session = await store.getSessionById(env, id);
  if (!session) return null;
  if (Date.parse(session.expires_at) < Date.now()) {
    await store.deleteSessionRow(env, id);
    return null;
  }
  const user = await store.getUserById(env, session.user_id);
  if (!user || user.disabled) return null;
  return { token, session, user };
}

export async function destroySession(env, token) {
  if (!token) return;
  const id = await sha256Hex(token);
  await store.deleteSessionRow(env, id);
}

export async function revokeUserSessions(env, userId, exceptId = '') {
  await store.deleteUserSessions(env, userId, exceptId);
}

export function assertCsrf(ctx) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(ctx.method)) return;
  if (!ctx.session) return;
  const token = ctx.request.headers.get('x-csrf-token');
  if (!token || !timingSafeEqual(token, ctx.session.csrf)) {
    throw new HttpError(403, '页面凭证已失效，请刷新后重试', 'csrf');
  }
}

export function assertOrigin(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, '来源不被允许'); }
  if (host !== new URL(request.url).host) throw new HttpError(403, '跨站请求已被拒绝');
}

function timingSafeEqual(a, b) {
  const left = String(a);
  const right = String(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function requireUser(ctx) {
  if (!ctx.user) throw new HttpError(401, '请先登录', 'unauthorized');
  return ctx.user;
}

export function requirePerm(ctx, permission) {
  const user = requireUser(ctx);
  if (!hasPermission(user, permission)) throw new HttpError(403, '没有执行该操作的权限', 'forbidden');
  return user;
}

// 登录限流（单 isolate 内存；部署后每个边缘节点独立计数）
const attempts = new Map();
const blocked = new Map();
const WINDOW = 15 * 60 * 1000;

function recentFailures(key) {
  const list = (attempts.get(key) || []).filter((time) => Date.now() - time < WINDOW);
  attempts.set(key, list);
  return list;
}

export function loginLockSeconds(ip, username) {
  const keys = [`ip:${ip}`, `user:${String(username || '').toLowerCase()}`];
  let remaining = 0;
  for (const key of keys) {
    const until = blocked.get(key) || 0;
    remaining = Math.max(remaining, Math.ceil((until - Date.now()) / 1000));
  }
  return Math.max(0, remaining);
}

export function noteLoginFailure(ip, username) {
  const keys = [`ip:${ip}`, `user:${String(username || '').toLowerCase()}`];
  for (const key of keys) {
    const list = recentFailures(key);
    list.push(Date.now());
    attempts.set(key, list);
    if (list.length >= 10) blocked.set(key, Date.now() + 15 * 60 * 1000);
    else if (list.length >= 7) blocked.set(key, Date.now() + 5 * 60 * 1000);
    else if (list.length >= 5) blocked.set(key, Date.now() + 60 * 1000);
  }
}

export function clearLoginFailures(ip, username) {
  attempts.delete(`ip:${ip}`);
  attempts.delete(`user:${String(username || '').toLowerCase()}`);
  blocked.delete(`ip:${ip}`);
  blocked.delete(`user:${String(username || '').toLowerCase()}`);
}
