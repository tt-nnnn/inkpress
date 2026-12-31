import {
  el, icon, state, api, applyAccent, can, canAny, releaseOf, releaseText,
  toast, emptyState,
} from './lib.js';
import overview from './views/overview.js';
import siteView from './views/site.js';
import layoutView from './views/layout.js';
import contentView from './views/content.js';
import usersView from './views/users.js';
import versionsView from './views/versions.js';
import auditView from './views/audit.js';
import settingsView from './views/settings.js';

const app = document.getElementById('app');

const VIEWS = [
  { key: 'overview', label: '概览', icon: 'overview', group: '内容', render: overview },
  { key: 'content', label: '内容库', icon: 'content', group: '内容', permission: 'content', render: contentView },
  { key: 'site', label: '站点与版本', icon: 'site', group: '站点', permission: 'site.manage', render: siteView },
  { key: 'layout', label: '排版布局', icon: 'layout', group: '站点', permission: 'layout.manage', render: layoutView },
  { key: 'versions', label: '版本记录', icon: 'versions', group: '站点', permission: 'site.manage', render: versionsView },
  { key: 'users', label: '用户与权限', icon: 'users', group: '系统', permission: 'user.manage', render: usersView },
  { key: 'audit', label: '审计日志', icon: 'audit', group: '系统', permission: 'audit.read', render: auditView },
  { key: 'settings', label: '系统设置', icon: 'settings', group: '系统', permission: 'site.manage', render: settingsView },
];

const CONTENT_PERMS = ['asset.moderate', 'asset.upload', 'asset.update', 'asset.publish'];

function allowed(view) {
  if (view.permission === 'content') return canAny(CONTENT_PERMS);
  return !view.permission || can(view.permission);
}

function authArt(site) {
  const release = releaseOf(site);
  return el('section', { class: 'auth-art' },
    el('div', { class: 'auth-brand' },
      el('span', { class: 'side-mark' }, site?.logoText || '墨'),
      el('div', {},
        el('strong', {}, site?.name || '墨间 Inkpress'),
        el('small', {}, release ? releaseText(release) : 'Inkpress'))),
    el('div', { class: 'auth-copy' },
      el('p', { class: 'kicker' }, el('span', { class: 'kicker-dot' }), 'EDITORIAL DESK'),
      el('h1', {}, '把图文，安放在该在的位置。'),
      el('p', {}, site?.description || '上传图片与文档，自动排版；用账号与角色决定谁能看到什么。')),
    el('div', { class: 'auth-art-foot' },
      el('span', {}, 'INKPRESS · 开源图文刊物'),
      el('span', {}, String(new Date().getFullYear()))));
}

function authLayout({ site, mode, children }) {
  const release = releaseOf(site);
  return el('div', { class: 'auth-shell' },
    authArt(site),
    el('section', { class: 'auth-panel' },
      el('div', { class: 'auth-box' },
        el('span', { class: 'auth-mark' }, site?.logoText || '墨'),
        el('p', { class: 'kicker' }, mode === 'setup' ? 'FIRST RUN / 初始化' : 'SIGN IN / 登录'),
        el('h2', {}, mode === 'setup' ? '创建你的编辑室' : '回到编辑室'),
        el('p', { class: 'auth-lead' }, mode === 'setup'
          ? '这是第一次启动。创建一个管理员账号，然后就可以上传内容了。'
          : '使用账号密码登录，管理内容、排版、版本与权限。'),
        children,
        el('p', { class: 'auth-foot' },
          el('a', { href: '/' }, '← 返回站点'),
          el('span', { class: 'mono' }, release ? releaseText(release) : '')))));
}

function fieldRow(label, control, hint = '') {
  return el('label', { class: 'field' },
    el('span', { class: 'field-label' }, label),
    control,
    hint ? el('span', { class: 'field-hint' }, hint) : null);
}

