import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  APP_NAME, APP_VERSION, DATA_DIR, HOST, PORT, PUBLIC_DIR, SEED_DEMO,
  ensureDirs,
} from './config.js';
import { JsonStore } from './store.js';
import { HttpError, baseHeaders, escapeHtml, sendHtml, sendJson, sendText, serveFile, serveStatic } from './http.js';
import { publicUser, resolveSession, startSessionGC } from './auth.js';
import { allAssets, assetFilePath, canView, findAssetBySlug } from './assets.js';
import { getSite, normalizeSite, publicSiteConfig, defaultSite } from './site.js';
import { regenerateLayout } from './layout.js';
import {
  renderChangelog, renderFavicon, renderHome, renderItem, renderLibrary,
  renderLogin, renderMaintenance, renderNotFound,
} from './pages.js';
import { createApi } from './api.js';
import { seedDemo } from './seed.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_DIR = path.join(PUBLIC_DIR, 'admin');

const STORED_RE = /^[a-f0-9]{64}\.[a-z0-9]{1,8}$/;

export async function createApp() {
  ensureDirs(fs);
  const store = new JsonStore(DATA_DIR);
  const api = createApi(store);

  await bootstrap(store);
  startSessionGC(store);

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('[server]', err);
      if (!res.headersSent) {
        baseHeaders(res);
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('服务器内部错误');
      } else {
        res.end();
      }
    });
  });

  async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      sendText(res, 400, '请求地址不正确');
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, '请求地址不正确');
      return;
    }
    const found = resolveSession(req, store);
    const ctx = {
      req,
      res,
      url,
      path: pathname,
      query: url.searchParams,
      ip: clientIp(req),
      user: found?.user || null,
      viewUser: found ? publicUser(found.user) : null,
      session: found?.session || null,
      token: found?.token || '',
    };

    if (pathname.startsWith('/api/')) {
      await api(ctx);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: '不支持的请求方法' });
      return;
    }

    if (pathname === '/favicon.svg' || pathname === '/favicon.ico') {
      const site = getSite(store);
      baseHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(renderFavicon(site));
      return;
    }

    if (pathname === '/robots.txt') {
      sendText(res, 200, 'User-agent: *\nDisallow: /admin\nDisallow: /api\nAllow: /\n');
      return;
    }

    if (pathname.startsWith('/files/')) {
      await serveAsset(req, res, ctx);
      return;
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      await serveAdminIndex(res);
      return;
    }
    if (pathname.startsWith('/admin/')) {
      const handled = await serveStatic(req, res, ADMIN_DIR, pathname.slice('/admin'.length));
      if (handled) return;
      sendHtml(res, 404, renderNotFound({ site: getSite(store), user: ctx.viewUser }));
      return;
    }

    if (pathname === '/styles.css' || pathname === '/site.js' || pathname === '/admin.css') {
      const root = pathname === '/admin.css' ? ADMIN_DIR : PUBLIC_DIR;
      const handled = await serveStatic(req, res, root, pathname);
      if (handled) return;
    }

    const site = normalizeSite(getSite(store));

    if (site.settings.maintenance && pathname !== '/login' && !(ctx.viewUser && ctx.viewUser.role === 'admin')) {
      const html = renderMaintenance({ site });
      baseHeaders(res);
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    try {
      if (pathname === '/') {
        const html = renderHome({ site, assets: allAssets(store), user: ctx.viewUser });
        sendHtml(res, 200, html);
        return;
      }

      if (pathname === '/library') {
        const assets = allAssets(store).filter((asset) => asset.published
          && (asset.visibility === 'public'
            || (asset.visibility === 'members' && ctx.viewUser)));
        const html = renderLibrary({
          site,
          assets,
          user: ctx.viewUser,
          query: {
            kind: url.searchParams.get('kind') || '',
            tag: url.searchParams.get('tag') || '',
            q: url.searchParams.get('q') || '',
            page: url.searchParams.get('page') || '1',
          },
        });
        sendHtml(res, 200, html);
        return;
      }

      if (pathname === '/changelog') {
        sendHtml(res, 200, renderChangelog({ site, user: ctx.viewUser }));
        return;
      }

      if (pathname === '/login') {
        if (ctx.viewUser) {
          res.writeHead(302, { Location: '/admin' });
          res.end();
          return;
        }
        const nextRaw = url.searchParams.get('next') || '/admin';
        const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/admin';
        sendHtml(res, 200, renderLogin({ site, next }));
        return;
      }

      if (pathname.startsWith('/i/')) {
        const slug = pathname.slice(3);
        const asset = findAssetBySlug(store, slug);
        if (!asset) {
          sendHtml(res, 404, renderNotFound({ site, user: ctx.viewUser }));
          return;
        }
        const staff = Boolean(ctx.viewUser && ctx.viewUser.permissions.includes('asset.moderate'));
        if (!asset.published && !staff) {
          sendHtml(res, 404, renderNotFound({ site, user: ctx.viewUser }));
          return;
        }
        if (asset.visibility === 'private' && !staff) {
          sendHtml(res, 404, renderNotFound({ site, user: ctx.viewUser }));
          return;
        }
        const canRead = canView(asset, ctx.viewUser);
        const html = renderItem({
          site,
          asset,
          assets: allAssets(store),
          user: ctx.viewUser,
          canRead,
        });
        sendHtml(res, canRead ? 200 : 403, html);
        return;
      }

      sendHtml(res, 404, renderNotFound({ site, user: ctx.viewUser }));
    } catch (err) {
      if (err instanceof HttpError) {
        sendText(res, err.status, err.message);
        return;
      }
      console.error('[page]', err);
      sendHtml(res, 500, renderNotFound({ site, user: ctx.viewUser }));
    }
  }

  async function serveAsset(req, res, ctx) {
    const name = ctx.path.slice('/files/'.length);
    if (!STORED_RE.test(name)) {
      sendText(res, 404, '文件不存在');
      return;
    }
    const assets = allAssets(store).filter((asset) => asset.stored === name);
    if (!assets.length) {
      sendText(res, 404, '文件不存在');
      return;
    }
    const viewUser = ctx.viewUser;
    const staff = Boolean(viewUser && viewUser.permissions.includes('asset.moderate'));
    const asset = assets.find((item) => {
      if (!item.published && !staff) return false;
      if (item.visibility === 'private' && !staff) return false;
      if (item.visibility === 'members' && !viewUser) return false;
      return true;
    });
    if (!asset) {
      sendText(res, viewUser ? 403 : 401, '没有访问该文件的权限');
      return;
    }
    const download = ctx.query.get('download') === '1';
    const inline = ctx.query.get('inline') === '1';
    const ext = asset.ext;
    const type = asset.mime || 'application/octet-stream';
    const isPreviewable = asset.kind === 'image' || ext === 'pdf';
    const asAttachment = download || (!isPreviewable && !inline);
    try {
      await serveFile(req, res, assetFilePath(asset), {
        type,
        etag: asset.sha256,
        cacheControl: asset.visibility === 'public' ? 'public, max-age=86400' : 'private, no-store',
        download: asAttachment ? asset.originalName : undefined,
        inlineName: !asAttachment && isPreviewable ? asset.originalName : undefined,
      });
    } catch (err) {
      if (!res.headersSent) sendText(res, 404, '文件读取失败');
    }
  }

  async function serveAdminIndex(res) {
    const file = path.join(ADMIN_DIR, 'index.html');
    try {
      const html = await fs.promises.readFile(file, 'utf8');
      sendHtml(res, 200, html);
    } catch {
      sendText(res, 500, '后台界面尚未构建，请检查 public/admin 目录。');
    }
  }

  return { server, store };
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && process.env.INKPRESS_TRUST_PROXY === '1') {
    return String(forwarded).split(',')[0].trim();
  }
  return req.socket.remoteAddress || '';
}

