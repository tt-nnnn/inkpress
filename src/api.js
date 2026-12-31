import {
  JSON_LIMIT, SESSION_COOKIE, UPLOAD_HARD_LIMIT, APP_NAME, APP_VERSION,
} from './config.js';
import {
  HttpError, readJson, readBody, sendJson, serializeCookie,
} from './http.js';
import {
  PERMISSIONS, PERMISSION_KEYS, ROLES, ROLE_KEYS,
  assertCsrf, assertOrigin, clearLoginFailures, createSession, destroySession,
  effectivePermissions, hashPassword, hasPermission, loginLockSeconds,
  noteLoginFailure, publicUser, requirePerm, requireUser, revokeUserSessions,
  verifyPassword,
} from './auth.js';
import { audit, listAudit } from './audit.js';
import {
  allAssets, addAsset, assetView, canView, counts, findAsset, removeAsset,
  updateAsset, findAssetBySlug, pageUrl,
} from './assets.js';
import { clamp, cleanLine, nowISO, passwordProblem, USERNAME_RE, uid } from './util.js';
import { parseMultipart, SUPPORTED_UPLOAD_HINT } from './upload.js';
import {
  BLOCK_TYPES, TEMPLATES, currentRelease, getSite, normalizeSite, publicSiteConfig,
} from './site.js';
import { regenerateLayout, maybeAutoLayout } from './layout.js';

const ROUTES = [];
function route(method, pattern, handler) {
  const keys = [];
  const regex = new RegExp(`^${pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  })}$`);
  ROUTES.push({ method, regex, keys, handler });
}

function match(method, path) {
  for (const item of ROUTES) {
    if (item.method !== method) continue;
    const found = item.regex.exec(path);
    if (!found) continue;
    const params = {};
    item.keys.forEach((key, index) => {
      params[key] = decodeURIComponent(found[index + 1]);
    });
    return { handler: item.handler, params };
  }
  return null;
}