function renderLogin(site) {
  const error = el('p', { class: 'auth-error', hidden: true });
  const form = el('form', { class: 'auth-form' },
    fieldRow('账号', el('input', { class: 'input', name: 'username', placeholder: '用户名', autocomplete: 'username', required: true, autofocus: true })),
    fieldRow('密码', el('input', { class: 'input', name: 'password', type: 'password', placeholder: '输入密码', autocomplete: 'current-password', required: true })),
    error,
    el('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, '登录 ', icon('chevronRight')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const data = await api('/api/login', {
        method: 'POST',
        json: {
          username: form.username.value.trim(),
          password: form.password.value,
        },
      });
      state.me = data.user;
      state.csrf = data.csrf;
      state.site = data.site;
      await enterAdmin();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
    }
  });
  app.replaceChildren(authLayout({ site, mode: 'login', children: form }));
  setTimeout(() => form.username?.focus(), 50);
}

function renderSetup(site) {
  const error = el('p', { class: 'auth-error', hidden: true });
  const form = el('form', { class: 'auth-form' },
    fieldRow('站点名称', el('input', { class: 'input', name: 'siteName', value: site?.name || '墨间 Inkpress', maxlength: 60, required: true })),
    fieldRow('你的名字', el('input', { class: 'input', name: 'displayName', placeholder: '例如：主编', maxlength: 40 })),
    fieldRow('管理员账号', el('input', { class: 'input', name: 'username', placeholder: '2–24 位中文、字母或数字', autocomplete: 'username', required: true })),
    fieldRow('密码', el('input', { class: 'input', name: 'password', type: 'password', placeholder: '至少 8 位', autocomplete: 'new-password', required: true })),
    fieldRow('确认密码', el('input', { class: 'input', name: 'confirm', type: 'password', placeholder: '再输入一次', autocomplete: 'new-password', required: true })),
    error,
    el('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, '创建并进入 ', icon('chevronRight')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    if (form.password.value !== form.confirm.value) {
      error.textContent = '两次输入的密码不一致';
      error.hidden = false;
      return;
    }
    if (form.password.value.length < 8) {
      error.textContent = '密码至少需要 8 个字符';
      error.hidden = false;
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const data = await api('/api/setup', {
        method: 'POST',
        json: {
          siteName: form.siteName.value.trim(),
          displayName: form.displayName.value.trim(),
          username: form.username.value.trim(),
          password: form.password.value,
        },
      });
      state.me = data.user;
      state.csrf = data.csrf;
      state.site = data.site;
      await enterAdmin();
      toast('编辑室已经准备好了');
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
    }
  });
  app.replaceChildren(authLayout({ site, mode: 'setup', children: form }));
  setTimeout(() => form.siteName?.focus(), 50);
}

async function enterAdmin() {
  const [siteRes, metaRes] = await Promise.all([
    api('/api/admin/site'),
    api('/api/admin/meta'),
  ]);
  state.site = siteRes.site;
  state.meta = metaRes;
  applyAccent();
  renderShell();
  window.addEventListener('hashchange', route);
  await route();
}

function renderShell() {
  const release = releaseOf(state.site);
  const groups = ['内容', '站点', '系统'];
  const nav = el('nav', { class: 'side-nav' },
    groups.map((group) => {
      const items = VIEWS.filter((view) => view.group === group && allowed(view));
      if (!items.length) return null;
      return el('div', {},
        el('p', { class: 'nav-label' }, group),
        items.map((view) => el('a', {
          class: 'nav-item',
          href: `#/${view.key}`,
          dataset: { route: view.key },
          onclick: () => {
            document.querySelector('.admin-shell')?.classList.remove('is-nav-open');
          },
        }, icon(view.icon), el('span', {}, view.label))));
    }));

  const sidebar = el('aside', { class: 'sidebar' },
    el('a', { class: 'side-brand', href: '/', target: '_blank', rel: 'noopener' },
      el('span', { class: 'side-mark' }, state.site.logoText || '墨'),
      el('span', { class: 'side-brand-text' },
        el('strong', { 'data-brand-name': '' }, state.site.name),
        el('small', { 'data-brand-release': '' }, release ? releaseText(release) : 'Inkpress'))),
    nav,
    el('div', { class: 'side-foot' },
      el('a', { class: 'side-link', href: '/', target: '_blank', rel: 'noopener' }, icon('external'), '查看公开站点'),
      el('button', { class: 'side-link', type: 'button', onclick: logout }, icon('logout'), '退出登录'),
      el('div', { class: 'side-user' },
        el('span', { class: `avatar avatar--${state.me.tone || 'ink'}` }, initials(state.me.displayName || state.me.username)),
        el('div', {},
          el('strong', {}, state.me.displayName || state.me.username),
          el('small', {}, state.me.roleLabel || state.me.role)))));

  const topbar = el('header', { class: 'topbar' },
    el('div', { class: 'topbar-left' },
      el('button', {
        class: 'btn-icon mobile-menu',
        type: 'button',
        'aria-label': '展开菜单',
        onclick: () => document.querySelector('.admin-shell')?.classList.toggle('is-nav-open'),
      }, icon('menu')),
      el('div', { class: 'crumb' }, '后台', el('span', {}, '/'), el('strong', { 'data-crumb': '' }, '概览'))),
    el('div', { class: 'topbar-actions' },
      el('a', { class: 'btn btn-ghost btn-sm', href: '/', target: '_blank', rel: 'noopener' }, icon('external'), el('span', { class: 'topbar-site-label' }, '站点')),
      el('div', { class: 'user-pill' },
        el('span', { class: `avatar avatar--${state.me.tone || 'ink'}` }, initials(state.me.displayName || state.me.username)),
        el('div', { class: 'user-pill-text' },
          el('strong', {}, state.me.displayName || state.me.username),
          el('small', {}, `${state.me.roleLabel} · ${state.me.permissions.length} 项权限`)))));

  const content = el('main', { class: 'content' }, el('div', { class: 'page', id: 'page' }));
  app.replaceChildren(el('div', { class: 'admin-shell' }, sidebar, el('div', { class: 'main' }, topbar, content)));
}

