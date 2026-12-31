import { extOf } from './util.js';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
const TEXT_DOC_EXT = new Set(['md', 'markdown', 'txt', 'csv', 'json', 'html', 'htm']);
const decoder = new TextDecoder('utf-8');

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  md: 'text/markdown', markdown: 'text/markdown', txt: 'text/plain', csv: 'text/csv',
  json: 'application/json', html: 'text/html', htm: 'text/html',
};

export const SUPPORTED_UPLOAD_HINT = 'PNG / JPG / WebP / GIF / AVIF、PDF、DOCX、Markdown、TXT、CSV、JSON、HTML';

export function detectUpload(buffer, originalName) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const ext = extOf(originalName);
  if (!ext) throw new Error('文件缺少扩展名');

  if (IMAGE_EXT.has(ext)) {
    const actual = sniffImage(bytes);
    if (!actual) throw new Error(`“${originalName}” 不是有效的图片文件`);
    const aliases = actual === 'jpg' ? ['jpg', 'jpeg'] : [actual];
    if (!aliases.includes(ext)) throw new Error(`文件内容（${actual.toUpperCase()}）与扩展名 .${ext} 不一致`);
    const size = imageSize(bytes, actual);
    return {
      kind: 'image',
      ext: actual === 'jpg' ? 'jpg' : actual,
      mime: MIME[actual === 'jpg' ? 'jpg' : actual],
      width: size?.width || 0,
      height: size?.height || 0,
    };
  }

  if (ext === 'pdf') {
    if (bytes.length < 5 || decoder.decode(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('不是有效的 PDF 文件');
    return { kind: 'document', ext: 'pdf', mime: MIME.pdf, format: 'pdf' };
  }

  if (ext === 'docx') {
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || !findAscii(bytes, 'word/document.xml')) {
      throw new Error('不是有效的 DOCX 文档（旧版 .doc 请先另存为 .docx）');
    }
    return { kind: 'document', ext: 'docx', mime: MIME.docx, format: 'docx' };
  }

  if (TEXT_DOC_EXT.has(ext)) {
    if (bytes.includes(0)) throw new Error('文本文件包含二进制内容');
    let text;
    try {
      text = decoder.decode(bytes);
    } catch {
      throw new Error('文本文件需为 UTF-8 编码');
    }
    if (text.length > 800_000) throw new Error('文档文本过长（上限约 80 万字符）');
    return {
      kind: 'document',
      ext: ext === 'htm' ? 'html' : ext,
      mime: MIME[ext],
      format: ext === 'markdown' ? 'md' : ext,
      text,
    };
  }

  throw new Error(`不支持的文件类型 .${ext}（支持：${SUPPORTED_UPLOAD_HINT}）`);
}

function findAscii(bytes, needle) {
  const target = [...needle].map((ch) => ch.charCodeAt(0));
  outer: for (let i = 0; i <= bytes.length - target.length; i += 1) {
    for (let j = 0; j < target.length; j += 1) {
      if (bytes[i + j] !== target[j]) continue outer;
    }
    return true;
  }
  return false;
}

function sniffImage(bytes) {
  if (bytes.length < 12) return '';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'gif';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
  if (bytes.length > 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis') return 'avif';
  }
  return '';
}

export function imageSize(buffer, ext) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (ext === 'png') return { width: view.getUint32(16), height: view.getUint32(20) };
    if (ext === 'gif') return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    if (ext === 'jpg' || ext === 'jpeg') {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) { i += 1; continue; }
        const marker = bytes[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        if (marker === 0xda || marker === 0xd9) break;
        const len = view.getUint16(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
        }
        i += 2 + len;
      }
      return null;
    }
    if (ext === 'webp') {
      const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
      if (chunk === 'VP8X') {
        return { width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)), height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) };
      }
      if (chunk === 'VP8 ') {
        return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
      }
      if (chunk === 'VP8L') {
        const bits = view.getUint32(21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
  } catch {
    return null;
  }
  return null;
}