const MUTATION = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createApi(store) {
  const siteRef = () => getSite(store);

  function log(ctx, action, target = '', detail = '') {
    audit(store, { actor: ctx.user, action, target, detail, ip: ctx.ip });
  }

  function findUser(username) {
    const db = store.load('users', () => ({ users: [] }));
    const needle = String(username || '').trim().toLowerCase();
    return db.users.find((user) => user.username.toLowerCase() === needle) || null;
  }

  function userCount() {
    return store.load('users', () => ({ users: [] })).users.length;
  }

  function staffIsModerator(user) {
    return Boolean(user && hasPermission(user, 'asset.moderate'));
  }

  // -------------------------------------------------------------------------
  // 基础
  // -------------------------------------------------------------------------

  route('GET', '/api/health', async () => ({
    ok: true,
    app: APP_NAME,
    version: APP_VERSION,
    uptime: Math.round(process.uptime()),
  }));

  route('GET', '/api/bootstrap', async (ctx) => ({
    needsSetup: userCount() === 0,
    site: publicSiteConfig(siteRef()),
    app: { name: APP_NAME, version: APP_VERSION },
    user: publicUser(ctx.user),
  }));

  route('GET', '/api/me', async (ctx) => ({
    user: publicUser(ctx.user),
    csrf: ctx.session?.csrf || '',
    needsSetup: userCount() === 0,
    site: publicSiteConfig(siteRef()),
    app: { name: APP_NAME, version: APP_VERSION },
  }));

  route('POST', '/api/setup', async (ctx) => {
    if (userCount() > 0) throw new HttpError(409, '站点已经初始化过了');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!USERNAME_RE.test(username)) throw new HttpError(400, '账号需为 2–24 位中文、字母、数字或下划线');
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(400, problem);

    const db = store.load('users', () => ({ users: [] }));
    const user = {
      id: `u_${uid()}`,
      username,
      displayName: cleanLine(body.displayName || username, 40),
      title: '站长',
      role: 'admin',
      grants: [],
      revokes: [],
      passwordHash: await hashPassword(password),
      disabled: false,
      createdAt: nowISO(),
      lastLoginAt: nowISO(),
    };
    db.users.push(user);
    store.set('users', db);

    const site = siteRef();
    if (typeof body.siteName === 'string' && body.siteName.trim()) {
      site.name = body.siteName.trim().slice(0, 60);
      site.logoText = site.name.slice(0, 1);
    }
    site.updatedAt = nowISO();
    site.updatedBy = username;
    store.set('site', site);

    const { token, session } = createSession(store, user, { ip: ctx.ip, ua: ctx.req.headers['user-agent'] });
    ctx.res.setHeader('Set-Cookie', serializeCookie(SESSION_COOKIE, token, { maxAge: 60 * 60 * 24 * 7 }));
    audit(store, { actor: user, action: '初始化站点', target: site.name, detail: '创建首个管理员账号', ip: ctx.ip });
    return {
      user: publicUser(user),
      csrf: session.csrf,
      site: publicSiteConfig(site),
    };
  });

  route('POST', '/api/login', async (ctx) => {
    const body = await readJson(ctx.req, JSON_LIMIT);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!username || !password) throw new HttpError(400, '请输入账号与密码');

    const lock = loginLockSeconds(ctx.ip, username);
    if (lock > 0) throw new HttpError(429, `尝试次数过多，请 ${lock} 秒后再试`);

    const user = findUser(username);
    if (!user) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      noteLoginFailure(ctx.ip, username);
      throw new HttpError(401, '账号或密码不正确');
    }
    if (user.disabled) {
      noteLoginFailure(ctx.ip, username);
      throw new HttpError(403, '该账号已被停用，请联系管理员');
    }
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      noteLoginFailure(ctx.ip, username);
      throw new HttpError(401, '账号或密码不正确');
    }

    clearLoginFailures(ctx.ip, username);
    const users = store.load('users', () => ({ users: [] }));
    const stored = users.users.find((item) => item.id === user.id);
    stored.lastLoginAt = nowISO();
    store.set('users', users);

    const { token, session } = createSession(store, user, { ip: ctx.ip, ua: ctx.req.headers['user-agent'] });
    ctx.res.setHeader('Set-Cookie', serializeCookie(SESSION_COOKIE, token, { maxAge: 60 * 60 * 24 * 7 }));
    audit(store, { actor: user, action: '登录', target: '', detail: '', ip: ctx.ip });
    return {
      user: publicUser(user),
      csrf: session.csrf,
      site: publicSiteConfig(siteRef()),
    };
  });

  route('POST', '/api/logout', async (ctx) => {
    if (ctx.token) destroySession(store, ctx.token);
    ctx.res.setHeader('Set-Cookie', serializeCookie(SESSION_COOKIE, '', { maxAge: 0 }));
    if (ctx.user) log(ctx, '退出登录');
    return { ok: true };
  });

  route('POST', '/api/account/password', async (ctx) => {
    const user = requireUser(ctx);
    const body = await readJson(ctx.req, JSON_LIMIT);
    const problem = passwordProblem(body.newPassword);
    if (problem) throw new HttpError(400, problem);
    if (!(await verifyPassword(String(body.currentPassword || ''), user.passwordHash))) {
      throw new HttpError(400, '当前密码不正确');
    }
    const users = store.load('users', () => ({ users: [] }));
    const stored = users.users.find((item) => item.id === user.id);
    stored.passwordHash = await hashPassword(String(body.newPassword));
    store.set('users', users);
    revokeUserSessions(store, user.id, ctx.session.id);
    log(ctx, '修改自己的密码');
    return { ok: true };
  });

  // -------------------------------------------------------------------------
  // 公开数据
  // -------------------------------------------------------------------------

  route('GET', '/api/site', async () => {
    const site = siteRef();
    const assets = allAssets(store).filter((asset) => asset.published && asset.visibility === 'public');
    return {
      site: publicSiteConfig(site),
      assets: assets.map((asset) => assetView(asset)),
      stats: countsPublic(assets),
    };
  });

  route('GET', '/api/assets', async (ctx) => {
    const moderate = staffIsModerator(ctx.user);
    const site = siteRef();
    const kind = ctx.query.get('kind') || '';
    const q = (ctx.query.get('q') || '').trim().toLowerCase();
    let assets = allAssets(store).filter((asset) => moderate
      || (Boolean(ctx.user) && asset.uploadedBy === ctx.user.id)
      || canView(asset, ctx.user));
    if (kind === 'image' || kind === 'document') assets = assets.filter((asset) => asset.kind === kind);
    if (!moderate) {
      assets = assets.filter((asset) => asset.published || (Boolean(ctx.user) && asset.uploadedBy === ctx.user.id));
    }
    if (q) {
      assets = assets.filter((asset) => `${asset.title} ${asset.summary || ''} ${(asset.tags || []).join(' ')}`.toLowerCase().includes(q));
    }
    assets.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return {
      assets: assets.map((asset) => assetView(asset)),
      total: assets.length,
      maxUploadMB: site.settings.maxUploadMB,
    };
  });

  route('GET', '/api/assets/:id', async (ctx) => {
    const asset = findAsset(store, ctx.params.id) || findAssetBySlug(store, ctx.params.id);
    if (!asset) throw new HttpError(404, '素材不存在');
    if (!canView(asset, ctx.user)) throw new HttpError(403, '没有查看该素材的权限');
    return { asset: assetView(asset, { detail: true }) };
  });

  // -------------------------------------------------------------------------
  // 素材管理
  // -------------------------------------------------------------------------

  route('POST', '/api/assets', async (ctx) => {
    const user = requirePerm(ctx, 'asset.upload');
    const site = siteRef();
    const contentType = String(ctx.req.headers['content-type'] || '');
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      throw new HttpError(415, '请使用 multipart/form-data 上传');
    }
    const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
    const boundary = boundaryMatch ? (boundaryMatch[1] || boundaryMatch[2] || '').trim() : '';
    if (!boundary) throw new HttpError(400, '缺少上传边界');

    const maxPerFile = clamp(site.settings.maxUploadMB, 1, 100) * 1024 * 1024;
    const bodyLimit = Math.min(UPLOAD_HARD_LIMIT, Math.max(maxPerFile * 10, maxPerFile + 1024 * 1024));
    const body = await readBody(ctx.req, bodyLimit);
    const { fields, files } = parseMultipart(body, boundary);
    if (!files.length) throw new HttpError(400, '没有收到文件');
    if (files.length > 10) throw new HttpError(400, '一次最多上传 10 个文件');
    for (const file of files) {
      if (file.data.length > maxPerFile) {
        throw new HttpError(413, `“${file.filename}” 超过 ${site.settings.maxUploadMB}MB 上限`);
      }
    }

    const created = [];
    const errors = [];
    for (const file of files) {
      try {
        const asset = await addAsset({
          store,
          buffer: file.data,
          filename: file.filename,
          fields: {
            ...fields,
            published: hasPermission(user, 'asset.publish') ? fields.published : 'false',
          },
          user,
        });
        created.push(asset);
      } catch (err) {
        if (err instanceof HttpError) errors.push(`${file.filename}：${err.message}`);
        else {
          console.error('[upload]', err);
          errors.push(`${file.filename}：处理失败，请检查文件是否损坏`);
        }
      }
    }

    if (created.length) {
      maybeAutoLayout(store, site);
      log(ctx, '上传素材', created.map((asset) => asset.title).join('、'), `${created.length} 个文件`);
    }
    ctx.status = created.length ? 201 : 400;
    return {
      assets: created.map((asset) => assetView(asset)),
      errors,
      message: errors.length ? errors.join('；') : '',
    };
  });

  route('PATCH', '/api/assets/:id', async (ctx) => {
    const user = requireUser(ctx);
    const asset = findAsset(store, ctx.params.id);
    if (!asset) throw new HttpError(404, '素材不存在');
    const body = await readJson(ctx.req, JSON_LIMIT);

    const canEdit = hasPermission(user, 'asset.update');
    const canPublish = hasPermission(user, 'asset.publish');
    if (!canEdit && !canPublish) throw new HttpError(403, '没有编辑素材的权限');
    if (body.published !== undefined && !canPublish) throw new HttpError(403, '没有发布/下线素材的权限');
    if (!canEdit) {
      const onlyPublish = Object.keys(body).every((key) => key === 'published');
      if (!onlyPublish) throw new HttpError(403, '没有编辑素材的权限');
    }

    const updated = updateAsset(store, asset.id, {
      title: body.title,
      summary: body.summary,
      tags: body.tags,
      visibility: body.visibility,
      published: body.published,
      featured: body.featured,
      order: body.order,
    });
    maybeAutoLayout(store, siteRef());
    log(ctx, '编辑素材', updated.title, Object.keys(body).join(','));
    return { asset: assetView(updated, { detail: true }) };
  });

  route('DELETE', '/api/assets/:id', async (ctx) => {
    requirePerm(ctx, 'asset.delete');
    const asset = findAsset(store, ctx.params.id);
    if (!asset) throw new HttpError(404, '素材不存在');
    removeAsset(store, asset.id);
    maybeAutoLayout(store, siteRef());
    log(ctx, '删除素材', asset.title, asset.originalName);
    return { ok: true };
  });

  route('POST', '/api/layout/regenerate', async (ctx) => {
    requirePerm(ctx, 'layout.manage');
    const site = siteRef();
    const blocks = regenerateLayout(site, allAssets(store));
    site.layout.mode = 'auto';
    site.updatedAt = nowISO();
    site.updatedBy = ctx.user.username;
    store.set('site', site);
    log(ctx, '重新自动排版', `${blocks.length} 个区块`);
    return { ok: true, blocks, generatedAt: site.layout.generatedAt };
  });

  // -------------------------------------------------------------------------
  // 后台：元信息 / 站点
  // -------------------------------------------------------------------------

  route('GET', '/api/admin/meta', async (ctx) => {
    requireUser(ctx);
    const site = siteRef();
    return {
      permissions: PERMISSIONS,
      roles: ROLES,
      roleKeys: ROLE_KEYS,
      templates: TEMPLATES,
      blockTypes: BLOCK_TYPES,
      maxUploadMB: site.settings.maxUploadMB,
      supportedTypes: SUPPORTED_UPLOAD_HINT,
      app: { name: APP_NAME, version: APP_VERSION },
      site: publicSiteConfig(site),
    };
  });

  route('GET', '/api/admin/site', async (ctx) => {
    requireUser(ctx);
    const site = siteRef();
    return { site, release: currentRelease(site) };
  });

  route('PATCH', '/api/admin/site', async (ctx) => {
    const user = requireUser(ctx);
    const body = await readJson(ctx.req, JSON_LIMIT);
    if (!Object.keys(body).length) throw new HttpError(400, '没有要更新的内容');
    const touchesLayout = Object.prototype.hasOwnProperty.call(body, 'layout');
    const touchesSite = Object.keys(body).some((key) => key !== 'layout');
    if (touchesSite && !hasPermission(user, 'site.manage')) {
      throw new HttpError(403, '没有修改站点设置的权限');
    }
    if (touchesLayout && !hasPermission(user, 'layout.manage')) {
      throw new HttpError(403, '没有调整排版的权限');
    }

    const site = siteRef();
    const stringFields = ['name', 'tagline', 'description', 'logoText', 'accent', 'theme', 'font', 'density', 'customCss'];
    for (const key of stringFields) {
      if (typeof body[key] === 'string') site[key] = body[key];
    }
    if (body.radius !== undefined) site.radius = Number(body.radius);
    if (Array.isArray(body.nav)) site.nav = body.nav;    if (body.footer && typeof body.footer === 'object') site.footer = body.footer;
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
    store.set('site', site);
    log(ctx, '更新站点设置', site.name, Object.keys(body).join(','));
    return { site, public: publicSiteConfig(site) };
  });

  route('POST', '/api/admin/releases', async (ctx) => {
    const user = requirePerm(ctx, 'site.manage');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const name = cleanLine(body.name, 40) || `v1.0.${(siteRef().releases || []).length}`;
    const site = siteRef();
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
    store.set('site', site);
    log(ctx, '发布新版本', name, cleanLine(body.codename, 40));
    return { site, release: currentRelease(site) };
  });

  route('PATCH', '/api/admin/releases/:id', async (ctx) => {
    requirePerm(ctx, 'site.manage');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const site = siteRef();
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
    store.set('site', site);
    log(ctx, '更新版本信息', release.name);
    return { site, release };
  });

  route('DELETE', '/api/admin/releases/:id', async (ctx) => {
    requirePerm(ctx, 'site.manage');
    const site = siteRef();
    if (site.releases.length <= 1) throw new HttpError(400, '至少保留一个版本');
    const index = site.releases.findIndex((item) => item.id === ctx.params.id);
    if (index < 0) throw new HttpError(404, '版本不存在');
    const [removed] = site.releases.splice(index, 1);
    if (removed.current && site.releases[0]) site.releases[0].current = true;
    normalizeSite(site);
    site.updatedAt = nowISO();
    store.set('site', site);
    log(ctx, '删除版本记录', removed.name);
    return { site };
  });

  // -------------------------------------------------------------------------
  // 后台：统计 / 审计
  // -------------------------------------------------------------------------

  route('GET', '/api/admin/stats', async (ctx) => {
    requireUser(ctx);
    const site = siteRef();
    const assets = allAssets(store);
    const users = store.load('users', () => ({ users: [] })).users;
    const files = new Map();
    for (const asset of assets) files.set(asset.stored, asset.size || 0);
    return {
      assets: counts(store),
      storage: {
        files: files.size,
        bytes: [...files.values()].reduce((sum, size) => sum + size, 0),
      },
      users: hasPermission(ctx.user, 'user.manage') ? { total: users.length, active: users.filter((user) => !user.disabled).length } : null,
      layout: { generatedAt: site.layout.generatedAt, blocks: site.layout.blocks.length, template: site.layout.template, mode: site.layout.mode },
      release: currentRelease(site),
      siteUpdatedAt: site.updatedAt,
      audit: hasPermission(ctx.user, 'audit.read') ? listAudit(store, { limit: 6 }) : [],
    };
  });

  route('GET', '/api/admin/audit', async (ctx) => {
    requirePerm(ctx, 'audit.read');
    return { entries: listAudit(store, { q: ctx.query.get('q') || '', limit: ctx.query.get('limit') || 120 }) };
  });

  // -------------------------------------------------------------------------
  // 后台：用户与权限
  // -------------------------------------------------------------------------

  route('GET', '/api/admin/users', async (ctx) => {
    requirePerm(ctx, 'user.manage');
    const users = store.load('users', () => ({ users: [] })).users;
    return { users: users.map((user) => publicUser(user)) };
  });

  route('POST', '/api/admin/users', async (ctx) => {
    requirePerm(ctx, 'user.manage');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const username = String(body.username || '').trim();
    if (!USERNAME_RE.test(username)) throw new HttpError(400, '账号需为 2–24 位中文、字母、数字或下划线');
    if (findUser(username)) throw new HttpError(409, '该账号已存在');
    const problem = passwordProblem(String(body.password || ''));
    if (problem) throw new HttpError(400, problem);
    const role = ROLE_KEYS.includes(body.role) ? body.role : 'viewer';

    const db = store.load('users', () => ({ users: [] }));
    const user = {
      id: `u_${uid()}`,
      username,
      displayName: cleanLine(body.displayName || username, 40),
      title: cleanLine(body.title, 40),
      role,
      grants: cleanPerms(body.grants),
      revokes: cleanPerms(body.revokes),
      passwordHash: await hashPassword(String(body.password)),
      disabled: false,
      createdAt: nowISO(),
      lastLoginAt: null,
    };
    db.users.push(user);
    store.set('users', db);
    log(ctx, '创建用户', username, ROLES[role]?.label || role);
    return { user: publicUser(user) };
  });

  route('PATCH', '/api/admin/users/:id', async (ctx) => {
    const actor = requirePerm(ctx, 'user.manage');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const db = store.load('users', () => ({ users: [] }));
    const user = db.users.find((item) => item.id === ctx.params.id);
    if (!user) throw new HttpError(404, '用户不存在');

    const admins = db.users.filter((item) => item.role === 'admin' && !item.disabled);
    const isLastAdmin = user.role === 'admin' && admins.length <= 1;

    if (body.role !== undefined) {
      if (!ROLE_KEYS.includes(body.role)) throw new HttpError(400, '角色不合法');
      if (isLastAdmin && body.role !== 'admin') throw new HttpError(400, '不能取消最后一个管理员的权限');
      user.role = body.role;
    }
    if (body.disabled !== undefined) {
      if (user.id === actor.id && body.disabled) throw new HttpError(400, '不能停用当前登录的账号');
      if (isLastAdmin && body.disabled) throw new HttpError(400, '不能停用最后一个管理员');
      user.disabled = Boolean(body.disabled);
      if (user.disabled) revokeUserSessions(store, user.id);
    }
    if (typeof body.displayName === 'string') user.displayName = cleanLine(body.displayName, 40) || user.username;
    if (typeof body.title === 'string') user.title = cleanLine(body.title, 40);
    if (body.grants !== undefined) user.grants = cleanPerms(body.grants);
    if (body.revokes !== undefined) user.revokes = cleanPerms(body.revokes);
    user.updatedAt = nowISO();
    store.set('users', db);
    log(ctx, '更新用户', user.username, Object.keys(body).join(','));
    return { user: publicUser(user) };
  });

  route('POST', '/api/admin/users/:id/password', async (ctx) => {
    requirePerm(ctx, 'user.manage');
    const body = await readJson(ctx.req, JSON_LIMIT);
    const problem = passwordProblem(String(body.password || ''));
    if (problem) throw new HttpError(400, problem);
    const db = store.load('users', () => ({ users: [] }));
    const user = db.users.find((item) => item.id === ctx.params.id);
    if (!user) throw new HttpError(404, '用户不存在');
    user.passwordHash = await hashPassword(String(body.password));
    store.set('users', db);
    revokeUserSessions(store, user.id);
    log(ctx, '重置用户密码', user.username);
    return { ok: true };
  });

  route('DELETE', '/api/admin/users/:id', async (ctx) => {
    const actor = requirePerm(ctx, 'user.manage');
    const db = store.load('users', () => ({ users: [] }));
    const index = db.users.findIndex((item) => item.id === ctx.params.id);
    if (index < 0) throw new HttpError(404, '用户不存在');
    const user = db.users[index];
    if (user.id === actor.id) throw new HttpError(400, '不能删除当前登录的账号');
    const admins = db.users.filter((item) => item.role === 'admin' && !item.disabled);
    if (user.role === 'admin' && admins.length <= 1) throw new HttpError(400, '不能删除最后一个管理员');
    db.users.splice(index, 1);
    store.set('users', db);
    revokeUserSessions(store, user.id);
    log(ctx, '删除用户', user.username);
    return { ok: true };
  });

  // -------------------------------------------------------------------------

  return async function handle(ctx) {
    const path = ctx.url.pathname;
    const method = ctx.req.method === 'HEAD' ? 'GET' : ctx.req.method;
    const matched = match(method, path);
    try {
      if (!matched) throw new HttpError(404, '接口不存在');

      if (MUTATION.has(method)) {
        assertOrigin(ctx.req);
        if (ctx.session && path !== '/api/login' && path !== '/api/setup') assertCsrf(ctx);
      }
      ctx.params = matched.params;
      const result = await matched.handler(ctx);
      if (!ctx.res.headersSent) sendJson(ctx.res, ctx.status || 200, result ?? { ok: true });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error(`[api] ${method} ${path}`, err);
      const message = err instanceof HttpError ? err.message : '服务器开小差了，请稍后再试';
      if (!ctx.res.headersSent) {
        sendJson(ctx.res, status, { error: message, code: err.code || '' });
      } else {
        ctx.res.end();
      }
    }
    return true;
  };
}

function cleanPerms(input) {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((key) => PERMISSION_KEYS.includes(String(key))))];
}

function countsPublic(assets) {
  return {
    total: assets.length,
    images: assets.filter((asset) => asset.kind === 'image').length,
    documents: assets.filter((asset) => asset.kind === 'document').length,
  };
}