async function route() {
  const page = document.getElementById('page');
  if (!page) return;
  const raw = (location.hash || '').replace(/^#\/?/, '') || 'overview';
  const view = VIEWS.find((item) => item.key === raw) || VIEWS[0];
  state.route = view.key;

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.route === view.key);
  });
  const crumb = document.querySelector('[data-crumb]');
  if (crumb) crumb.textContent = view.label;
  document.title = `${view.label} · ${state.site?.name || 'Inkpress'} 后台`;
  document.querySelector('.admin-shell')?.classList.remove('is-nav-open');

  page.replaceChildren(el('div', { class: 'loading-block' },
    el('span', { class: 'spinner' }),
    el('span', {}, '加载中…')));

  if (!allowed(view)) {
    page.replaceChildren(emptyState({
      iconName: 'lock',
      title: '没有访问权限',
      description: '当前账号的角色无权进入这个页面，请联系管理员调整权限。',
    }));
    return;
  }
  try {
    const node = await view.render();
    if (state.route !== view.key) return;
    page.replaceChildren(node);
  } catch (err) {
    if (err.status === 401) return;
    console.error(err);
    page.replaceChildren(emptyState({
      iconName: 'alert',
      title: '页面加载失败',
      description: err.message,
      action: el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => route() }, '重试'),
    }));
  }
}

function initials(name) {
  return [...String(name || '?')].slice(0, 2).join('');
}

async function logout() {
  try {
    await api('/api/logout', { method: 'POST' });
  } catch { /* 忽略 */ }
  state.me = null;
  state.csrf = '';
  state.meta = null;
  window.removeEventListener('hashchange', route);
  history.replaceState(null, '', location.pathname);
  renderLogin(state.site);
}

document.addEventListener('ink:auth-required', () => {
  if (state.me) {
    state.me = null;
    renderLogin(state.site);
  }
});

document.addEventListener('ink:site-updated', () => {
  if (!state.site) return;
  applyAccent();
  const name = document.querySelector('[data-brand-name]');
  const release = releaseOf(state.site);
  if (name) name.textContent = state.site.name;
  const releaseNode = document.querySelector('[data-brand-release]');
  if (releaseNode) releaseNode.textContent = release ? releaseText(release) : 'Inkpress';
});

async function boot() {
  try {
    const data = await api('/api/me');
    state.me = data.user;
    state.csrf = data.csrf || '';
    state.site = data.site;
    applyAccent();
    if (data.needsSetup) return renderSetup(data.site);
    if (!data.user) return renderLogin(data.site);
    await enterAdmin();
  } catch (err) {
    console.error(err);
    app.replaceChildren(el('div', { class: 'boot-screen' },
      el('span', { class: 'boot-mark' }, '!'),
      el('span', { class: 'boot-text' }, `无法连接服务器：${err.message}`),
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => location.reload() }, '重新加载')));
  }
}

boot();
