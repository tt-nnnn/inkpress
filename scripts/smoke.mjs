/**
 * 端到端冒烟测试：对着运行中的 Inkpress 实例跑一遍关键链路。
 * 用法：
 *   SMOKE_ADMIN=admin SMOKE_PASSWORD='你的密码' node scripts/smoke.mjs
 * 注意：脚本假设站点使用演示数据（13 件素材、1 篇成员文档、1 篇草稿）。
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787';
const ADMIN = { username: process.env.SMOKE_ADMIN || '', password: process.env.SMOKE_PASSWORD || '' };

if (!ADMIN.username || !ADMIN.password) {
  console.error('请设置 SMOKE_ADMIN 与 SMOKE_PASSWORD 环境变量后再运行。');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, label, extra = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    failures.push(label);
    console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

class Client {
  constructor(name) {
    this.name = name;
    this.cookie = '';
    this.csrf = '';
  }

  async request(path, { method = 'GET', json, body, headers = {} } = {}) {
    const finalHeaders = { ...headers };
    if (this.cookie) finalHeaders.cookie = this.cookie;
    let payload = body;
    if (json !== undefined) {
      finalHeaders['content-type'] = 'application/json';
      payload = JSON.stringify(json);
    }
    if (method !== 'GET' && this.csrf) finalHeaders['x-csrf-token'] = this.csrf;
    const res = await fetch(`${BASE}${path}`, { method, headers: finalHeaders, body: payload, redirect: 'manual' });
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (cookies.length) {
      this.cookie = cookies.map((item) => item.split(';')[0]).join('; ');
      if (cookies.some((item) => /ink_session=;/.test(item))) this.cookie = '';
    }
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, data, headers: res.headers };
  }

  async login(username, password) {
    const res = await this.request('/api/login', { method: 'POST', json: { username, password } });
    if (res.status === 200 && res.data?.csrf) this.csrf = res.data.csrf;
    return res;
  }
}

const admin = new Client('admin');

console.log('\n[1] 公开站点');
{
  const health = await admin.request('/api/health');
  check(health.status === 200 && health.data.ok === true, '健康检查');

  const home = await admin.request('/');
  check(home.status === 200, '首页 200');
  check(String(home.data).includes('hero-title'), '首页包含刊头');
  check(String(home.data).includes('mosaic-row'), '首页包含自动图集');
  check(String(home.data).includes('data-lightbox'), '图集支持灯箱');

  const library = await admin.request('/library');
  check(library.status === 200, '图文库 200');
  const changelog = await admin.request('/changelog');
  check(changelog.status === 200 && String(changelog.data).includes('版本记录'), '版本页 200');
  const loginPage = await admin.request('/login');
  check(loginPage.status === 200 && String(loginPage.data).includes('进入编辑室'), '登录页 200');
}

console.log('\n[2] 管理员登录与会话');
{
  const status = await admin.request('/api/me');
  check(status.data?.user === null, '未登录时 /api/me 返回 null');

  const login = await admin.login(ADMIN.username, ADMIN.password);
  check(login.status === 200 && login.data.user.role === 'admin', '管理员登录成功');
  check(login.data.user.permissions.length === 10, '管理员拥有 10 项权限');
  check(admin.csrf.length > 20, '拿到 CSRF 令牌');

  const me = await admin.request('/api/me');
  check(me.status === 200 && me.data.user.username === ADMIN.username, '会话有效');

  const meta = await admin.request('/api/admin/meta');
  check(meta.status === 200 && meta.data.permissions.length === 10, '后台元信息含权限表');
  check(meta.data.templates.length === 4, '后台元信息含 4 套版式');

  const again = await new Client('again').request('/api/setup', {
    method: 'POST',
    json: { username: 'hacker', password: '12345678' },
  });
  check(again.status === 409, '重复初始化被拒绝');
}

console.log('\n[3] 站点与版本（含中文写入）');
{
  const tagline = '把图片与文档，排成一册会呼吸的刊物。';
  const patch = await admin.request('/api/admin/site', {
    method: 'PATCH',
    json: { tagline, accent: '#b4472e' },
  });
  check(patch.status === 200, '修改站点文案');
  const site = await admin.request('/api/site');
  check(site.data.site.tagline === tagline, '中文文案完整落库');

  const version = await admin.request('/api/admin/releases', {
    method: 'POST',
    json: { name: 'v0.0.1-smoke', codename: '冒烟测试版', notes: '自动化测试创建的临时版本。' },
  });
  check(version.status === 200, '创建临时版本');
  const releaseId = version.data.release.id;
  check(version.data.site.releases.filter((item) => item.current).length === 1, '仅一个当前版本');

  const remove = await admin.request(`/api/admin/releases/${releaseId}`, { method: 'DELETE' });
  check(remove.status === 200, '删除临时版本');
  check(remove.data.site.releases.some((item) => item.name === 'v1.0.0' && item.current), '当前版本回落到 v1.0.0');
}

console.log('\n[4] 内容解析与自动排版');
{
  const list = await admin.request('/api/assets');
  check(list.status === 200 && list.data.assets.length === 13, '内容库共 13 件素材');
  const docx = list.data.assets.find((asset) => asset.format === 'docx');
  check(Boolean(docx), '找到 DOCX 素材');

  const detail = await admin.request(`/api/assets/${docx.id}`);
  check(detail.data.asset.doc.html.includes('账号与权限'), 'DOCX 正文解析成功');
  check(detail.data.asset.doc.headings.length >= 5, 'DOCX 标题层级解析成功');

  const csv = list.data.assets.find((asset) => asset.format === 'csv');
  const csvDetail = await admin.request(`/api/assets/${csv.id}`);
  check(csvDetail.data.asset.doc.table.headers.includes('栏目'), 'CSV 表头解析成功');
  check(csvDetail.data.asset.doc.table.totalRows === 8, 'CSV 行数解析成功');

  const md = list.data.assets.find((asset) => asset.format === 'md');
  const mdDetail = await admin.request(`/api/assets/${md.id}`);
  check(mdDetail.data.asset.doc.html.includes('<h2'), 'Markdown 渲染标题');

  const regen = await admin.request('/api/layout/regenerate', { method: 'POST' });
  check(regen.status === 200 && regen.data.blocks.length >= 5, '重新生成自动排版');
  const home = await admin.request('/');
  check(String(home.data).includes('data-lightbox'), '排版结果出现在首页');
}

console.log('\n[5] 上传、编辑与删除');
{
  const markdown = `---\ntitle: 冒烟测试文档\nsummary: 这是自动化测试上传的文档。\ntags: 测试,自动化\n---\n\n# 冒烟测试\n\n## 第一节\n\n这是第一节的内容。\n\n## 第二节\n\n- 列表一\n- 列表二\n`;
  const form = new FormData();
  form.append('files', new Blob([markdown], { type: 'text/markdown' }), 'smoke-test.md');
  form.append('tags', '测试,自动化');
  form.append('visibility', 'public');
  const upload = await admin.request('/api/assets', { method: 'POST', body: form });
  check(upload.status === 201, '上传 Markdown 成功');
  const asset = upload.data.assets?.[0];
  check(Boolean(asset) && asset.title === '冒烟测试文档', '使用 Front Matter 中的标题');
  check(asset?.doc?.headings?.length === 3, '上传后解析出三个标题');
  check(Array.isArray(asset?.tags) && asset.tags.includes('测试'), '标签写入成功');

  const update = await admin.request(`/api/assets/${asset.id}`, {
    method: 'PATCH',
    json: { title: '冒烟测试文档（改名）', summary: '改名后的摘要。', visibility: 'members' },
  });
  check(update.status === 200 && update.data.asset.title === '冒烟测试文档（改名）', '编辑素材标题');
  check(update.data.asset.visibility === 'members', '修改可见性');

  const badType = new FormData();
  badType.append('files', new Blob(['<svg onload=alert(1)></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
  const rejected = await admin.request('/api/assets', { method: 'POST', body: badType });
  check(rejected.status === 400 && String(rejected.data.message || rejected.data.error).includes('不支持'), '拒绝 SVG 上传');

  const remove = await admin.request(`/api/assets/${asset.id}`, { method: 'DELETE' });
  check(remove.status === 200, '删除测试素材');
}

console.log('\n[6] 成员权限与草稿');
{
  const list = await admin.request('/api/assets');
  const members = list.data.assets.find((asset) => asset.visibility === 'members');
  const draft = list.data.assets.find((asset) => !asset.published);
  check(Boolean(members) && Boolean(draft), '存在成员文档与草稿');

  const anon = new Client('anon');
  const gate = await anon.request(members.url);
  check(gate.status === 403 && String(gate.data).includes('登录查看'), '匿名访问成员内容被拦截');
  const hidden = await anon.request(draft.url);
  check(hidden.status === 404, '匿名访问草稿返回 404');

  const visible = await admin.request(members.url);
  check(visible.status === 200, '管理员可预览成员内容');
  const draftPage = await admin.request(draft.url);
  check(draftPage.status === 200, '管理员可预览草稿');
}

console.log('\n[7] 用户与角色权限');
{
  const existing = await admin.request('/api/admin/users');
  let editor = existing.data.users.find((user) => user.username === 'smoke_editor');
  if (!editor) {
    const created = await admin.request('/api/admin/users', {
      method: 'POST',
      json: { username: 'smoke_editor', password: 'Editor@2026', displayName: '冒烟编辑', role: 'editor' },
    });
    check(created.status === 200, '创建编辑账号');
    editor = created.data.user;
  }
  check(editor.role === 'editor' && editor.permissions.includes('asset.upload'), '编辑角色含上传权限');
  check(!editor.permissions.includes('user.manage'), '编辑角色无用户管理权限');

  const editorClient = new Client('editor');
  const login = await editorClient.login('smoke_editor', 'Editor@2026');
  check(login.status === 200, '编辑账号登录');

  const forbidden = await editorClient.request('/api/admin/site', {
    method: 'PATCH',
    json: { name: '不该成功' },
  });
  check(forbidden.status === 403, '编辑不能修改站点设置');

  const regen = await editorClient.request('/api/layout/regenerate', { method: 'POST' });
  check(regen.status === 200, '编辑可以重新排版');

  const users = await editorClient.request('/api/admin/users');
  check(users.status === 403, '编辑不能读取用户列表');

  const removed = await admin.request(`/api/admin/users/${editor.id}`, { method: 'DELETE' });
  check(removed.status === 200, '删除测试编辑账号');
}

console.log('\n[8] 退出登录');
{
  const logout = await admin.request('/api/logout', { method: 'POST' });
  check(logout.status === 200, '退出登录');
  const me = await admin.request('/api/me');
  check(me.data.user === null, '退出后会话失效');
}

console.log(`\n结果：${passed} 通过，${failed} 失败`);
if (failed) {
  console.log(`失败项：${failures.join('；')}`);
  process.exitCode = 1;
}
