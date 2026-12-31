import {
  el, icon, state, api, card, pageHead, fmtBytes, fmtDate, timeAgo,
  releaseOf, releaseText, toast, statusBadge, visibilityBadge, formatLabel,
  can, canAny, reloadSite, emptyState,
} from '../lib.js';

function statCard({ iconName, label, value, sub }) {
  return el('div', { class: 'stat-card' },
    el('div', { class: 'stat-top' },
      el('span', { class: 'stat-ico' }, icon(iconName, 17)),
      el('span', { class: 'stat-label' }, label)),
    el('div', { class: 'stat-value' }, value),
    el('div', { class: 'stat-sub' }, sub));
}

export default async function render() {
  const [stats, assetData] = await Promise.all([
    api('/api/admin/stats'),
    api('/api/assets'),
  ]);
  const site = state.site;
  const release = releaseOf(site);
  const assets = [...assetData.assets].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const recent = assets.slice(0, 5);
  const templates = state.meta?.templates || [];
  const template = templates.find((item) => item.key === site.layout.template);
  const counts = stats.assets;

  const refresh = async () => {
    const page = document.getElementById('page');
    if (page) page.replaceChildren(await render());
  };

  const regenerate = async (button) => {
    button.disabled = true;
    try {
      const result = await api('/api/layout/regenerate', { method: 'POST' });
      await reloadSite();
      toast(`已根据 ${counts.total} 件素材重新生成 ${result.blocks.length} 个区块`);
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
      button.disabled = false;
    }
  };

  const head = pageHead({
    kicker: 'OVERVIEW · 编辑室',
    title: '概览',
    description: `${release ? releaseText(release) : '当前版本'} · 最近一次自动排版 ${site.layout.generatedAt ? timeAgo(site.layout.generatedAt) : '尚未生成'}`,
    actions: [
      can('layout.manage')
        ? el('button', { class: 'btn btn-ghost', type: 'button', onclick: (event) => regenerate(event.currentTarget) }, icon('refresh'), '重新排版')
        : null,
      can('asset.upload')
        ? el('a', { class: 'btn btn-primary', href: '#/content' }, icon('upload'), '上传素材')
        : null,
    ].filter(Boolean),
  });

  const statsRow = el('div', { class: 'stats' },
    statCard({
      iconName: 'content',
      label: '素材总数',
      value: String(counts.total).padStart(2, '0'),
      sub: el('span', {}, `${counts.published} 已发布 · ${counts.draft} 草稿`),
    }),
    statCard({
      iconName: 'image',
      label: '图片 / 文档',
      value: `${counts.images} / ${counts.documents}`,
      sub: el('span', {}, `${counts.members} 成员可见 · ${counts.private} 私密`),
    }),
    statCard({
      iconName: 'database',
      label: '存储占用',
      value: fmtBytes(stats.storage.bytes),
      sub: el('span', {}, `${stats.storage.files} 个去重文件`),
    }),
    statCard({
      iconName: 'versions',
      label: '当前版本',
      value: release?.name || '—',
      sub: el('span', {}, release?.codename || (release ? fmtDate(release.releasedAt) : '尚未发布')),
    }));

  const recentPanel = card({
    title: '最近更新',
    subtitle: '按最后修改时间排序，点击进入内容库',
    actions: [el('a', { class: 'btn btn-ghost btn-sm', href: '#/content' }, '全部内容', icon('chevronRight'))],
    body: recent.length
      ? el('div', { class: 'mini-list' },
          recent.map((asset) => el('a', { class: 'mini-asset', href: '#/content' },
            asset.kind === 'image'
              ? el('img', { class: 'thumb', src: asset.fileUrl, alt: '', loading: 'lazy' })
              : el('span', { class: 'thumb thumb--doc' }, icon(asset.format === 'csv' ? 'database' : 'file', 18)),
            el('span', { class: 'mini-asset-body' },
              el('strong', {}, asset.title),
              el('small', {}, `${formatLabel(asset)} · ${visibilityBadge(asset.visibility).textContent} · ${timeAgo(asset.updatedAt)}`)),
            statusBadge(asset))))
      : emptyState({ iconName: 'content', title: '还没有内容', description: '上传第一张图片或文档，排版会自动开始。' }),
  });

  const layoutPanel = card({
    title: '排版状态',
    subtitle: site.layout.mode === 'manual' ? '手动模式 · 素材变化后不会自动重排' : '自动模式 · 素材变化后会自动重排',
    actions: can('layout.manage')
      ? [el('a', { class: 'btn btn-ghost btn-sm', href: '#/layout' }, '调整布局')]
      : [],
    body: el('div', { class: 'layout-summary' },
      el('div', { class: 'layout-summary-top' },
        el('div', {},
          el('span', { class: 'mono muted' }, '当前版式'),
          el('strong', {}, template ? template.name : site.layout.template),
          el('small', {}, template?.description || '')),
        el('span', { class: `badge ${site.layout.mode === 'manual' ? 'badge--warn' : 'badge--ok'}` },
          site.layout.mode === 'manual' ? '手动' : '自动')),

      el('div', { class: 'layout-blocks' },
        site.layout.blocks.filter((block) => block.enabled !== false).slice(0, 7).map((block) => el('span', { class: 'layout-chip' }, block.title || block.type))),
      el('div', { class: 'layout-foot' },
        el('span', { class: 'mono' }, `${site.layout.blocks.filter((block) => block.enabled !== false).length} 个区块 · ${site.layout.columns} 栏`),
        el('span', { class: 'mono' }, site.layout.generatedAt ? timeAgo(site.layout.generatedAt) : '未生成'))),
  });

  const releasePanel = card({
    title: '版本',
    actions: can('site.manage') ? [el('a', { class: 'btn btn-ghost btn-sm', href: '#/versions' }, '版本记录')] : [],
    body: el('div', { class: 'release-mini' },
      el('div', { class: 'rel-name' }, release?.name || '—'),
      release?.codename ? el('div', { class: 'rel-code' }, release.codename) : null,
      el('p', {}, release?.notes || '还没有版本说明。'),
      el('div', { class: 'release-meta' },
        el('span', {}, release ? fmtDate(release.releasedAt) : '—'),
        el('span', {}, release?.current ? '当前版本' : '历史版本'))),
  });

  const quick = [];
  if (can('asset.upload')) quick.push({ iconName: 'upload', title: '上传内容', desc: '图片、文档、CSV', href: '#/content' });
  if (can('site.manage')) quick.push({ iconName: 'site', title: '改站名与版本', desc: '名称、主题、页脚', href: '#/site' });
  if (can('layout.manage')) quick.push({ iconName: 'layout', title: '调整排版', desc: '版式、栏数与区块', href: '#/layout' });
  if (can('user.manage')) quick.push({ iconName: 'users', title: '用户与权限', desc: '邀请编辑、分配角色', href: '#/users' });
  const quickPanel = card({
    title: '快捷操作',
    body: el('div', { class: 'quick-grid' },
      quick.map((item) => el('a', { class: 'quick-card', href: item.href },
        icon(item.iconName, 19),
        el('strong', {}, item.title),
        el('span', {}, item.desc)))),
  });

  const auditPanel = can('audit.read') && stats.audit?.length
    ? card({
        title: '最近操作',
        subtitle: '完整记录见审计日志',
        actions: [el('a', { class: 'btn btn-ghost btn-sm', href: '#/audit' }, '查看全部')],
        body: el('div', { class: 'activity' },
          stats.audit.slice(0, 6).map((entry) => el('div', { class: 'activity-row' },
            el('span', { class: 'activity-dot' }),
            el('div', { class: 'activity-body' },
              el('div', {}, el('strong', {}, entry.actorName), el('span', {}, ` ${entry.action}`), entry.target ? el('span', {}, ` · ${entry.target}`) : null),
              el('small', {}, `${fmtDate(entry.at, true)}${entry.ip ? ` · ${entry.ip}` : ''}`))))),
      })
    : null;

  return el('div', { class: 'page' },
    head,
    statsRow,
    el('div', { class: 'overview-grid', style: { 'margin-top': '18px' } },
      el('div', { class: 'stack' }, recentPanel, auditPanel),
      el('div', { class: 'stack' }, layoutPanel, releasePanel, quickPanel)));
}
