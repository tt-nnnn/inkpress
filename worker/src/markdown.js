import { escapeHtml, safeUrl } from './http.js';
import { slugify } from './util.js';

/**
 * 一个小而安全的 Markdown 渲染器（无第三方依赖）：
 * - 不支持原始 HTML（一律转义），链接只允许 http(s)/站内路径；
 * - 支持标题、段落、列表、引用、代码块、表格、分隔线与常见行内语法；
 * - 返回 html 与目录 headings（含锚点 id）。
 */
export function renderMarkdown(source) {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const headings = [];
  const usedIds = new Map();
  const html = renderBlocks(lines, headings, usedIds);
  return { html: html.join('\n'), headings };
}

export function parseFrontMatter(source) {
  const text = String(source || '').replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) return { meta: {}, body: text };
  const end = text.indexOf('\n---', 4);
  if (end < 0) return { meta: {}, body: text };
  const head = text.slice(4, end);
  const body = text.slice(end + 4).replace(/^\n+/, '');
  const meta = {};
  for (const line of head.split('\n')) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    let value = line.slice(idx + 1).trim();
    value = value.replace(/^["']|["']$/g, '');
    if (!key) continue;
    if (key === 'tags') {
      meta.tags = value.split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean);
    } else {
      meta[key] = value;
    }
  }
  return { meta, body };
}

function uniqueHeadingId(text, usedIds) {
  const base = `sec-${slugify(text, 'section')}`;
  const count = usedIds.get(base) || 0;
  usedIds.set(base, count + 1);
  return count ? `${base}-${count + 1}` : base;
}

function isBlockStart(line) {
  return /^\s*(#{1,6})\s+/.test(line)
    || /^\s*```/.test(line)
    || /^\s*>\s?/.test(line)
    || /^\s*([-*+]|\d+\.)\s+/.test(line)
    || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)
    || /^\s*\|.*\|\s*$/.test(line);
}

function renderBlocks(lines, headings, usedIds) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) { i += 1; continue; }

    // 代码块
    const fence = /^\s*(```+|~~~+)\s*([A-Za-z0-9+#._-]*)\s*$/.exec(line);
    if (fence) {
      const marker = fence[1][0];
      const lang = fence[2] || '';
      const buffer = [];
      i += 1;
      while (i < lines.length && !new RegExp(`^\\s*${marker}{3,}\\s*$`).test(lines[i])) {
        buffer.push(lines[i]);
        i += 1;
      }
      i += 1;
      out.push(`<pre class="code-block${lang ? ` language-${escapeHtml(lang)}` : ''}"><code>${escapeHtml(buffer.join('\n'))}</code></pre>`);
      continue;
    }

    // 标题
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      const id = uniqueHeadingId(text, usedIds);
      headings.push({ level, text, id });
      out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      i += 1;
      continue;
    }

    // 分隔线
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // 引用
    if (/^\s*>\s?/.test(line)) {
      const buffer = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buffer.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const inner = renderBlocks(buffer, headings, usedIds).join('\n');
      out.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // 表格
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const header = splitTableRow(line);
      const aligns = splitTableRow(lines[i + 1]).map((cell) => {
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        if (left) return 'left';
        return '';
      });
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const head = header.map((cell, idx) => `<th${aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''}>${inline(cell)}</th>`).join('');
      const body = rows.map((row) => `<tr>${header.map((_, idx) => `<td${aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''}>${inline(row[idx] || '')}</td>`).join('')}</tr>`).join('\n');
      out.push(`<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`);
      continue;
    }

    // 列表
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const { html, next } = parseList(lines, i);
      out.push(html);
      i = next;
      continue;
    }

    // 段落
    const buffer = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      buffer.push(lines[i]);
      i += 1;
    }
    out.push(`<p>${buffer.map((row) => inline(row)).join('<br />')}</p>`);
  }
  return out;
}

function splitTableRow(line) {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|')) text = text.slice(0, -1);
  return text.split('|').map((cell) => cell.trim());
}

