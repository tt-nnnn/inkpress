import { unzipSync } from './vendor/fflate.js';
import { escapeHtml } from './http.js';
import { renderMarkdown, parseFrontMatter, textToHtml } from './markdown.js';

const decoder = new TextDecoder('utf-8');

function toBytes(buffer) {
  if (buffer instanceof Uint8Array) return buffer;
  return new Uint8Array(buffer);
}

function toText(buffer) {
  return decoder.decode(toBytes(buffer));
}

export function extractDocument({ ext, buffer, text }) {
  const format = ext === 'markdown' ? 'md' : ext;

  if (format === 'md') {
    const { meta, body } = parseFrontMatter(text ?? toText(buffer));
    const { html, headings } = renderMarkdown(body);
    return { format: 'md', text: body, html, headings, meta };
  }

  if (format === 'txt') {
    const source = text ?? toText(buffer);
    return { format: 'txt', text: source, html: textToHtml(source), headings: [], meta: {} };
  }

  if (format === 'csv') {
    const source = text ?? toText(buffer);
    const table = parseCsv(source);
    return {
      format: 'csv',
      text: table.searchText,
      html: renderCsvTable(table),
      headings: [],
      meta: {},
      table,
    };
  }

  if (format === 'json') {
    const source = text ?? toText(buffer);
    try {
      const value = JSON.parse(source);
      const pretty = JSON.stringify(value, null, 2);
      const keys = value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).slice(0, 12) : [];
      const outline = keys.length
        ? `<p class="doc-note">顶层字段：${keys.map((key) => `<code>${escapeHtml(key)}</code>`).join(' ')}</p>`
        : Array.isArray(value)
          ? `<p class="doc-note">数组 · 共 ${value.length} 项</p>`
          : '';
      return {
        format: 'json',
        text: pretty,
        html: `${outline}<pre class="code-block"><code>${escapeHtml(pretty.slice(0, 300000))}</code></pre>`,
        headings: [],
        meta: {},
      };
    } catch {
      return { format: 'json', text: source, html: textToHtml(source), headings: [], meta: {} };
    }
  }

  if (format === 'html') {
    const source = text ?? toText(buffer);
    const normalized = source
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { format: 'html', text: normalized, html: textToHtml(normalized), headings: [], meta: {} };
  }

  if (format === 'docx') {
    const { markdown, meta } = docxToMarkdown(buffer);
    const { html, headings } = renderMarkdown(markdown);
    return { format: 'docx', text: markdown, html, headings, meta };
  }

  if (format === 'pdf') {
    return { format: 'pdf', text: '', html: '', headings: [], meta: {} };
  }

  return { format, text: '', html: '', headings: [], meta: {} };
}

function detectDelimiter(line) {
  const counts = [
    [',', (line.match(/,/g) || []).length],
    [';', (line.match(/;/g) || []).length],
    ['\t', (line.match(/\t/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

export function parseCsv(source, { maxRows = 500, maxCols = 30 } = {}) {
  const text = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delimiter = detectDelimiter(text.split('\n')[0] || '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let truncated = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; }
        else quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= maxRows + 1) { truncated = true; break; }
    } else {
      cell += ch;
    }
  }
  if (!truncated && (cell || row.length)) {
    row.push(cell);
    rows.push(row);
  }

  const header = rows[0] || [];
  const body = rows.slice(1).map((line) => line.slice(0, maxCols));
  const columns = Math.max(header.length, ...body.map((line) => line.length), 0);
  const headers = Array.from({ length: columns }, (_, idx) => header[idx] || `第 ${idx + 1} 列`);
  const searchText = rows.slice(0, 120).map((line) => line.join(' ')).join('\n');
  return {
    headers,
    rows: body,
    columns,
    totalRows: body.length,
    truncated,
    delimiter,
    searchText,
  };
}

function renderCsvTable(table) {
  if (!table.rows.length) return '<p class="doc-note">空数据表。</p>';
  const max = 60;
  const rows = table.rows.slice(0, max);
  const head = table.headers.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('');
  const body = rows.map((line) => `<tr>${table.headers.map((_, idx) => `<td>${escapeHtml(line[idx] ?? '')}</td>`).join('')}</tr>`).join('\n');
  const note = table.rows.length > max || table.truncated
    ? `<p class="doc-note">仅预览前 ${Math.min(max, table.rows.length)} 行，完整数据请下载原文件。</p>`
    : '';
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${note}`;
}

export function readZip(buffer) {
  const files = unzipSync(toBytes(buffer));
  return {
    names: Object.keys(files),
    get(name) {
      return files[name] || null;
    },
  };
}

export function unescapeXml(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function headingLevelFromStyle(style) {
  if (!style) return 0;
  const match = /(?:heading|标题)\s*([1-6])/i.exec(style) || /^([1-6])$/.exec(style.trim());
  return match ? Number(match[1]) : 0;
}

export function escapeMarkdownLine(text) {
  let out = String(text)
    .replace(/\\/g, '\\\\')
    .replace(/([`*_[\]])/g, '\\$1')
    .replace(/\r?\n/g, ' ');
  out = out.replace(/^(\s*)([#>+-]|\d+\.)(\s)/, '$1\\$2$3');
  return out;
}

export function docxToMarkdown(buffer) {
  const files = unzipSync(toBytes(buffer));
  const xmlBytes = files['word/document.xml'];
  if (!xmlBytes) throw new Error('DOCX 缺少 document.xml');
  const xml = decoder.decode(xmlBytes);
  const paragraphs = [...xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)];
  const blocks = [];

  for (const paragraph of paragraphs) {
    const inner = paragraph[1];
    const style = /<w:pStyle[^>]*w:val="([^"]+)"/.exec(inner)?.[1] || '';
    const level = headingLevelFromStyle(style);
    const isList = /<w:numPr>/.test(inner) || /list/i.test(style);
    const pieces = [];
    for (const token of inner.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g)) {
      if (token[1] !== undefined) pieces.push(unescapeXml(token[1]));
      else if (token[0].startsWith('<w:tab')) pieces.push('  ');
      else pieces.push('\n');
    }
    const text = pieces.join('').replace(/\u0000/g, '').trim();
    if (!text) continue;
    if (level) blocks.push(`${'#'.repeat(level)} ${escapeMarkdownLine(text)}`);
    else if (isList) blocks.push(`- ${escapeMarkdownLine(text)}`);
    else blocks.push(escapeMarkdownLine(text));
  }

  let title = '';
  const core = files['docProps/core.xml'];
  if (core) {
    const titleMatch = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/.exec(decoder.decode(core));
    if (titleMatch) title = unescapeXml(titleMatch[1]).trim();
  }

  return {
    markdown: blocks.join('\n\n'),
    meta: title ? { title } : {},
  };
}
