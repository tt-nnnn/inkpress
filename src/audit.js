import { uid, nowISO } from './util.js';

const MAX_ENTRIES = 800;

/**
 * 审计日志：写操作留痕，后台可查。
 */
export function audit(store, { actor, action, target = '', detail = '', ip = '' }) {
  const db = store.load('audit', () => ({ entries: [] }));
  db.entries.unshift({
    id: uid('log_'),
    at: nowISO(),
    actorId: actor?.id || '',
    actorName: actor?.displayName || actor?.username || '匿名',
    action,
    target,
    detail: String(detail).slice(0, 300),
    ip: String(ip).slice(0, 64),
  });
  if (db.entries.length > MAX_ENTRIES) db.entries.length = MAX_ENTRIES;
  store.set('audit', db);
}

export function listAudit(store, { q = '', limit = 100 } = {}) {
  const db = store.load('audit', () => ({ entries: [] }));
  const keyword = q.trim().toLowerCase();
  const rows = keyword
    ? db.entries.filter((entry) => `${entry.actorName} ${entry.action} ${entry.target} ${entry.detail}`.toLowerCase().includes(keyword))
    : db.entries;
  return rows.slice(0, Math.min(500, Math.max(1, Number(limit) || 100)));
}
