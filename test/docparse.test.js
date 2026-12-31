import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, docxToMarkdown, readZip, extractDocument } from '../src/docparse.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const seed = path.join(here, '..', 'seed');

test('CSV：引号、逗号与换行', () => {
  const table = parseCsv('名称,说明\n"图, 一","他说 ""你好"""\n普通,行');
  assert.deepEqual(table.headers, ['名称', '说明']);
  assert.equal(table.totalRows, 2);
  assert.equal(table.rows[0][0], '图, 一');
  assert.equal(table.rows[0][1], '他说 "你好"');
});

test('ZIP：读取 DOCX 内部条目', () => {
  const buffer = fs.readFileSync(path.join(seed, 'Inkpress 使用手册.docx'));
  const zip = readZip(buffer);
  assert.ok(zip.names.includes('word/document.xml'));
  const xml = zip.get('word/document.xml').toString('utf8');
  assert.ok(xml.includes('w:p'));
});

test('DOCX：标题样式转换为 Markdown', () => {
  const buffer = fs.readFileSync(path.join(seed, 'Inkpress 使用手册.docx'));
  const { markdown, meta } = docxToMarkdown(buffer);
  assert.match(markdown, /# 一份刊物是怎样长出来的/);
  assert.match(markdown, /## 账号与权限/);
  assert.match(markdown, /- 管理员/);
  assert.equal(meta.title, 'Inkpress 使用手册');
});

test('DOCX：提取出 HTML 与目录', () => {
  const buffer = fs.readFileSync(path.join(seed, 'Inkpress 使用手册.docx'));
  const doc = extractDocument({ ext: 'docx', buffer });
  assert.equal(doc.format, 'docx');
  assert.match(doc.html, /<h2 id="sec-账号与权限">/);
  assert.ok(doc.headings.length >= 6);
  assert.ok(doc.text.includes('自动排版'));
});

test('CSV：提取结果包含表格 HTML', () => {
  const buffer = fs.readFileSync(path.join(seed, '秋季图文统计.csv'));
  const doc = extractDocument({ ext: 'csv', buffer });
  assert.equal(doc.format, 'csv');
  assert.deepEqual(doc.table.headers, ['栏目', '图片', '文档', '字数', '占比', '更新日期']);
  assert.match(doc.html, /<table>/);
  assert.match(doc.html, /图像札记/);
});

test('Markdown：Front Matter 标题进入 meta', () => {
  const buffer = fs.readFileSync(path.join(seed, '发刊词：让图文重新有版式.md'));
  const doc = extractDocument({ ext: 'md', buffer });
  assert.equal(doc.meta.title, '发刊词：让图文重新有版式');
  assert.match(doc.html, /<h2 id="sec-为什么是册">/);
});

test('PDF：不做文本解析但保留格式', () => {
  const doc = extractDocument({ ext: 'pdf', buffer: Buffer.from('%PDF-1.7') });
  assert.equal(doc.format, 'pdf');
  assert.equal(doc.html, '');
});
