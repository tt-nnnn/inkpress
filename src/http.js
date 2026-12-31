import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { COOKIE_SECURE } from './config.js';

export class HttpError extends Error {
  constructor(status, message, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MIME = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  zip: 'application/zip',
  woff2: 'font/woff2',
  woff: 'font/woff',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

export function contentTypeFor(ext) {
  return MIME[String(ext || '').toLowerCase()] || 'application/octet-stream';
}

export const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export function baseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

export function htmlHeaders(res) {
  baseHeaders(res);
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Cache-Control', 'no-cache');
}

export function send(res, status, body, type = 'text/plain; charset=utf-8', headers = {}) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

export function sendHtml(res, status, html) {
  htmlHeaders(res);
  send(res, status, html, 'text/html; charset=utf-8');
}

export function sendText(res, status, text) {
  baseHeaders(res);
  send(res, status, text);
}

export function sendJson(res, status, payload, headers = {}) {
  baseHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  send(res, status, JSON.stringify(payload), 'application/json; charset=utf-8', headers);
}

export function redirect(res, location, status = 302) {
  if (res.headersSent) return;
  res.writeHead(status, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  if (options.secure ?? COOKIE_SECURE) parts.push('Secure');
  return parts.join('; ');
}

export async function readBody(req, limit) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared && declared > limit) throw new HttpError(413, `请求体超过上限（${limit} 字节）`);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, '请求体超过上限');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req, limit = 1024 * 1024) {
  const body = await readBody(req, limit);
  if (!body.length) return {};
  try {
    const parsed = JSON.parse(body.toString('utf8'));
    if (parsed && typeof parsed === 'object') return parsed;
    throw new Error('not an object');
  } catch {
    throw new HttpError(400, 'JSON 格式不正确');
  }
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 仅允许站内绝对路径或 http(s) 链接 */
export function safeUrl(value, fallback = '#') {
  const url = String(value ?? '').trim();
  if (!url) return fallback;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('#')) return url;
  if (/^mailto:[^\s]+$/i.test(url)) return url;
  return fallback;
}

export async function serveStatic(req, res, rootDir, pathname) {
  const decoded = decodeURIComponent(pathname);
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const target = path.resolve(rootDir, `.${normalized}`);
  if (!target.startsWith(path.resolve(rootDir))) {
    sendText(res, 403, 'Forbidden');
    return true;
  }
  try {
    const stat = await fsp.stat(target);
    if (!stat.isFile()) return false;
    const ext = path.extname(target).slice(1);
    baseHeaders(res);
    res.setHeader('Content-Type', contentTypeFor(ext));
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Length', stat.size);
    if (req.method === 'HEAD') {
      res.writeHead(200);
      res.end();
      return true;
    }
    fs.createReadStream(target).pipe(res);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false;
    throw err;
  }
}

/**
 * 支持单段 Range 的文件响应（PDF 内嵌预览需要）。
 */
export async function serveFile(req, res, absPath, options = {}) {
  let stat;
  try {
    stat = await fsp.stat(absPath);
  } catch {
    throw new HttpError(404, '文件不存在');
  }
  const type = options.type || contentTypeFor(path.extname(absPath).slice(1));
  const etag = options.etag ? `"${options.etag}"` : '';
  if (etag && req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag });
    res.end();
    return;
  }
  baseHeaders(res);
  res.setHeader('Content-Type', type);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', options.cacheControl || 'private, max-age=86400');
  if (etag) res.setHeader('ETag', etag);
  if (options.download) {
    const name = encodeURIComponent(options.download);
    res.setHeader('Content-Disposition', `attachment; filename="${name}"; filename*=UTF-8''${name}`);
  } else if (options.inlineName) {
    const name = encodeURIComponent(options.inlineName);
    res.setHeader('Content-Disposition', `inline; filename="${name}"; filename*=UTF-8''${name}`);
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      end = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1,
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(absPath, { start, end }).pipe(res);
      return;
    }
  }
  res.writeHead(200, { 'Content-Length': stat.size });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(absPath).pipe(res);
}
