import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, parseFrontMatter, textToHtml } from '../src/markdown.js';

test('Markdown：标题生成锚点与目录', () => {
  const { html, headings } = renderMarkdown('# 标题\n\n## 第一节\n\n正文\n\n## 第一节\n');
  assert.equal(headings.length, 3);
  assert.match(html, /<h2 id="sec-第一节">/);
  assert.match(html, /id="sec-第一节-2"/);
  assert.equal(headings[0].level, 1);
});

test('Markdown：行内语法与代码', () => {
  const { html } = renderMarkdown('这是 **粗体**、*斜体*、`code` 与 ~~删除~~。\n\n```js\nconst a = 1 < 2;\n```');
  assert.match(html, /<strong>粗体<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<del>删除<\/del>/);
  assert.match(html, /const a = 1 &lt; 2;/);
});

test('Markdown：转义原始 HTML', () => {
  const { html } = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<img src=x'));
});

test('Markdown：链接协议白名单', () => {
  const { html } = renderMarkdown('[安全](https://example.com) [危险](javascript:alert(1)) [站内](/library)');
  assert.match(html, /href="https:\/\/example.com"/);
  assert.ok(!html.includes('javascript:'));
  assert.match(html, /href="\/library"/);
});

test('Markdown：链接查询参数不会被二次转义', () => {
  const { html } = renderMarkdown('[搜索](https://example.com/search?a=1&b=2)');
  assert.match(html, /href="https:\/\/example.com\/search\?a=1&amp;b=2"/);
  assert.ok(!html.includes('&amp;amp;'));
});

test('Markdown：反斜杠转义', () => {
  const { html } = renderMarkdown('\\*不是斜体\\* 与 \\`不是代码\\`');
  assert.match(html, /\*不是斜体\*/);
  assert.match(html, /`不是代码`/);
  assert.ok(!html.includes('<em>'));
});

test('Markdown：列表与嵌套', () => {
  const { html } = renderMarkdown('- 一\n- 二\n  - 二点一\n  - 二点二\n- 三\n');
  assert.match(html, /<ul><li>一<\/li><li>二<ul><li>二点一<\/li><li>二点二<\/li><\/ul><\/li><li>三<\/li><\/ul>/);
});

test('Markdown：表格与引用', () => {
  const { html } = renderMarkdown('| 名称 | 数量 |\n| --- | ---: |\n| 图 | 3 |\n\n> 引用一句\n');
  assert.match(html, /<table>/);
  assert.match(html, /text-align:right/);
  assert.match(html, /<blockquote>/);
});

test('Markdown：Front Matter 解析', () => {
  const { meta, body } = parseFrontMatter('---\ntitle: 标题\nsummary: 摘要\ntags: 一, 二\n---\n\n# 正文\n');
  assert.equal(meta.title, '标题');
  assert.equal(meta.summary, '摘要');
  assert.deepEqual(meta.tags, ['一', '二']);
  assert.match(body, /^# 正文/);
});

test('纯文本转换会转义 HTML', () => {
  const html = textToHtml('第一段\n\n第二段 <b>不是标签</b>');
  assert.match(html, /<p>第一段<\/p>/);
  assert.ok(html.includes('&lt;b&gt;'));
});
