import { APP_NAME, APP_VERSION, SESSION_COOKIE } from './config.js';
import { HttpError, jsonResponse, serializeCookie } from './http.js';
import * as auth from './auth.js';
import * as store from './store.js';
import { assetView, canView } from './assets.js';
import { detectUpload, SUPPORTED_UPLOAD_HINT } from './upload.js';
import { extractDocument } from './docparse.js';
import {
  BLOCK_TYPES, TEMPLATES, currentRelease, defaultSite, normalizeSite, publicSiteConfig,
} from './site.js';
import { regenerateLayout } from './layout.js';
import {
  clamp, cleanLine, countReading, nowISO, parseTags, passwordProblem,
  slugify, uid, USERNAME_RE,
} from './util.js';

const ROUTES = [];

function route(method, pattern, handler) {
  const keys = [];
  const regex = new RegExp(`^${pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  })}$`);
  ROUTES.push({ method, regex, keys, handler });
}

function matchRoute(method, path) {
  for (const item of ROUTES) {
    if (item.method !== method) continue;
    const found = item.regex.exec(path);
    if (!found) continue;
    const params = {};
    item.keys.forEach((key, index) => { params[key] = decodeURIComponent(found[index + 1]); });
    return { handler: item.handler, params };
  }
  return null;
}

const MUTATION = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function readJson(ctx) {
  const text = await ctx.request.text();
  if (text.length > 2 * 1024 * 1024) throw new HttpError(413, '请求体过大');
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch { /* fallthrough */ }
  throw new HttpError(400, 'JSON 格式不正确');
}

function cleanPerms(input) {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((key) => auth.PERMISSION_KEYS.includes(String(key))))];
}

function counts(assets) {
  return {
    total: assets.length,
    images: assets.filter((asset) => asset.kind === 'image').length,
    documents: assets.filter((asset) => asset.kind === 'document').length,
    published: assets.filter((asset) => asset.published).length,
    draft: assets.filter((asset) => !asset.published).length,
    members: assets.filter((asset) => asset.visibility === 'members').length,
    private: assets.filter((asset) => asset.visibility === 'private').length,
    bytes: assets.reduce((sum, asset) => sum + (asset.size || 0), 0),
  };
}

