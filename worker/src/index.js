import { APP_NAME, APP_VERSION } from './config.js';
import { HttpError, contentTypeFor, htmlResponse } from './http.js';
import * as auth from './auth.js';
import * as store from './store.js';
import { canView } from './assets.js';
import {
  renderChangelog, renderFavicon, renderHome, renderItem, renderLibrary,
  renderLogin, renderMaintenance, renderNotFound,
} from './pages.js';
import { handleApi } from './api.js';

const decoder = new TextDecoder('utf-8');

function textResponse(text, status = 200, headers = {}) {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function isAdminPath(path) {
  return path === '/admin' || path === '/admin/' || path.startsWith('/admin/');
}

function staticTarget(path) {
  if (path === '/admin' || path === '/admin/') return '/admin/index.html';
  if (path === '/styles.css' || path === '/site.js') return path;
  if (path.startsWith('/admin/')) return path;
  return null;
}

async function serveStatic(request, env, path) {
  const target = staticTarget(path);
  if (!target) return null;

  // GitHub / Wrangler 部署使用 Workers Static Assets；旧版 API 部署回退到 KV。
  if (env.ASSETS) {
    const url = new URL(request.url);
    url.pathname = target;
    const headers = new Headers(request.headers);
    headers.delete('if-none-match');
    const res = await env.ASSETS.fetch(new Request(url.toString(), { method: 'GET', headers }));
    if (res.status !== 404) {
      const response = new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
      response.headers.set('Cache-Control', 'no-cache');
      return response;
    }
  }

  const key = target === '/admin/index.html' ? 'static/admin/index.html' : `static${target}`;
  const data = await env.FILES.get(key, 'arrayBuffer');
  if (!data) return null;
  const ext = key.split('.').pop();
  if (ext === 'html') {
    return htmlResponse(decoder.decode(data), 200, { 'Cache-Control': 'no-cache' });
  }
  return new Response(data, {
    headers: {
      'Content-Type': contentTypeFor(ext),
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function decodePath(name) {
  try { return decodeURIComponent(name); } catch { return name; }
}

async function serveFile(request, env, path, user) {
  if (!path.startsWith('/files/')) return null;
  const stored = decodePath(path.slice('/files/'.length));
  if (!stored || stored.includes('/') || stored.includes('..')) {
    return textResponse('文件不存在', 404);
  }
  const asset = await store.getAssetByStorage(env, stored);
  if (!asset) return textResponse('文件不存在', 404);
  if (!canView(asset, user)) return textResponse(user ? '没有访问该文件的权限' : '请先登录', user ? 403 : 401);

  const data = await env.FILES.get(stored, 'arrayBuffer');
  if (!data) return textResponse('文件不存在', 404);
  const bytes = new Uint8Array(data);
  const url = new URL(request.url);
  const download = url.searchParams.get('download') === '1';
  const inline = url.searchParams.get('inline') === '1';
  const previewable = asset.kind === 'image' || asset.ext === 'pdf';
  const attachment = download || (!previewable && !inline);

  const headers = new Headers({
    'Content-Type': asset.mime || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': asset.visibility === 'public' ? 'public, max-age=86400' : 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (asset.sha256) headers.set('ETag', `"${asset.sha256}"`);
  if (attachment) {
    const name = encodeURIComponent(asset.originalName || stored);
    headers.set('Content-Disposition', `attachment; filename="${name}"; filename*=UTF-8''${name}`);
  } else if (previewable) {
    const name = encodeURIComponent(asset.originalName || stored);
    headers.set('Content-Disposition', `inline; filename="${name}"; filename*=UTF-8''${name}`);
  }

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : bytes.length - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= bytes.length) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.length}` } });
      }
      end = Math.min(end, bytes.length - 1);
      headers.set('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
      headers.set('Content-Length', String(end - start + 1));
      const chunk = bytes.slice(start, end + 1);
      return new Response(request.method === 'HEAD' ? null : chunk, { status: 206, headers });
    }
  }

  headers.set('Content-Length', String(bytes.length));
  return new Response(request.method === 'HEAD' ? null : bytes, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return textResponse('请求地址不正确', 400); }
    const method = request.method === 'HEAD' ? 'GET' : request.method;

    try {
      // 静态后台资源
      if ((method === 'GET' || request.method === 'HEAD') && isAdminPath(path)) {
        const asset = await serveStatic(request, env, path);
        if (asset) return asset;
        return textResponse('后台界面尚未部署，请检查静态资源。', 500);
      }
      if (method === 'GET' && (path === '/styles.css' || path === '/site.js')) {
        const asset = await serveStatic(request, env, path);
        if (asset) return asset;
      }

      if (path.startsWith('/api/')) {
        const session = await auth.resolveSession(request, env);
        const ctx = {
          request,
          env,
          url,
          path,
          query: url.searchParams,
          method,
          session: session?.session || null,
          user: session?.user || null,
          token: session?.token || '',
          ip: request.headers.get('cf-connecting-ip') || '0.0.0.0',
          status: 200,
          cookie: '',
        };
        return await handleApi(ctx);
      }

      if (method === 'GET' && path.startsWith('/files/')) {
        const session = await auth.resolveSession(request, env);
        const response = await serveFile(request, env, path, session?.user || null);
        if (response) return response;
      }

      if (method !== 'GET') return textResponse('不支持的请求方法', 405);

      const site = await store.getSite(env);

      if (path === '/favicon.svg' || path === '/favicon.ico') {
        return new Response(renderFavicon(site), {
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
        });
      }
      if (path === '/robots.txt') {
        return textResponse('User-agent: *\nDisallow: /admin\nDisallow: /api\nAllow: /\n');
      }

      if (site.settings.maintenance) {
        const session = await auth.resolveSession(request, env);
        if (session?.user?.role !== 'admin' && path !== '/login') {
          return htmlResponse(renderMaintenance({ site }), 503, { 'Cache-Control': 'no-store' });
        }
      }

      const session = await auth.resolveSession(request, env);
      const user = auth.publicUser(session?.user || null);

      if (path === '/') {
        const assets = await store.listAssets(env);
        return htmlResponse(renderHome({ site, assets, user }));
      }

      if (path === '/library') {
        const assets = (await store.listAssets(env)).filter((asset) => asset.published
          && (asset.visibility === 'public' || (asset.visibility === 'members' && session?.user)));
        return htmlResponse(renderLibrary({
          site,
          assets,
          user,
          query: {
            kind: url.searchParams.get('kind') || '',
            tag: url.searchParams.get('tag') || '',
            q: url.searchParams.get('q') || '',
            page: url.searchParams.get('page') || '1',
          },
        }));
      }

      if (path === '/changelog') {
        return htmlResponse(renderChangelog({ site, user }));
      }

      if (path === '/login') {
        if (session) {
          return new Response(null, { status: 302, headers: { Location: '/admin' } });
        }
        const nextRaw = url.searchParams.get('next') || '/admin';
        const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/admin';
        return htmlResponse(renderLogin({ site, next }));
      }

      if (path.startsWith('/i/')) {
        const slug = path.slice(3);
        const asset = await store.getAssetBySlug(env, slug);
        if (!asset) return htmlResponse(renderNotFound({ site, user }), 404);
        const staff = Boolean(user && user.permissions.includes('asset.moderate'));
        if (!asset.published && !staff) return htmlResponse(renderNotFound({ site, user }), 404);
        if (asset.visibility === 'private' && !staff) return htmlResponse(renderNotFound({ site, user }), 404);
        const canRead = canView(asset, user);
        return htmlResponse(renderItem({
          site,
          asset,
          assets: await store.listAssets(env),
          user,
          canRead,
        }), canRead ? 200 : 403);
      }

      return htmlResponse(renderNotFound({ site, user }), 404);
    } catch (err) {
      if (err instanceof HttpError) return textResponse(err.message, err.status);
      console.error('[worker]', err);
      return textResponse(`服务器内部错误：${err.message}`, 500);
    }
  },
};
