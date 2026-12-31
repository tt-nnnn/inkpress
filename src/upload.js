import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { UPLOAD_DIR } from './config.js';
import { HttpError } from './http.js';
import { extOf, sha256 } from './util.js';

// ---------------------------------------------------------------------------
// multipart/form-data 解析（整包缓冲，默认上限 40MB 足够自托管场景）
// ---------------------------------------------------------------------------

export function parseMultipart(buffer, boundary) {
  if (!boundary) throw new HttpError(400, '缺少 multipart boundary');
  const delimiter = Buffer.from(`--${boundary}`);
  const nextDelimiter = Buffer.from(`\r\n--${boundary}`);
  const fields = {};
  const files = [];

  let index = buffer.indexOf(delimiter);
  if (index < 0) throw new HttpError(400, '上传数据格式不正确');
  index += delimiter.length;

  for (let guard = 0; guard < 200; guard += 1) {
    if (buffer[index] === 0x2d && buffer[index + 1] === 0x2d) break; // --
    if (buffer[index] === 0x0d && buffer[index + 1] === 0x0a) index += 2;

    const headerEnd = buffer.indexOf('\r\n\r\n', index);
    if (headerEnd < 0) throw new HttpError(400, '上传数据不完整');
    const headerText = buffer.subarray(index, headerEnd).toString('utf8');
    let dataStart = headerEnd + 4;

    let contentEnd = buffer.indexOf(nextDelimiter, dataStart);
    if (contentEnd < 0) throw new HttpError(400, '上传数据不完整');
    // 去掉数据末尾的 \r\n
    const dataEnd = contentEnd;

    const headers = {};
    for (const line of headerText.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
    const disposition = headers['content-disposition'] || '';
    const nameMatch = /(?:^|;\s*)name="([^"]*)"/i.exec(disposition);
    const filenameMatch = /(?:^|;\s*)filename="([^"]*)"/i.exec(disposition);
    const filenameStar = /(?:^|;\s*)filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition);
    const field = nameMatch ? nameMatch[1] : '';
    const filename = filenameStar
      ? safeDecodeURIComponent(filenameStar[1].replace(/^"|"$/g, ''))
      : filenameMatch
        ? safeDecodeURIComponent(filenameMatch[1])
        : '';

    const data = buffer.subarray(dataStart, dataEnd);
    if (filename) {
      files.push({
        field,
        filename: path.basename(filename).slice(0, 180),
        type: headers['content-type'] || 'application/octet-stream',
        data,
      });
    } else if (field) {
      fields[field] = data.toString('utf8');
    }

    index = contentEnd + 2 + delimiter.length;
  }
  return { fields, files };
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// ---------------------------------------------------------------------------
// 类型识别
// ---------------------------------------------------------------------------

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
const TEXT_DOC_EXT = new Set(['md', 'markdown', 'txt', 'csv', 'json', 'html', 'htm']);

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
};

export const SUPPORTED_UPLOAD_HINT = 'PNG / JPG / WebP / GIF / AVIF、PDF、DOCX、Markdown、TXT、CSV、JSON、HTML';

export function detectUpload(buffer, originalName) {
  const ext = extOf(originalName);
  if (!ext) throw new HttpError(415, '文件缺少扩展名');
  const name = String(originalName || '').toLowerCase();

  if (IMAGE_EXT.has(ext)) {
    const actual = sniffImage(buffer);
    if (!actual) throw new HttpError(415, `“${originalName}” 不是有效的图片文件`);
    const aliases = actual === 'jpg' ? ['jpg', 'jpeg'] : [actual];
    if (!aliases.includes(ext)) {
      throw new HttpError(415, `文件内容（${actual.toUpperCase()}）与扩展名 .${ext} 不一致`);
    }
    const size = imageSize(buffer, actual);
    return {
      kind: 'image',
      ext: actual === 'jpg' ? 'jpg' : actual,
      mime: MIME[actual === 'jpg' ? 'jpg' : actual],
      width: size?.width || 0,
      height: size?.height || 0,
    };
  }

  if (ext === 'pdf') {
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new HttpError(415, '不是有效的 PDF 文件');
    }
    return { kind: 'document', ext: 'pdf', mime: MIME.pdf, format: 'pdf' };
  }

  if (ext === 'docx') {
    if (buffer.length < 4 || buffer.readUInt32BE(0) !== 0x504b0304 || !buffer.includes('word/document.xml')) {
      throw new HttpError(415, '不是有效的 DOCX 文档（旧版 .doc 请先另存为 .docx）');
    }
    return { kind: 'document', ext: 'docx', mime: MIME.docx, format: 'docx' };
  }

  if (TEXT_DOC_EXT.has(ext)) {
    if (buffer.includes(0)) throw new HttpError(415, '文本文件包含二进制内容');
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new HttpError(415, '文本文件需为 UTF-8 编码');
    }
    if (text.length > 800_000) throw new HttpError(413, '文档文本过长（上限约 80 万字符）');
    return {
      kind: 'document',
      ext: ext === 'htm' ? 'html' : ext,
      mime: MIME[ext],
      format: ext === 'markdown' ? 'md' : ext,
      text,
    };
  }

  throw new HttpError(415, `不支持的文件类型 .${ext}（支持：${SUPPORTED_UPLOAD_HINT}）`, name);
}

function sniffImage(buffer) {
  if (buffer.length < 12) return '';
  if (buffer[0] === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG') return 'png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buffer.length > 12 && buffer.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('latin1');
    if (brand === 'avif' || brand === 'avis') return 'avif';
  }
  return '';
}

export function imageSize(buffer, ext) {
  try {
    if (ext === 'png') {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (ext === 'gif') {
      return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
    }
    if (ext === 'jpg' || ext === 'jpeg') {
      let i = 2;
      while (i + 9 < buffer.length) {
        if (buffer[i] !== 0xff) { i += 1; continue; }
        const marker = buffer[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        if (marker === 0xda || marker === 0xd9) break;
        const len = buffer.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
      return null;
    }
    if (ext === 'webp') {
      const chunk = buffer.subarray(12, 16).toString('latin1');
      if (chunk === 'VP8X') {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        return { width, height };
      }
      if (chunk === 'VP8 ') {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff,
        };
      }
      if (chunk === 'VP8L') {
        const bits = buffer.readUInt32LE(21);
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >> 14) & 0x3fff) + 1,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 存储
// ---------------------------------------------------------------------------

export function uploadPath(storedName) {
  const base = path.basename(String(storedName || ''));
  if (!/^[a-f0-9]{64}(\.[a-z0-9]{1,8})?$/.test(base)) throw new HttpError(400, '文件标识不合法');
  return path.join(UPLOAD_DIR, base);
}

export async function storeUpload(buffer, ext) {
  const hash = sha256(buffer);
  const suffix = ext ? `.${ext}` : '';
  const stored = `${hash}${suffix}`;
  const abs = path.join(UPLOAD_DIR, stored);
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
  try {
    await fsp.writeFile(abs, buffer, { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  return { hash, stored, size: buffer.length };
}

export function deleteStoredFile(storedName) {
  try {
    const abs = uploadPath(storedName);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch (err) {
    console.error('[upload] 删除文件失败：', err.message);
  }
}