function cleanTitle(text, fallback = '未命名素材') {
  const value = String(text || '')
    .replace(/\.[a-zA-Z0-9]{1,8}$/, '')
    .replace(/^\d{4}[-_.年]?\d{1,2}[-_.月]?\d{1,2}日?[\s_-]*/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (value || fallback).slice(0, 120);
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

async function uniqueSlug(env, assets, title, excludeId = '') {
  const base = slugify(title, 'item');
  const taken = new Set(assets.filter((asset) => asset.id !== excludeId).map((asset) => asset.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 999; i += 1) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${uid()}`;
}

function auditEntry(ctx, action, target = '', detail = '') {
  return {
    actorId: ctx.user?.id || '',
    actorName: ctx.user?.displayName || ctx.user?.username || '匿名',
    action,
    target,
    detail,
    ip: ctx.ip,
  };
}

async function log(ctx, action, target = '', detail = '') {
  await store.addAudit(ctx.env, auditEntry(ctx, action, target, detail));
}

async function maybeAutoLayout(ctx, site) {
  if (!site.settings.autoLayout || site.layout.mode === 'manual') return;
  const assets = await store.listAssets(ctx.env);
  regenerateLayout(site, assets);
  site.updatedAt = nowISO();
  site.updatedBy = 'auto-layout';
  await store.saveSite(ctx.env, site);
}

route('GET', '/api/health', async () => ({ ok: true, app: APP_NAME, version: APP_VERSION }));

route('GET', '/api/bootstrap', async (ctx) => ({
  needsSetup: (await store.countUsers(ctx.env)) === 0,
  site: publicSiteConfig(await store.getSite(ctx.env)),
  app: { name: APP_NAME, version: APP_VERSION },
  user: auth.publicUser(ctx.user),
}));

route('GET', '/api/me', async (ctx) => {
  const site = await store.getSite(ctx.env);
  return {
    user: auth.publicUser(ctx.user),
    csrf: ctx.session?.csrf || '',
    needsSetup: (await store.countUsers(ctx.env)) === 0,
    site: publicSiteConfig(site),
    app: { name: APP_NAME, version: APP_VERSION },
  };
});

route('POST', '/api/setup', async (ctx) => {
  if ((await store.countUsers(ctx.env)) > 0) throw new HttpError(409, '站点已经初始化过了');
  const body = await readJson(ctx);
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!USERNAME_RE.test(username)) throw new HttpError(400, '账号需为 2–24 位中文、字母、数字或下划线');
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);

  const site = defaultSite();
  if (typeof body.siteName === 'string' && body.siteName.trim()) {
    site.name = body.siteName.trim().slice(0, 60);
    site.logoText = site.name.slice(0, 1);
  }
  site.updatedAt = nowISO();
  site.updatedBy = username;
  await store.saveSite(ctx.env, site);

  const user = {
    id: `u_${uid()}`,
    username,
    displayName: cleanLine(body.displayName || username, 40),
    title: '站长',
    role: 'admin',
    grants: [],
    revokes: [],
    passwordHash: await auth.hashPassword(password),
    disabled: false,
    createdAt: nowISO(),
    lastLoginAt: nowISO(),
  };
  await store.insertUser(ctx.env, user);

  const { token, session } = await auth.createSession(ctx.env, user, {
    ip: ctx.ip,
    ua: ctx.request.headers.get('user-agent'),
  });
  ctx.cookie = auth.sessionCookie(token);
  await store.addAudit(ctx.env, {
    actorId: user.id, actorName: user.displayName, action: '初始化站点',
    target: site.name, detail: '创建首个管理员账号', ip: ctx.ip,
  });
  return { user: auth.publicUser(user), csrf: session.csrf, site: publicSiteConfig(site) };
});

route('POST', '/api/login', async (ctx) => {
  const body = await readJson(ctx);
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) throw new HttpError(400, '请输入账号与密码');

  const lock = auth.loginLockSeconds(ctx.ip, username);
  if (lock > 0) throw new HttpError(429, `尝试次数过多，请 ${lock} 秒后再试`);

  const user = await store.getUserByName(ctx.env, username);
  if (!user) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    auth.noteLoginFailure(ctx.ip, username);
    throw new HttpError(401, '账号或密码不正确');
  }
  if (user.disabled) {
    auth.noteLoginFailure(ctx.ip, username);
    throw new HttpError(403, '该账号已被停用，请联系管理员');
  }
  if (!(await auth.verifyPassword(password, user.passwordHash))) {
    auth.noteLoginFailure(ctx.ip, username);
    throw new HttpError(401, '账号或密码不正确');
  }

  auth.clearLoginFailures(ctx.ip, username);
  user.lastLoginAt = nowISO();
  await store.updateUser(ctx.env, user);
  const { token, session } = await auth.createSession(ctx.env, user, {
    ip: ctx.ip,
    ua: ctx.request.headers.get('user-agent'),
  });
  ctx.cookie = auth.sessionCookie(token);
  await store.addAudit(ctx.env, {
    actorId: user.id, actorName: user.displayName, action: '登录', ip: ctx.ip,
  });
  return {
    user: auth.publicUser(user),
    csrf: session.csrf,
    site: publicSiteConfig(await store.getSite(ctx.env)),
  };
});

route('POST', '/api/logout', async (ctx) => {
  if (ctx.token) await auth.destroySession(ctx.env, ctx.token);
  ctx.cookie = serializeCookie(SESSION_COOKIE, '', {
    maxAge: 0, httpOnly: true, sameSite: 'Lax', secure: true,
  });
  if (ctx.user) await log(ctx, '退出登录');
  return { ok: true };
});

route('POST', '/api/account/password', async (ctx) => {
  const user = auth.requireUser(ctx);
  const body = await readJson(ctx);
  const problem = passwordProblem(body.newPassword);
  if (problem) throw new HttpError(400, problem);
  if (!(await auth.verifyPassword(String(body.currentPassword || ''), user.passwordHash))) {
    throw new HttpError(400, '当前密码不正确');
  }
  user.passwordHash = await auth.hashPassword(String(body.newPassword));
  await store.updateUser(ctx.env, user);
  await auth.revokeUserSessions(ctx.env, user.id, ctx.session.id);
  await log(ctx, '修改自己的密码');
  return { ok: true };
});

route('GET', '/api/site', async (ctx) => {
  const site = await store.getSite(ctx.env);
  const assets = (await store.listAssets(ctx.env)).filter((asset) => asset.published && asset.visibility === 'public');
  return {
    site: publicSiteConfig(site),
    assets: assets.map((asset) => assetView(asset)),
    stats: {
      total: assets.length,
      images: assets.filter((asset) => asset.kind === 'image').length,
      documents: assets.filter((asset) => asset.kind === 'document').length,
    },
  };
});

route('GET', '/api/assets', async (ctx) => {
  const site = await store.getSite(ctx.env);
  const moderate = auth.hasPermission(ctx.user, 'asset.moderate');
  const kind = ctx.query.get('kind') || '';
  const q = (ctx.query.get('q') || '').trim().toLowerCase();
  let assets = await store.listAssets(ctx.env);
  assets = assets.filter((asset) => moderate
    || (ctx.user && asset.uploadedBy === ctx.user.id)
    || canView(asset, ctx.user));
  if (kind === 'image' || kind === 'document') assets = assets.filter((asset) => asset.kind === kind);
  if (!moderate) {
    assets = assets.filter((asset) => asset.published || (ctx.user && asset.uploadedBy === ctx.user.id));
  }
  if (q) assets = assets.filter((asset) => `${asset.title} ${asset.summary || ''} ${(asset.tags || []).join(' ')}`.toLowerCase().includes(q));
  return {
    assets: assets.map((asset) => assetView(asset)),
    total: assets.length,
    maxUploadMB: site.settings.maxUploadMB,
  };
});

route('GET', '/api/assets/:id', async (ctx) => {
  const asset = (await store.getAssetById(ctx.env, ctx.params.id)) || (await store.getAssetBySlug(ctx.env, ctx.params.id));
  if (!asset) throw new HttpError(404, '素材不存在');
  if (!canView(asset, ctx.user)) throw new HttpError(403, '没有查看该素材的权限');
  return { asset: assetView(asset, { detail: true }) };
});

route('POST', '/api/assets', async (ctx) => {
  const user = auth.requirePerm(ctx, 'asset.upload');
  const site = await store.getSite(ctx.env);
  const contentType = ctx.request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    throw new HttpError(415, '请使用 multipart/form-data 上传');
  }
  const maxPerFile = Math.min(20, clamp(site.settings.maxUploadMB, 1, 100)) * 1024 * 1024;
  const declared = Number(ctx.request.headers.get('content-length') || 0);
  if (declared && declared > 120 * 1024 * 1024) throw new HttpError(413, '请求体过大');
  let form;
  try { form = await ctx.request.formData(); } catch { throw new HttpError(400, '上传数据格式不正确'); }
  const files = form.getAll('files').filter((file) => file && typeof file.arrayBuffer === 'function' && file.size > 0);
  if (!files.length) throw new HttpError(400, '没有收到文件');
  if (files.length > 10) throw new HttpError(400, '一次最多上传 10 个文件');

  const fields = {
    tags: form.get('tags') || '',
    visibility: form.get('visibility') || 'public',
    published: form.get('published'),
    summary: form.get('summary') || '',
    title: files.length === 1 ? form.get('title') : '',
  };
  const canPublish = auth.hasPermission(user, 'asset.publish');
  const assets = await store.listAssets(ctx.env);
  const created = [];
  const errors = [];

  for (const file of files) {
    try {
      if (file.size > maxPerFile) throw new HttpError(413, `“${file.name}” 超过 ${site.settings.maxUploadMB}MB 上限`);
      const buffer = new Uint8Array(await file.arrayBuffer());
      const detected = detectUpload(buffer, file.name);
      const extracted = detected.kind === 'document'
        ? extractDocument({ ext: detected.ext, buffer, text: detected.text })
        : null;
      const reading = extracted ? countReading(extracted.text || '') : { chars: 0, words: 0, minutes: 1 };
      const doc = extracted ? {
        format: extracted.format,
        html: (extracted.html || '').slice(0, 400_000),
        headings: extracted.headings || [],
        chars: reading.chars,
        words: reading.words,
        minutes: reading.minutes,
        table: extracted.table ? {
          headers: extracted.table.headers,
          rows: (extracted.table.rows || []).slice(0, 8),
          totalRows: extracted.table.totalRows,
          truncated: extracted.table.truncated,
        } : undefined,
      } : null;

      const title = cleanTitle(fields.title || extracted?.meta?.title || file.name);
      const summary = String(fields.summary || extracted?.meta?.summary || stripHtml(doc?.html || '')).slice(0, 300);
      const tags = parseTags([fields.tags, ...(extracted?.meta?.tags || [])].filter(Boolean));
      const visibility = ['public', 'members', 'private'].includes(fields.visibility) ? fields.visibility : 'public';
      const published = canPublish ? fields.published !== 'false' : false;
      const sha256 = await auth.sha256HexBytes(buffer);
      const storageKey = `${sha256}.${detected.ext}`;
      const reused = assets.some((asset) => asset.stored === storageKey);
      if (!reused) await ctx.env.FILES.put(storageKey, buffer);
      const order = assets.reduce((max, asset) => Math.max(max, asset.order || 0), 0) + 1;
      const asset = {
        id: `a_${uid()}`,
        kind: detected.kind,
        ext: detected.ext,
        mime: detected.mime,
        stored: storageKey,
        sha256,
        size: buffer.length,
        width: detected.width || 0,
        height: detected.height || 0,
        originalName: file.name,
        title,
        slug: await uniqueSlug(ctx.env, assets, title),
        summary,
        tags,
        visibility,
        published,
        featured: false,
        order,
        doc,
        searchText: doc ? stripHtml(doc.html).slice(0, 20000) : `${title} ${file.name}`.slice(0, 4000),
        createdAt: nowISO(),
        updatedAt: nowISO(),
        uploadedBy: user.id,
        uploadedByName: user.displayName || user.username,
      };
      await store.insertAsset(ctx.env, asset);
      assets.push(asset);
      created.push(asset);
    } catch (err) {
      if (err instanceof HttpError) errors.push(`${file.name}：${err.message}`);
      else {
        console.error('[upload]', err);
        errors.push(`${file.name}：${err.message || '处理失败'}`);
      }
    }
  }

  if (created.length) {
    await maybeAutoLayout(ctx, site);
    await log(ctx, '上传素材', created.map((asset) => asset.title).join('、'), `${created.length} 个文件`);
  }
  ctx.status = created.length ? 201 : 400;
  return {
    assets: created.map((asset) => assetView(asset)),
    errors,
    message: errors.join('；'),
  };
});

route('PATCH', '/api/assets/:id', async (ctx) => {
  const user = auth.requireUser(ctx);
  const asset = await store.getAssetById(ctx.env, ctx.params.id);
  if (!asset) throw new HttpError(404, '素材不存在');
  const body = await readJson(ctx);
  const canEdit = auth.hasPermission(user, 'asset.update');
  const canPublish = auth.hasPermission(user, 'asset.publish');
  if (!canEdit && !canPublish) throw new HttpError(403, '没有编辑素材的权限');
  if (body.published !== undefined && !canPublish) throw new HttpError(403, '没有发布/下线素材的权限');
  if (!canEdit && !Object.keys(body).every((key) => key === 'published')) {
    throw new HttpError(403, '没有编辑素材的权限');
  }

  const assets = await store.listAssets(ctx.env);
  if (body.title !== undefined) {
    const nextTitle = cleanTitle(body.title, asset.title);
    if (nextTitle !== asset.title) {
      asset.title = nextTitle;
      asset.slug = await uniqueSlug(ctx.env, assets, nextTitle, asset.id);
    }
  }
  if (body.summary !== undefined) asset.summary = String(body.summary || '').trim().slice(0, 300);
  if (body.tags !== undefined) asset.tags = parseTags(body.tags);
  if (body.visibility !== undefined && ['public', 'members', 'private'].includes(body.visibility)) asset.visibility = body.visibility;
  if (body.published !== undefined) asset.published = Boolean(body.published);
  if (body.featured !== undefined) asset.featured = Boolean(body.featured);
  if (body.order !== undefined && Number.isFinite(Number(body.order))) asset.order = Number(body.order);
  asset.updatedAt = nowISO();
  await store.updateAssetRow(ctx.env, asset);
  const site = await store.getSite(ctx.env);
  await maybeAutoLayout(ctx, site);
  await log(ctx, '编辑素材', asset.title, Object.keys(body).join(','));
  return { asset: assetView(asset, { detail: true }) };
});

route('DELETE', '/api/assets/:id', async (ctx) => {
  auth.requirePerm(ctx, 'asset.delete');
  const asset = await store.getAssetById(ctx.env, ctx.params.id);
  if (!asset) throw new HttpError(404, '素材不存在');
  await store.deleteAssetRow(ctx.env, asset.id);
  const rest = await store.listAssets(ctx.env);
  if (!rest.some((item) => item.stored === asset.stored)) await ctx.env.FILES.delete(asset.stored);
  await maybeAutoLayout(ctx, await store.getSite(ctx.env));
  await log(ctx, '删除素材', asset.title, asset.originalName);
  return { ok: true };
});

route('POST', '/api/layout/regenerate', async (ctx) => {
  auth.requirePerm(ctx, 'layout.manage');
  const site = await store.getSite(ctx.env);
  const assets = await store.listAssets(ctx.env);
  const blocks = regenerateLayout(site, assets);
  site.layout.mode = 'auto';
  site.updatedAt = nowISO();
  site.updatedBy = ctx.user.username;
  await store.saveSite(ctx.env, site);
  await log(ctx, '重新自动排版', `${blocks.length} 个区块`);
  return { ok: true, blocks, generatedAt: site.layout.generatedAt };
});

route('GET', '/api/admin/meta', async (ctx) => {
  auth.requireUser(ctx);
  const site = await store.getSite(ctx.env);
  return {
    permissions: auth.PERMISSIONS,
    roles: auth.ROLES,
    roleKeys: auth.ROLE_KEYS,
    templates: TEMPLATES,
    blockTypes: BLOCK_TYPES,
    maxUploadMB: site.settings.maxUploadMB,
    supportedTypes: SUPPORTED_UPLOAD_HINT,
    app: { name: APP_NAME, version: APP_VERSION },
    site: publicSiteConfig(site),
  };
});

route('GET', '/api/admin/site', async (ctx) => {
  auth.requireUser(ctx);
  const site = await store.getSite(ctx.env);
  return { site, release: currentRelease(site) };
});

route('PATCH', '/api/admin/site', async (ctx) => {
  const user = auth.requireUser(ctx);
  const body = await readJson(ctx);
  if (!Object.keys(body).length) throw new HttpError(400, '没有要更新的内容');
  const touchesLayout = Object.prototype.hasOwnProperty.call(body, 'layout');
  const touchesSite = Object.keys(body).some((key) => key !== 'layout');
  if (touchesSite && !auth.hasPermission(user, 'site.manage')) throw new HttpError(403, '没有修改站点设置的权限');
  if (touchesLayout && !auth.hasPermission(user, 'layout.manage')) throw new HttpError(403, '没有调整排版的权限');

  const site = await store.getSite(ctx.env);
  for (const key of ['name', 'tagline', 'description', 'logoText', 'accent', 'theme', 'font', 'density', 'customCss']) {
    if (typeof body[key] === 'string') site[key] = body[key];
  }
  if (body.radius !== undefined) site.radius = Number(body.radius);
  if (Array.isArray(body.nav)) site.nav = body.nav;
  if (body.footer && typeof body.footer === 'object') site.footer = body.footer;
  if (body.settings && typeof body.settings === 'object') {
    const incoming = body.settings;
    if (incoming.maxUploadMB !== undefined) site.settings.maxUploadMB = Number(incoming.maxUploadMB);
    if (incoming.autoLayout !== undefined) site.settings.autoLayout = Boolean(incoming.autoLayout);
    if (incoming.maintenance !== undefined) site.settings.maintenance = Boolean(incoming.maintenance);
    if (incoming.maintenanceNote !== undefined) site.settings.maintenanceNote = String(incoming.maintenanceNote);
    if (incoming.showVersion !== undefined) site.settings.showVersion = Boolean(incoming.showVersion);
  }
  if (body.release && typeof body.release === 'object') {
    const release = currentRelease(site);
    if (release) {
      if (typeof body.release.name === 'string') release.name = body.release.name.slice(0, 40);
      if (typeof body.release.codename === 'string') release.codename = body.release.codename.slice(0, 40);
      if (typeof body.release.notes === 'string') release.notes = body.release.notes.slice(0, 1500);
    }
  }
  if (touchesLayout && body.layout && typeof body.layout === 'object') {
    const incoming = body.layout;
    if (typeof incoming.template === 'string') site.layout.template = incoming.template;
    if (incoming.columns !== undefined) site.layout.columns = Number(incoming.columns);
    if (typeof incoming.mode === 'string') site.layout.mode = incoming.mode;
    if (Array.isArray(incoming.blocks)) {
      site.layout.blocks = incoming.blocks
        .filter((block) => block && BLOCK_TYPES.some((type) => type.type === block.type))
        .slice(0, 16)
        .map((block, index) => ({
          id: String(block.id || `blk_custom_${index}`).slice(0, 60),
          type: block.type,
          title: String(block.title || '').slice(0, 40),
          enabled: block.enabled !== false,
          props: block.props && typeof block.props === 'object' ? block.props : {},
        }));
    }
    if (incoming.mode === 'auto' || incoming.mode === 'manual') site.layout.mode = incoming.mode;
  }

  normalizeSite(site);
  site.updatedAt = nowISO();
  site.updatedBy = user.username;
  await store.saveSite(ctx.env, site);
  await log(ctx, '更新站点设置', site.name, Object.keys(body).join(','));
  return { site, public: publicSiteConfig(site) };
});

route('POST', '/api/admin/releases', async (ctx) => {
  const user = auth.requirePerm(ctx, 'site.manage');
  const body = await readJson(ctx);
  const site = await store.getSite(ctx.env);
  const name = cleanLine(body.name, 40) || `Beta1.0.${site.releases.length}`;
  for (const release of site.releases) release.current = false;
  site.releases.unshift({
    id: `rel_${uid()}`,
    name,
    codename: cleanLine(body.codename, 40),
    notes: String(body.notes || '').slice(0, 1500),
    releasedAt: nowISO(),
    createdAt: nowISO(),
    current: true,
  });
  normalizeSite(site);
  site.updatedAt = nowISO();
  site.updatedBy = user.username;
  await store.saveSite(ctx.env, site);
  await log(ctx, '发布新版本', name, cleanLine(body.codename, 40));
  return { site, release: currentRelease(site) };
});

route('PATCH', '/api/admin/releases/:id', async (ctx) => {
  auth.requirePerm(ctx, 'site.manage');
  const body = await readJson(ctx);
  const site = await store.getSite(ctx.env);
  const release = site.releases.find((item) => item.id === ctx.params.id);
  if (!release) throw new HttpError(404, '版本不存在');
  if (typeof body.name === 'string') release.name = body.name.slice(0, 40);
  if (typeof body.codename === 'string') release.codename = body.codename.slice(0, 40);
  if (typeof body.notes === 'string') release.notes = body.notes.slice(0, 1500);
  if (body.current === true) {
    for (const item of site.releases) item.current = item.id === release.id;
  }
  normalizeSite(site);
  site.updatedAt = nowISO();
  await store.saveSite(ctx.env, site);
  await log(ctx, '更新版本信息', release.name);
  return { site, release };
});

route('DELETE', '/api/admin/releases/:id', async (ctx) => {
  auth.requirePerm(ctx, 'site.manage');
  const site = await store.getSite(ctx.env);
  if (site.releases.length <= 1) throw new HttpError(400, '至少保留一个版本');
  const index = site.releases.findIndex((item) => item.id === ctx.params.id);
  if (index < 0) throw new HttpError(404, '版本不存在');
  const [removed] = site.releases.splice(index, 1);
  if (removed.current && site.releases[0]) site.releases[0].current = true;
  normalizeSite(site);
  site.updatedAt = nowISO();
  await store.saveSite(ctx.env, site);
  await log(ctx, '删除版本记录', removed.name);
  return { site };
});

route('GET', '/api/admin/stats', async (ctx) => {
  auth.requireUser(ctx);
  const site = await store.getSite(ctx.env);
  const assets = await store.listAssets(ctx.env);
  const users = await store.listUsers(ctx.env);
  const files = new Map();
  for (const asset of assets) files.set(asset.stored, asset.size || 0);
  const canUsers = auth.hasPermission(ctx.user, 'user.manage');
  const canAudit = auth.hasPermission(ctx.user, 'audit.read');
  return {
    assets: counts(assets),
    storage: { files: files.size, bytes: [...files.values()].reduce((sum, size) => sum + size, 0) },
    users: canUsers ? { total: users.length, active: users.filter((user) => !user.disabled).length } : null,
    layout: {
      generatedAt: site.layout.generatedAt,
      blocks: site.layout.blocks.length,
      template: site.layout.template,
      mode: site.layout.mode,
    },
    release: currentRelease(site),
    siteUpdatedAt: site.updatedAt,
    audit: canAudit ? (await store.listAudit(ctx.env, 6)).map((row) => ({
      id: row.id, at: row.at, actorId: row.actor_id, actorName: row.actor_name,
      action: row.action, target: row.target, detail: row.detail, ip: row.ip,
    })) : [],
  };
});

route('GET', '/api/admin/audit', async (ctx) => {
  auth.requirePerm(ctx, 'audit.read');
  const rows = await store.listAudit(ctx.env, ctx.query.get('limit') || 120);
  const q = (ctx.query.get('q') || '').trim().toLowerCase();
  const entries = rows
    .filter((row) => !q || `${row.actor_name} ${row.action} ${row.target} ${row.detail}`.toLowerCase().includes(q))
    .map((row) => ({
      id: row.id, at: row.at, actorId: row.actor_id, actorName: row.actor_name,
      action: row.action, target: row.target, detail: row.detail, ip: row.ip,
    }));
  return { entries };
});

route('GET', '/api/admin/users', async (ctx) => {
  auth.requirePerm(ctx, 'user.manage');
  const users = await store.listUsers(ctx.env);
  return { users: users.map((user) => auth.publicUser(user)) };
});

route('POST', '/api/admin/users', async (ctx) => {
  auth.requirePerm(ctx, 'user.manage');
  const body = await readJson(ctx);
  const username = String(body.username || '').trim();
  if (!USERNAME_RE.test(username)) throw new HttpError(400, '账号需为 2–24 位中文、字母、数字或下划线');
  if (await store.getUserByName(ctx.env, username)) throw new HttpError(409, '该账号已存在');
  const problem = passwordProblem(String(body.password || ''));
  if (problem) throw new HttpError(400, problem);
  const role = auth.ROLE_KEYS.includes(body.role) ? body.role : 'viewer';
  const user = {
    id: `u_${uid()}`,
    username,
    displayName: cleanLine(body.displayName || username, 40),
    title: cleanLine(body.title, 40),
    role,
    grants: cleanPerms(body.grants),
    revokes: cleanPerms(body.revokes),
    passwordHash: await auth.hashPassword(String(body.password)),
    disabled: false,
    createdAt: nowISO(),
    lastLoginAt: null,
  };
  await store.insertUser(ctx.env, user);
  await log(ctx, '创建用户', username, auth.ROLES[role]?.label || role);
  return { user: auth.publicUser(user) };
});

route('PATCH', '/api/admin/users/:id', async (ctx) => {
  const actor = auth.requirePerm(ctx, 'user.manage');
  const body = await readJson(ctx);
  const user = await store.getUserById(ctx.env, ctx.params.id);
  if (!user) throw new HttpError(404, '用户不存在');
  const users = await store.listUsers(ctx.env);
  const admins = users.filter((item) => item.role === 'admin' && !item.disabled);
  const isLastAdmin = user.role === 'admin' && admins.length <= 1;

  if (body.role !== undefined) {
    if (!auth.ROLE_KEYS.includes(body.role)) throw new HttpError(400, '角色不合法');
    if (isLastAdmin && body.role !== 'admin') throw new HttpError(400, '不能取消最后一个管理员的权限');
    user.role = body.role;
  }
  if (body.disabled !== undefined) {
    if (user.id === actor.id && body.disabled) throw new HttpError(400, '不能停用当前登录的账号');
    if (isLastAdmin && body.disabled) throw new HttpError(400, '不能停用最后一个管理员');
    user.disabled = Boolean(body.disabled);
    if (user.disabled) await auth.revokeUserSessions(ctx.env, user.id);
  }
  if (typeof body.displayName === 'string') user.displayName = cleanLine(body.displayName, 40) || user.username;
  if (typeof body.title === 'string') user.title = cleanLine(body.title, 40);
  if (body.grants !== undefined) user.grants = cleanPerms(body.grants);
  if (body.revokes !== undefined) user.revokes = cleanPerms(body.revokes);
  await store.updateUser(ctx.env, user);
  await log(ctx, '更新用户', user.username, Object.keys(body).join(','));
  return { user: auth.publicUser(user) };
});

route('POST', '/api/admin/users/:id/password', async (ctx) => {
  auth.requirePerm(ctx, 'user.manage');
  const body = await readJson(ctx);
  const problem = passwordProblem(String(body.password || ''));
  if (problem) throw new HttpError(400, problem);
  const user = await store.getUserById(ctx.env, ctx.params.id);
  if (!user) throw new HttpError(404, '用户不存在');
  user.passwordHash = await auth.hashPassword(String(body.password));
  await store.updateUser(ctx.env, user);
  await auth.revokeUserSessions(ctx.env, user.id);
  await log(ctx, '重置用户密码', user.username);
  return { ok: true };
});

route('DELETE', '/api/admin/users/:id', async (ctx) => {
  const actor = auth.requirePerm(ctx, 'user.manage');
  const user = await store.getUserById(ctx.env, ctx.params.id);
  if (!user) throw new HttpError(404, '用户不存在');
  if (user.id === actor.id) throw new HttpError(400, '不能删除当前登录的账号');
  const users = await store.listUsers(ctx.env);
  const admins = users.filter((item) => item.role === 'admin' && !item.disabled);
  if (user.role === 'admin' && admins.length <= 1) throw new HttpError(400, '不能删除最后一个管理员');
  await store.deleteUserRow(ctx.env, user.id);
  await auth.revokeUserSessions(ctx.env, user.id);
  await log(ctx, '删除用户', user.username);
  return { ok: true };
});

export async function handleApi(ctx) {
  const matched = matchRoute(ctx.method, ctx.path);
  try {
    if (!matched) throw new HttpError(404, '接口不存在');
    if (MUTATION.has(ctx.method)) {
      auth.assertOrigin(ctx.request);
      if (ctx.session && ctx.path !== '/api/login' && ctx.path !== '/api/setup') auth.assertCsrf(ctx);
    }
    ctx.params = matched.params;
    const result = await matched.handler(ctx);
    if (result instanceof Response) return result;
    return jsonResponse(ctx.status || 200, result, ctx.cookie ? { 'Set-Cookie': ctx.cookie } : {});
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(`[api] ${ctx.method} ${ctx.path}`, err);
    return jsonResponse(status, {
      error: err instanceof HttpError ? err.message : '服务器开小差了，请稍后再试',
      code: err.code || '',
    }, ctx.cookie ? { 'Set-Cookie': ctx.cookie } : {});
  }
}
