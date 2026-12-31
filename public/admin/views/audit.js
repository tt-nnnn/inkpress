import {
  el, icon, state, api, pageHead, card, fmtDate, emptyState,
} from '../lib.js';

export default async function render() {
  let entries = [];
  let error = '';
  try {
    const data = await api('/api/admin/audit?limit=160');
    entries = data.entries || [];
  } catch (err) {
    if (err.status === 403) {
      return el('div', { class: 'page' },
        emptyState({
          iconName: 'lock',
          title: '没有查看审计日志的权限',
          description: '需要「查看审计日志」权限，请联系管理员。',
        }));
    }
    error = err.message;
  }

  const searchInput = el('input', { class: 'input', type: 'search', placeholder: '搜索操作者、动作、对象或详情…', value: '' });
  const tableBody = el('tbody');
  const countLabel = el('span', { class: 'mono muted' }, `${entries.length} 条记录`);

  const renderRows = (list) => {
    tableBody.replaceChildren();
    countLabel.textContent = `${list.length} 条记录`;
    if (!list.length) {
      const tr = el('tr', {}, el('td', { colspan: '6' },
        emptyState({
          iconName: 'audit',
          title: entries.length ? '没有匹配的日志' : '还没有操作记录',
          description: entries.length ? '换一个关键词再试试。' : '登录、上传、发布、改版等操作会自动记录在这里。',
        })));
      tableBody.append(tr);
      return;
    }
    for (const entry of list) {
      tableBody.append(el('tr', {},
        el('td', { class: 'num' }, fmtDate(entry.at, true)),
        el('td', {}, el('div', { class: 'user-cell' },
          el('span', { class: 'avatar avatar--ink' }, [...String(entry.actorName || '?')].slice(0, 1).join('')),
          el('div', {}, el('strong', {}, entry.actorName || '匿名')))),
        el('td', {}, el('span', { class: 'badge badge--muted' }, entry.action)),
        el('td', {}, entry.target || '—'),
        el('td', { class: 'muted small' }, entry.detail || '—'),
        el('td', { class: 'audit-ip' }, entry.ip || '—')));
    }
  };

  const filter = () => {
    const keyword = searchInput.value.trim().toLowerCase();
    const list = keyword
      ? entries.filter((entry) => `${entry.actorName} ${entry.action} ${entry.target} ${entry.detail}`.toLowerCase().includes(keyword))
      : entries;
    renderRows(list);
  };
  searchInput.addEventListener('input', filter);
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });

  renderRows(entries);

  const head = pageHead({
    kicker: 'AUDIT · 操作留痕',
    title: '审计日志',
    description: '登录、上传、发布、删除、改版等写操作都会记录在这里，最多保留最近 800 条。',
    actions: [countLabel],
  });

  const panel = card({
    title: '全部操作',
    subtitle: '按时间倒序排列',
    body: error
      ? el('p', { class: 'notice notice--danger' }, error)
      : el('div', {},
          el('div', { class: 'audit-filter' }, el('div', { class: 'search-box' }, icon('search'), searchInput)),
          el('div', { class: 'table-wrap' },
            el('table', { class: 'data-table' },
              el('thead', {}, el('tr', {},
                el('th', {}, '时间'),
                el('th', {}, '操作者'),
                el('th', {}, '动作'),
                el('th', {}, '对象'),
                el('th', {}, '详情'),
                el('th', {}, '来源'))),
              tableBody))),
  });

  return el('div', { class: 'page' }, head, panel);
}
