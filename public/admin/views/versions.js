import {
  el, icon, state, api, pageHead, card, field, textInput, textarea, fmtDate,
  openDrawer, confirmDialog, toast, reloadSite,
} from '../lib.js';

function releaseForm({ title, description, submitLabel, initial, onSubmit }) {
  const nameInput = textInput({ value: initial?.name || '', placeholder: '例如 v1.2.0', maxlength: 40 });
  const codeInput = textInput({ value: initial?.codename || '', placeholder: '例如 秋日版', maxlength: 40 });
  const notesInput = textarea({ value: initial?.notes || '', rows: 5, placeholder: '这个版本改了什么？会显示在公开的版本记录页。', maxlength: 1500 });
  const error = el('p', { class: 'notice notice--danger', hidden: true });
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, submitLabel);
  const drawer = openDrawer({
    title,
    description,
    content: el('div', { class: 'form-stack' },
      field('版本名称', nameInput, '会显示在页眉、页脚与版本页，例如 v1.2.0'),
      field('版本代号', codeInput, '可选，例如「秋日版」「创刊号」'),
      field('更新说明', notesInput, '一行一条，建议写给读者看'),
      error),
    footer: [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => drawer.close() }, '取消'), save],
  });
  save.addEventListener('click', async () => {
    error.hidden = true;
    if (!nameInput.value.trim()) {
      error.textContent = '请填写版本名称';
      error.hidden = false;
      return;
    }
    save.disabled = true;
    try {
      await onSubmit({
        name: nameInput.value.trim(),
        codename: codeInput.value.trim(),
        notes: notesInput.value.trim(),
      });
      drawer.close();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      save.disabled = false;
    }
  });
  return drawer;
}

export default async function render() {
  const site = state.site;
  const releases = site.releases || [];
  const current = releases.find((item) => item.current) || releases[0];

  const refresh = async () => {
    await reloadSite();
    const page = document.getElementById('page');
    if (page) page.replaceChildren(await render());
  };

  const create = () => releaseForm({
    title: '发布新版本',
    description: '新版本会成为当前版本，旧版本自动进入历史记录。',
    submitLabel: '发布版本',
    onSubmit: async (payload) => {
      await api('/api/admin/releases', { method: 'POST', json: payload });
      toast(`已发布 ${payload.name}`);
      await refresh();
    },
  });

  const edit = (release) => releaseForm({
    title: '编辑版本',
    description: `${release.name} · ${fmtDate(release.releasedAt)}`,
    submitLabel: '保存修改',
    initial: release,
    onSubmit: async (payload) => {
      await api(`/api/admin/releases/${release.id}`, { method: 'PATCH', json: payload });
      toast('版本信息已更新');
      await refresh();
    },
  });

  const setCurrent = async (release) => {
    try {
      await api(`/api/admin/releases/${release.id}`, { method: 'PATCH', json: { current: true } });
      toast(`${release.name} 已设为当前版本`);
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (release) => {
    const ok = await confirmDialog({
      title: `删除 ${release.name}？`,
      message: '版本记录会从公开的版本页移除，但已上传的内容不会受影响。',
      confirmLabel: '删除版本',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/releases/${release.id}`, { method: 'DELETE' });
      toast('版本记录已删除');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const head = pageHead({
    kicker: 'VERSIONS · 版本记录',
    title: '版本与改名',
    description: '站点的版本名称会出现在页眉、页脚与公开的版本记录页；每次改版都可以在这里留一条记录。',
    actions: [el('button', { class: 'btn btn-primary', type: 'button', onclick: create }, icon('plus'), '发布新版本')],
  });

  const currentPanel = el('section', { class: 'panel version-hero' },
    el('div', { class: 'version-hero-main' },
      el('p', { class: 'kicker' }, el('span', { class: 'kicker-dot' }), 'CURRENT RELEASE'),
      el('h2', { class: 'version-name' }, current?.name || '—'),
      current?.codename ? el('p', { class: 'version-code' }, current.codename) : null,
      el('p', { class: 'version-notes' }, current?.notes || '还没有更新说明。'),
      el('div', { class: 'version-meta' },
        el('span', {}, `发布于 ${current ? fmtDate(current.releasedAt) : '—'}`),
        el('span', {}, `共 ${releases.length} 个版本`))),
    el('div', { class: 'version-hero-actions' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => edit(current) }, icon('edit'), '编辑当前版本'),
      el('a', { class: 'btn btn-ghost', href: '/changelog', target: '_blank', rel: 'noopener' }, icon('external'), '查看版本页')));

  const listPanel = card({
    title: '全部版本',
    subtitle: '设为当前版本会更新站点页眉与页脚的版本标识',
    body: releases.length
      ? el('div', { class: 'release-list' },
          releases.map((release, index) => el('div', { class: 'release-item' },
            el('span', { class: 'release-index' }, String(index + 1).padStart(2, '0')),
            el('div', {},
              el('div', { class: 'release-title' },
                el('span', {}, release.name),
                release.codename ? el('span', { class: 'release-code' }, release.codename) : null,
                release.current ? el('span', { class: 'badge badge--accent' }, '当前版本') : null),
              release.notes ? el('p', { class: 'release-notes' }, release.notes) : null,
              el('span', { class: 'release-date' }, fmtDate(release.releasedAt))),
            el('div', { class: 'release-actions' },
              !release.current
                ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => setCurrent(release) }, '设为当前')
                : null,
              el('button', { class: 'btn-icon', type: 'button', title: '编辑', onclick: () => edit(release) }, icon('edit', 16)),
              releases.length > 1
                ? el('button', { class: 'btn-icon is-danger', type: 'button', title: '删除', onclick: () => remove(release) }, icon('trash', 16))
                : null))))
      : el('p', { class: 'muted small' }, '还没有版本记录。'),
  });

  return el('div', { class: 'page' },
    head,
    currentPanel,
    el('div', { style: { 'margin-top': '18px' } }, listPanel));
}