async function bootstrap(store) {
  const meta = store.load('meta', () => ({ initialized: false }));
  const users = store.load('users', () => ({ users: [] })).users;
  const assets = store.load('assets', () => ({ assets: [] })).assets;
  const site = normalizeSite(store.load('site', defaultSite));

  if (!meta.initialized && SEED_DEMO && users.length === 0 && assets.length === 0) {
    try {
      await seedDemo(store);
      console.log('[bootstrap] 已写入演示图文素材');
    } catch (err) {
      console.error('[bootstrap] 演示内容写入失败：', err);
    }
  }

  const currentAssets = store.load('assets', () => ({ assets: [] })).assets;
  if (!site.layout.blocks.length) {
    regenerateLayout(site, currentAssets);
    site.updatedAt = new Date().toISOString();
    store.set('site', site);
  }
  if (!meta.initialized) {
    meta.initialized = true;
    meta.initializedAt = new Date().toISOString();
    store.set('meta', meta);
  }
  await store.flushAll();
}

export async function start() {
  const { server } = await createApp();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, resolve);
  });
  const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`\n  ${APP_NAME} v${APP_VERSION} 已启动`);
  console.log(`  站点：http://${shown}:${PORT}`);
  console.log(`  后台：http://${shown}:${PORT}/admin`);
  console.log(`  数据：${DATA_DIR}\n`);
  return server;
}
