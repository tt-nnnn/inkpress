export const nowISO = () => new Date().toISOString();

export function uid(prefix = '') {
  return `${prefix}${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
}

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

export function cleanText(value, max = 500) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, max);
}

export function cleanLine(value, max = 200) {
  return cleanText(value, max).replace(/\s+/g, ' ');
}

export function slugify(input, fallback = 'item') {
  const text = String(input || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"“”‘’]/g, '')
    .replace(/[^\p{Script=Han}a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return text || fallback;
}

export function parseTags(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(/[,，、#\n]/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const tag = cleanLine(raw, 24).replace(/^#/, '');
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 8) break;
  }
  return out;
}

export const USERNAME_RE = /^[a-zA-Z0-9_\-\u4e00-\u9fa5]{2,24}$/;

export function passwordProblem(password) {
  if (typeof password !== 'string') return '密码格式不正确';
  if (password.length < 8) return '密码至少需要 8 个字符';
  if (password.length > 200) return '密码过长';
  return '';
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

const LONG_DATE = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const SHORT_DATE = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function formatDate(iso, style = 'long') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return style === 'short' ? SHORT_DATE.format(date) : LONG_DATE.format(date);
}

export function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date);
}

export function isoDay(iso) {
  const date = new Date(iso || Date.now());
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function countReading(text) {
  const source = String(text || '');
  const cjk = (source.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const words = (source.replace(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9][A-Za-z0-9'’\-]*/g) || []).length;
  const minutes = Math.max(1, Math.round(cjk / 350 + words / 220));
  return { chars: source.length, cjk, words, minutes };
}

export function excerptOf(text, limit = 140) {
  const flat = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit).trim()}…`;
}

export function extOf(filename) {
  const name = String(filename || '');
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

const TONES = ['clay', 'moss', 'ink', 'ocean', 'plum', 'amber'];

export function avatarTone(seed) {
  let hash = 0;
  for (const ch of String(seed || '')) hash = (hash * 31 + ch.codePointAt(0)) % 997;
  return TONES[hash % TONES.length];
}

export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
