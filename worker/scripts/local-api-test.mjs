/** 在 Node 里用内存 SQLite + KV 模拟 Worker 运行时，跑一遍真实 API 流程。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const db = new DatabaseSync(':memory:');
const schema = await fs.readFile(path.join(root, 'worker', 'schema.sql'), 'utf8');
for (const sql of schema.split(';').map((item) => item.trim()).filter(Boolean)) db.exec(sql);

const kv = new Map();
const assets = new Map();

async function loadStatic(dir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await loadStatic(path.join(dir, entry.name), rel);
    else {
      const bytes = new Uint8Array(await fs.readFile(path.join(dir, entry.name)));
      kv.set(`static/${rel}`, bytes);
      assets.set(rel, bytes);
    }
  }
}
await loadStatic(path.join(root, 'public'));

const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8' };

const env = {
  DB: {
    prepare(sql) {
      const stmt = db.prepare(sql);
      const wrap = (params) => ({
        first: async () => stmt.get(...params),
        all: async () => ({ results: stmt.all(...params) }),
        run: async () => ({ success: true, meta: stmt.run(...params) }),
      });
      return { bind: (...params) => wrap(params), ...wrap([]) };
    },
  },
  ASSETS: {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      const key = pathname === '/admin' || pathname === '/admin/' ? '/admin/index.html' : pathname;
      const value = assets.get(key.replace(/^\//, ''));
      if (!value) return new Response('not found', { status: 404 });
      const ext = key.split('.').pop();
      return new Response(value, { headers: { 'content-type': MIME[ext] || 'application/octet-stream' } });
    },
  },
  FILES: {
    async get(key, type) {
      const value = kv.get(key);
      if (!value) return null;
      if (type === 'arrayBuffer') return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      return new TextDecoder().decode(value);
    },
    async put(key, value) { kv.set(key, value instanceof Uint8Array ? value : new Uint8Array(value)); },
    async delete(key) { kv.delete(key); },
  },
};

let passed = 0;
const failed = [];
function check(ok, label, extra = '') {
  if (ok) { passed += 1; console.log(`  ✓ ${label}`); }
  else { failed.push(label); console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`); }
}

class Client {
  constructor() { this.cookie = ''; this.csrf = ''; }
  async call(pathname, { method = 'GET', json, form, headers = {} } = {}) {
    const h = new Headers(headers);
    if (this.cookie) h.set('cookie', this.cookie);
    let body;
    if (json !== undefined) { h.set('content-type', 'application/json'); body = JSON.stringify(json); }
    else if (form) body = form;
    if (method !== 'GET' && this.csrf) h.set('x-csrf-token', this.csrf);
    const res = await worker.fetch(new Request(`https://inkpress.test${pathname}`, { method, headers: h, body }), env);
    const cookies = res.headers.getSetCookie?.() || [];
    if (cookies.length) {
      this.cookie = cookies.map((item) => item.split(';')[0]).join('; ');
      if (cookies.some((item) => /ink_session=;/.test(item))) this.cookie = '';
    }
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, data, text, headers: res.headers };
  }
}

const admin = new Client();
console.log('\n[Worker 本地模拟]');

let res = await admin.call('/api/health');
check(res.status === 200 && res.data.ok, '健康检查');
res = await admin.call('/api/me');
check(res.data.needsSetup === true, '首次启动需要初始化');
res = await admin.call('/');
check(res.status === 200 && res.text.includes('星河班编辑部'), '空站点首页');

res = await admin.call('/api/setup', { method: 'POST', json: { username: 'admin', password: 'Inkpress@2026', displayName: '主编' } });
check(res.status === 200 && res.data.user.role === 'admin', '初始化管理员');
admin.csrf = res.data.csrf;
res = await admin.call('/api/me');
check(res.status === 200 && res.data.user.username === 'admin', '会话有效');
res = await admin.call('/api/setup', { method: 'POST', json: { username: 'x', password: '12345678' } });
check(res.status === 409, '重复初始化被拒绝');

res = await admin.call('/admin');
check(res.status === 200 && res.text.includes('Inkpress · 编辑室'), '后台静态页面');
res = await admin.call('/styles.css');
check(res.status === 200 && String(res.headers.get('content-type')).includes('text/css'), '样式静态资源');

res = await admin.call('/api/admin/site', { method: 'PATCH', json: { release: { name: 'Beta1.0.0', codename: '创刊号' } } });
check(res.status === 200 && res.data.site.releases.find((item) => item.current).name === 'Beta1.0.0', '修改版本名称');

const imageBytes = new Uint8Array(await fs.readFile(path.join(root, 'seed', 'sunset-terrace.jpg')));
let form = new FormData();
form.append('files', new Blob([imageBytes], { type: 'image/jpeg' }), 'sunset-terrace.jpg');
form.append('visibility', 'public');
res = await admin.call('/api/assets', { method: 'POST', form });
check(res.status === 201 && res.data.assets?.[0]?.kind === 'image', '上传图片', res.text.slice(0, 200));
const image = res.data.assets?.[0];
check(image?.width === 1600 && image?.height === 1100, '读取图片尺寸');

res = await admin.call(`/api/assets/${image.id}`, { method: 'PATCH', json: { title: '日落台地', tags: '风景,暮色', featured: true } });
check(res.status === 200 && res.data.asset.title === '日落台地', '编辑素材标题');

res = await admin.call(image.fileUrl);
check(res.status === 200 && String(res.headers.get('content-type')).includes('image/jpeg'), '图片文件可访问');
check(res.headers.get('content-length') === String(image.size), '图片字节完整');

const secondBytes = new Uint8Array(await fs.readFile(path.join(root, 'seed', 'grid-study.jpg')));
form = new FormData();
form.append('files', new Blob([secondBytes], { type: 'image/jpeg' }), 'grid-study.jpg');
form.append('visibility', 'public');
res = await admin.call('/api/assets', { method: 'POST', form });
check(res.status === 201, '上传第二张图片');

const mdBytes = new Uint8Array(await fs.readFile(path.join(root, 'seed', '发刊词：让图文重新有版式.md')));
form = new FormData();
form.append('files', new Blob([mdBytes], { type: 'text/markdown' }), '发刊词.md');
form.append('visibility', 'public');
res = await admin.call('/api/assets', { method: 'POST', form });
check(res.status === 201 && res.data.assets?.[0]?.doc?.headings?.length >= 3, '上传 Markdown 并解析标题', res.text.slice(0, 300));
const markdown = res.data.assets?.[0];

const csvBytes = new Uint8Array(await fs.readFile(path.join(root, 'seed', '秋季图文统计.csv')));
form = new FormData();
form.append('files', new Blob([csvBytes], { type: 'text/csv' }), '统计.csv');
form.append('visibility', 'public');
res = await admin.call('/api/assets', { method: 'POST', form });
check(res.status === 201 && res.data.assets?.[0]?.doc?.table?.headers?.includes('栏目'), '上传 CSV 并解析表头');

const docxBytes = new Uint8Array(await fs.readFile(path.join(root, 'seed', 'Inkpress 使用手册.docx')));
form = new FormData();
form.append('files', new Blob([docxBytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'Inkpress 使用手册.docx');
form.append('visibility', 'members');
form.append('published', 'true');
res = await admin.call('/api/assets', { method: 'POST', form });
check(res.status === 201 && res.data.assets?.[0]?.doc?.headings?.length >= 5, '上传 DOCX 并解析标题', res.text.slice(0, 300));
const docx = res.data.assets?.[0];

res = await admin.call('/');
check(res.status === 200 && res.text.includes('日落台地'), '首页出现新素材');
check(res.text.includes('mosaic'), '自动生成图集');
res = await admin.call(`/i/${encodeURIComponent(markdown.slug)}`);
check(res.status === 200 && res.text.includes('发刊词'), '文章详情页');
res = await admin.call(`/i/${encodeURIComponent(docx.slug)}`);
check(res.status === 200, '管理员可预览成员文档');

const anon = new Client();
res = await anon.call(`/i/${encodeURIComponent(docx.slug)}`);
check(res.status === 403 && res.text.includes('登录'), '匿名访问成员文档被拦截');
res = await anon.call(docx.fileUrl);
check(res.status === 401, '匿名访问成员文件被拒绝');
res = await anon.call(image.fileUrl);
check(res.status === 200, '匿名访问公开图片');

const editor = new Client();
res = await admin.call('/api/admin/users', { method: 'POST', json: { username: 'editor', password: 'Editor@2026', displayName: '编辑', role: 'editor' } });
check(res.status === 200, '创建编辑账号');
res = await editor.call('/api/login', { method: 'POST', json: { username: 'editor', password: 'Editor@2026' } });
check(res.status === 200, '编辑登录');
editor.csrf = res.data.csrf;
res = await editor.call('/api/admin/site', { method: 'PATCH', json: { name: '不该成功' } });
check(res.status === 403, '编辑不能改站点');
res = await editor.call('/api/layout/regenerate', { method: 'POST' });
check(res.status === 200, '编辑可以重排版');
res = await editor.call('/api/admin/users');
check(res.status === 403, '编辑不能读用户列表');

const noCsrf = new Client();
const savedCsrf = admin.csrf;
admin.csrf = '';
res = await admin.call('/api/admin/site', { method: 'PATCH', json: { tagline: 'x' } });
check(res.status === 403, '缺少 CSRF 被拒绝');
admin.csrf = savedCsrf;

res = await admin.call('/api/logout', { method: 'POST' });
check(res.status === 200, '退出登录');
res = await admin.call('/api/me');
check(res.data.user === null, '退出后会话失效');

console.log(`\n结果：${passed} 通过，${failed.length} 失败`);
if (failed.length) {
  console.log(`失败项：${failed.join('；')}`);
  process.exitCode = 1;
}