function parseList(lines, start) {
  const first = /^(\s*)([-*+]|\d+\.)\s+/.exec(lines[start]);
  if (!first) return { html: '', next: start };
  const baseIndent = first[1].length;
  const ordered = /\d+\./.test(first[2]);
  const items = [];
  let i = start;

  while (i < lines.length) {
    const match = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[i]);
    if (!match) break;
    const indent = match[1].length;
    if (indent !== baseIndent) break;
    if (/\d+\./.test(match[2]) !== ordered) break;

    const content = match[3];
    i += 1;
    const continuation = [];
    let nested = '';

    while (i < lines.length) {
      if (!lines[i].trim()) {
        const lookahead = lines[i + 1] || '';
        if (/^\s+/.test(lookahead) || /^\s*([-*+]|\d+\.)\s+/.test(lookahead)) {
          i += 1;
          continue;
        }
        break;
      }
      const nextMatch = /^(\s*)([-*+]|\d+\.)\s+/.exec(lines[i]);
      if (nextMatch && nextMatch[1].length > baseIndent) {
        const child = parseList(lines, i);
        nested += child.html;
        i = child.next;
        continue;
      }
      if (nextMatch && nextMatch[1].length === baseIndent) break;
      if (/^\s{2,}\S/.test(lines[i])) {
        continuation.push(lines[i].trim());
        i += 1;
        continue;
      }
      break;
    }

    let contentHtml = inline(content);
    if (continuation.length) contentHtml += `<br />${continuation.map((row) => inline(row)).join('<br />')}`;
    items.push(`<li>${contentHtml}${nested}</li>`);

    while (i < lines.length && !lines[i].trim() && /^\s*([-*+]|\d+\.)\s+/.test(lines[i + 1] || '')) i += 1;
    if (i < lines.length) {
      const following = /^(\s*)([-*+]|\d+\.)\s+/.exec(lines[i]);
      if (!following || following[1].length !== baseIndent) break;
    }
  }

  const tag = ordered ? 'ol' : 'ul';
  return { html: `<${tag}>${items.join('')}</${tag}>`, next: i };
}

// ---------------------------------------------------------------------------
// 行内语法
// ---------------------------------------------------------------------------

function safeHref(href) {
  const value = String(href || '').trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^mailto:[^\s]+$/i.test(value)) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  if (value.startsWith('#')) return value;
  return '#';
}

function inline(text) {
  const source = String(text ?? '');
  const tokens = [];
  const stash = (html) => {
    tokens.push(html);
    return `\u0000${tokens.length - 1}\u0000`;
  };

  // 反斜杠转义：先换成占位符，避免被后续行内语法消费
  const escaped = source.replace(/\\([\\`*_{}[\]()#+.!|~>-])/g, (_, ch) => stash(escapeHtml(ch)));
  const parts = escaped.split(/(`[^`\n]+`)/g);
  let html = parts.map((part) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return stash(`<code>${escapeHtml(part.slice(1, -1))}</code>`);
    }
    return escapeHtml(part);
  }).join('');

  html = html.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt, src) => {
    const safe = safeHref(src);
    if (safe === '#') return alt;
    return stash(`<img src="${safe}" alt="${alt}" loading="lazy" decoding="async" />`);
  });

  html = html.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, label, href) => {
    const safe = safeHref(href);
    if (safe === '#') return label;
    const external = /^https?:\/\//i.test(safe);
    const inner = emphasis(label);
    return stash(`<a href="${safe}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`);
  });

  html = emphasis(html);
  let output = html;
  for (let pass = 0; pass < 5 && output.includes('\u0000'); pass += 1) {
    output = output.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)] ?? '');
  }
  return output;
}

function emphasis(text) {
  return String(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/(?<![\w])_([^_\n]+)_(?![\w])/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
}

/** 纯文本 → 安全的段落 HTML（用于 TXT） */
export function textToHtml(text) {
  const paragraphs = String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (!paragraphs.length) return '<p class="prose-empty">（文档没有可显示的文本内容）</p>';
  return paragraphs
    .map((block) => `<p>${block.split('\n').map((line) => escapeHtml(line)).join('<br />')}</p>`)
    .join('\n');
}
