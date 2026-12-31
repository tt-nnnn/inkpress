/* Inkpress 后台公共库：DOM 构建、图标、API、弹层与格式化 */

export const state = {
  me: null,
  site: null,
  meta: null,
  csrf: '',
  route: 'overview',
};

const ICONS = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  content: '<path d="M4 5a2 2 0 0 1 2-2h6l6 6v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M12 3v6h6M8 13h8M8 17h5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.5a3 3 0 0 1 0 5.8M18 20a5.6 5.6 0 0 0-3-5"/>',
  versions: '<path d="M6 3v6a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v6"/><circle cx="6" cy="3" r="1.6"/><circle cx="18" cy="21" r="1.6"/><circle cx="12" cy="12" r="2"/>',
  audit: '<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  trash: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  edit: '<path d="M4 20h4l11-11a2.4 2.4 0 0 0-3.4-3.4L4 16.6Z"/><path d="m13.5 6.5 4 4"/>',
  eye: '<path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 4h4v4M13 7l2 2"/>',
  lock: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/>',
  alert: '<path d="M12 3 2.5 20h19Z"/><path d="M12 9v5M12 17.2v.1"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
};

export function icon(name, size = 18) {
  const span = document.createElement('span');
  span.className = 'ic';
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.file}</svg>`;
  return span;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') node.value = value;
    else if (key === 'checked' || key === 'disabled' || key === 'selected' || key === 'hidden') node[key] = Boolean(value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  append(node, children);
  return node;
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) parent.append(child);
    else parent.append(document.createTextNode(String(child)));
  }
  return parent;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function fmtDate(iso, withTime = false) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(date);
}

export function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - Date.parse(iso);
  if (Number.isNaN(diff)) return '—';
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < day * 7) return `${Math.floor(diff / day)} 天前`;
  return fmtDate(iso);
}

const FORMAT_LABEL = {
  md: 'Markdown', markdown: 'Markdown', txt: '纯文本', csv: 'CSV', json: 'JSON',
  docx: 'Word', pdf: 'PDF', html: 'HTML', png: 'PNG', jpg: 'JPG', webp: 'WebP', gif: 'GIF', avif: 'AVIF',
};

export function formatLabel(asset) {
  if (!asset) return '';
  return FORMAT_LABEL[asset.format || asset.ext] || String(asset.format || asset.ext || '').toUpperCase();
}

export const VISIBILITY_LABEL = { public: '公开', members: '成员可见', private: '私密' };

export function releaseOf(site = state.site) {
  if (!site?.releases?.length) return null;
  return site.releases.find((item) => item.current) || site.releases[0];
}

export function releaseText(release) {
  if (!release) return '';
  return release.codename ? `${release.name} · ${release.codename}` : release.name;
}

export function can(permission) {
  return Boolean(state.me?.permissions?.includes(permission));
}

export function canAny(list) {
  return list.some((permission) => can(permission));
}

export async function api(path, { method = 'GET', json, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (state.csrf && method !== 'GET') finalHeaders['x-csrf-token'] = state.csrf;
  let body;
  if (json !== undefined) {
    finalHeaders['content-type'] = 'application/json';
    body = JSON.stringify(json);
  }
  const res = await fetch(path, { method, headers: finalHeaders, body, credentials: 'same-origin' });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) {
    if (res.status === 401) {
      state.me = null;
      document.dispatchEvent(new CustomEvent('ink:auth-required'));
    }
    const error = new Error(data.error || `请求失败（${res.status}）`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function reloadSite() {
  const data = await api('/api/admin/site');
  state.site = data.site;
  applyAccent();
  document.dispatchEvent(new CustomEvent('ink:site-updated'));
  return state.site;
}

export function applyAccent() {
  if (state.site?.accent) document.documentElement.style.setProperty('--accent', state.site.accent);
}

export function toast(message, type = 'success') {
  let root = document.getElementById('toasts');
  if (!root) {
    root = el('div', { id: 'toasts', class: 'toasts' });
    document.body.append(root);
  }
  const item = el('div', { class: `toast toast--${type}` },
    icon(type === 'error' ? 'alert' : type === 'info' ? 'sparkles' : 'check'),
    el('span', {}, message));
  root.append(item);
  requestAnimationFrame(() => item.classList.add('is-in'));
  setTimeout(() => {
    item.classList.remove('is-in');
    setTimeout(() => item.remove(), 260);
  }, type === 'error' ? 5000 : 3200);
}

export function openDrawer({ title, description = '', content, footer = null, width = 460, onClose = null }) {
  const overlay = el('div', { class: 'overlay' });
  const body = el('div', { class: 'drawer-body' }, content);
  const panel = el('aside', { class: 'drawer', style: { '--drawer-w': `${width}px` } },
    el('header', { class: 'drawer-head' },
      el('div', {},
        el('h2', {}, title),
        description ? el('p', {}, description) : null),
      el('button', { class: 'btn-icon', type: 'button', 'aria-label': '关闭', onclick: () => close() }, icon('close'))),
    body,
    footer ? el('footer', { class: 'drawer-foot' }, footer) : null);
  overlay.append(panel);
  document.body.append(overlay);
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => overlay.classList.add('is-open'));

  function close() {
    overlay.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    setTimeout(() => {
      overlay.remove();
      onClose?.();
    }, 220);
  }
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  const onKey = (event) => {
    if (event.key === 'Escape') {
      document.removeEventListener('keydown', onKey);
      close();
    }
  };
  document.addEventListener('keydown', onKey);
  return { close, panel, body };
}

export function confirmDialog({ title = '确认操作', message = '', confirmLabel = '确认', danger = false }) {
  return new Promise((resolve) => {
    const overlay = el('div', { class: 'overlay overlay--center' });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      overlay.classList.remove('is-open');
      setTimeout(() => overlay.remove(), 200);
      resolve(value);
    };
    const card = el('div', { class: 'dialog' },
      el('div', { class: `dialog-icon${danger ? ' is-danger' : ''}` }, icon(danger ? 'alert' : 'check')),
      el('h3', {}, title),
      el('p', {}, message),
      el('div', { class: 'dialog-actions' },
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => finish(false) }, '取消'),
        el('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', onclick: () => finish(true) }, confirmLabel)));
    overlay.append(card);
    document.body.append(overlay);
    requestAnimationFrame(() => overlay.classList.add('is-open'));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(false);
    });
    card.querySelector('button:last-child').focus();
  });
}

export function uploadFiles(files, fields, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/assets');
    xhr.setRequestHeader('x-csrf-token', state.csrf);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    });
    xhr.addEventListener('load', () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || data.message || `上传失败（${xhr.status}）`));
    });
    xhr.addEventListener('error', () => reject(new Error('网络错误，上传失败')));
    const form = new FormData();
    for (const file of files) form.append('files', file);
    for (const [key, value] of Object.entries(fields || {})) {
      if (value !== undefined && value !== null && value !== '') form.append(key, value);
    }
    xhr.send(form);
  });
}

export function pageHead({ kicker = '', title, description = '', actions = [] }) {
  return el('header', { class: 'page-head' },
    el('div', { class: 'page-head-row' },
      el('div', {},
        kicker ? el('p', { class: 'kicker' }, el('span', { class: 'kicker-dot' }), kicker) : null,
        el('h1', { class: 'page-title' }, title),
        description ? el('p', { class: 'page-desc' }, description) : null),
      actions.length ? el('div', { class: 'page-actions' }, actions) : null));
}

export function card({ title = '', subtitle = '', actions = [], body, class: className = '' }) {
  return el('section', { class: `panel ${className}`.trim() },
    title || subtitle || actions.length
      ? el('header', { class: 'panel-head' },
          el('div', {},
            title ? el('h2', {}, title) : null,
            subtitle ? el('p', {}, subtitle) : null),
          actions.length ? el('div', { class: 'panel-actions' }, actions) : null)
      : null,
    el('div', { class: 'panel-body' }, body));
}

export function field(label, control, hint = '') {
  return el('label', { class: 'field' },
    el('span', { class: 'field-label' }, label),
    control,
    hint ? el('small', { class: 'field-hint' }, hint) : null);
}

export function textInput({ value = '', placeholder = '', type = 'text', name = '', maxlength = '', required = false } = {}) {
  return el('input', { class: 'input', type, name, value, placeholder, maxlength, required });
}

export function textarea({ value = '', placeholder = '', rows = 4, name = '', maxlength = '' } = {}) {
  return el('textarea', { class: 'input textarea', rows, name, placeholder, maxlength, value });
}

export function selectInput(options, value) {
  return el('select', { class: 'input select' },
    options.map((option) => el('option', { value: option.value, selected: option.value === value }, option.label)));
}

export function toggle(checked, onChange, label = '') {
  const button = el('button', {
    class: `switch${checked ? ' is-on' : ''}`,
    type: 'button',
    role: 'switch',
    'aria-checked': String(checked),
    onclick: () => {
      const next = !button.classList.contains('is-on');
      button.classList.toggle('is-on', next);
      button.setAttribute('aria-checked', String(next));
      onChange?.(next);
    },
  }, el('span', { class: 'switch-dot' }));
  if (!label) return button;
  return el('div', { class: 'switch-row' },
    el('span', {}, label),
    button);
}

export function emptyState({ iconName = 'file', title, description = '', action = null }) {
  return el('div', { class: 'empty' },
    el('div', { class: 'empty-icon' }, icon(iconName, 26)),
    el('h3', {}, title),
    description ? el('p', {}, description) : null,
    action);
}

export function statusBadge(asset) {
  if (asset.published) return el('span', { class: 'badge badge--ok' }, '已发布');
  return el('span', { class: 'badge badge--warn' }, '草稿');
}

export function visibilityBadge(visibility) {
  const tone = visibility === 'private' ? 'badge--danger' : visibility === 'members' ? 'badge--info' : 'badge--muted';
  return el('span', { class: `badge ${tone}` }, VISIBILITY_LABEL[visibility] || visibility);
}

export function copy(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return Promise.resolve();
}
