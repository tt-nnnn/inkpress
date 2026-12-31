import crypto from 'node:crypto';
import { SESSION_COOKIE, SESSION_TTL_MS } from './config.js';
import { HttpError, parseCookies } from './http.js';
import { avatarTone, nowISO, sha256, timingSafeEqual } from './util.js';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function scrypt(password, salt, keylen = SCRYPT.keylen, options = SCRYPT) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, { N: options.N, r: options.r, p: options.p, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, N, r, p, saltB64, hashB64] = parts;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
      N: Number(N), r: Number(r), p: Number(p),
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 权限模型
// ---------------------------------------------------------------------------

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

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

export const ROLES = {
  admin: {
    key: 'admin',
    label: '管理员',
    description: '全部权限，包括用户管理与系统设置',
    perms: [...PERMISSION_KEYS],
  },
  editor: {
    key: 'editor',
    label: '编辑',
    description: '上传、编辑、发布内容，可调整排版',
    perms: ['layout.manage', 'asset.moderate', 'asset.upload', 'asset.update', 'asset.publish'],
  },
  viewer: {
    key: 'viewer',
    label: '成员',
    description: '登录后可阅读成员可见内容，没有管理权限',
    perms: [],
  },
};

export const ROLE_KEYS = Object.keys(ROLES);

export function effectivePermissions(user) {
  if (!user) return [];
  if (user.role === 'admin') return [...PERMISSION_KEYS];
  if (user.disabled) return [];
  const base = new Set(ROLES[user.role]?.perms ?? []);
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

// ---------------------------------------------------------------------------
// 会话
// ---------------------------------------------------------------------------

function pruneSessions(store) {
  const db = store.load('sessions', () => ({ sessions: {} }));
  const now = Date.now();
  let removed = 0;
  for (const [id, session] of Object.entries(db.sessions)) {
    if (!session || Date.parse(session.expiresAt) < now) {
      delete db.sessions[id];
      removed += 1;
    }
  }
  if (removed) store.set('sessions', db);
  return db;
}

export function startSessionGC(store) {
  const timer = setInterval(() => {
    try { pruneSessions(store); } catch (err) { console.error('[session] 清理失败', err); }
  }, 60 * 60 * 1000);
  timer.unref?.();
  return timer;
}

export function createSession(store, user, meta = {}) {
  pruneSessions(store);
  const token = crypto.randomBytes(32).toString('base64url');
  const id = sha256(token);
  const db = store.load('sessions', () => ({ sessions: {} }));
  const session = {
    id,
    userId: user.id,
    csrf: crypto.randomBytes(24).toString('base64url'),
    createdAt: nowISO(),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    lastSeenAt: nowISO(),
    ip: meta.ip || '',
    ua: String(meta.ua || '').slice(0, 200),
  };
  db.sessions[id] = session;
  store.set('sessions', db);
  return { token, session };
}

export function resolveSession(req, store) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const id = sha256(token);
  const db = store.load('sessions', () => ({ sessions: {} }));
  const session = db.sessions[id];
  if (!session) return null;
  if (Date.parse(session.expiresAt) < Date.now()) {
    delete db.sessions[id];
    store.set('sessions', db);
    return null;
  }
  const users = store.load('users', () => ({ users: [] }));
  const user = users.users.find((item) => item.id === session.userId);
  if (!user || user.disabled) return null;
  const lastSeen = Date.parse(session.lastSeenAt || 0);
  if (Date.now() - lastSeen > 10 * 60 * 1000) {
    session.lastSeenAt = nowISO();
    store.set('sessions', db);
  }
  return { token, session, user };
}

export function destroySession(store, token) {
  if (!token) return;
  const id = sha256(token);
  const db = store.load('sessions', () => ({ sessions: {} }));
  if (db.sessions[id]) {
    delete db.sessions[id];
    store.set('sessions', db);
  }
}

export function revokeUserSessions(store, userId, exceptSessionId = '') {
  const db = store.load('sessions', () => ({ sessions: {} }));
  let changed = false;
  for (const [id, session] of Object.entries(db.sessions)) {
    if (session.userId === userId && id !== exceptSessionId) {
      delete db.sessions[id];
      changed = true;
    }
  }
  if (changed) store.set('sessions', db);
}

export function sessionCookie(token) {
  return { name: SESSION_COOKIE, value: token, maxAge: SESSION_TTL_MS / 1000 };
}

// ---------------------------------------------------------------------------
// CSRF / Origin
// ---------------------------------------------------------------------------

export function assertCsrf(ctx) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(ctx.req.method)) return;
  if (!ctx.session) return; // 登录/初始化等匿名接口由 Origin 校验兜底
  const token = ctx.req.headers['x-csrf-token'];
  if (!token || !timingSafeEqual(token, ctx.session.csrf)) {
    throw new HttpError(403, '页面凭证已失效，请刷新后重试', 'csrf');
  }
}

export function assertOrigin(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    throw new HttpError(403, '来源不被允许');
  }
  if (host !== req.headers.host) throw new HttpError(403, '跨站请求已被拒绝');
}

// ---------------------------------------------------------------------------
// 登录限流（内存）
// ---------------------------------------------------------------------------

const attempts = new Map(); // key -> number[] 失败时间戳
const blocked = new Map(); // key -> 截止时间戳
const WINDOW = 15 * 60 * 1000;

function recentFailures(key) {
  const list = (attempts.get(key) || []).filter((t) => Date.now() - t < WINDOW);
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

export function requireUser(ctx) {
  if (!ctx.user) throw new HttpError(401, '请先登录', 'unauthorized');
  return ctx.user;
}

export function requirePerm(ctx, perm) {
  const user = requireUser(ctx);
  if (!hasPermission(user, perm)) throw new HttpError(403, '没有执行该操作的权限', 'forbidden');
  return user;
}
