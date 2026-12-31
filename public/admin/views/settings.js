import {
  el, icon, state, api, pageHead, card, field, textInput, textarea, toggle,
  toast, reloadSite, fmtBytes, fmtDate, can,
} from '../lib.js';

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default async function render() {
  const stats = await api('/api/admin/stats');
  const settings = state.site.settings;
  let maxUpload = Number(settings.maxUploadMB) || 40;
  let autoLayout = settings.autoLayout !== false;
  let maintenance = settings.maintenance === true;
  let showVersion = settings.showVersion !== false;
  let maintenanceNote = settings.maintenanceNote || '';

  const refresh = async () => {
    await reloadSite();
    const page = document.getElementById('page');
    if (page) page.replaceChildren(await render());
  };

  const saveButton = el('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), '保存设置');
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true;
    try {
      await api('/api/admin/site', {
        method: 'PATCH',
        json: {
          settings: {
            maxUploadMB: Number(maxUpload),
            autoLayout,
            maintenance,
            maintenanceNote,
            showVersion,
          },
        },
      });
      toast('系统设置已保存');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
      saveButton.disabled = false;
    }
  });

  const head = pageHead({
    kicker: 'SETTINGS · 系统设置',
    title: '系统设置',
    description: '上传上限、自动排版、维护模式与数据备份。修改后立即生效。',
    actions: [saveButton],
  });

  const uploadPanel = card({
    title: '上传与自动排版',
    subtitle: '影响内容库与首页的行为',
    body: el('div', { class: 'form-stack' },
      el('div', { class: 'form-grid' },
        field('单文件上限（MB）',
          el('input', {
            class: 'input',
            type: 'number',
            min: '1',
            max: '100',
            value: String(maxUpload),
            oninput: (event) => { maxUpload = Number(event.target.value) || 1; },
          }),
          '允许 1–100 MB。前端会先校验，服务端也会再次限制。'),
        field('当前存储占用', el('div', { class: 'readonly-value' }, `${fmtBytes(stats.storage.bytes)} · ${stats.storage.files} 个文件`))),
      el('div', { class: 'switch-row' },
        el('div', {},
          el('span', {}, '素材变化时自动重新排版'),
          el('small', { class: 'field-hint' }, '关闭后仍可在排版页手动重新生成')),
        toggle(autoLayout, (value) => { autoLayout = value; })),
      el('div', { class: 'switch-row' },
        el('div', {},
          el('span', {}, '页眉显示版本名称'),
          el('small', { class: 'field-hint' }, '关闭后版本只出现在页脚与版本记录页')),
        toggle(showVersion, (value) => { showVersion = value; }))),
  });

  const maintenancePanel = card({
    title: '维护模式',
    subtitle: '改版或迁移时，给访客一个体面的暂停页',
    body: el('div', { class: 'form-stack' },
      el('div', { class: 'switch-row' },
        el('div', {},
          el('span', {}, '开启维护模式'),
          el('small', { class: 'field-hint' }, '公开页面返回 503 维护页；管理员与登录页仍可访问')),
        toggle(maintenance, (value) => { maintenance = value; })),
      field('维护提示', textarea({
        value: maintenanceNote,
        rows: 3,
        maxlength: 200,
        placeholder: '例如：站点正在改版，稍后回来。',
      }), '会显示在维护页中央'),
      el('p', { class: 'notice' }, icon('alert', 16),
        el('span', {}, '忘记关闭维护模式时，仍可通过 /admin 登录后台关闭。'))),
  });

  const dataPanel = card({
    title: '数据与备份',
    subtitle: '所有内容都在 data 目录，复制即可备份',
    body: el('div', { class: 'form-stack' },
      el('div', { class: 'data-grid' },
        el('div', { class: 'data-cell' },
          el('span', { class: 'stat-label' }, '素材'),
          el('strong', {}, String(stats.assets.total))),
        el('div', { class: 'data-cell' },
          el('span', { class: 'stat-label' }, '文件'),
          el('strong', {}, String(stats.storage.files))),
        el('div', { class: 'data-cell' },
          el('span', { class: 'stat-label' }, '占用'),
          el('strong', {}, fmtBytes(stats.storage.bytes))),
        el('div', { class: 'data-cell' },
          el('span', { class: 'stat-label' }, '用户'),
          el('strong', {}, String(stats.users?.total ?? '—')))),
      el('p', { class: 'notice' }, icon('database', 16),
        el('span', {}, '备份方法：停止服务后复制整个 '),
        el('code', { class: 'inline-code' }, 'data/'),
        el('span', {}, ' 目录（包含用户、内容、配置与上传文件）。恢复时覆盖回原位即可。')),
      el('div', { class: 'row' },
        el('button', {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: () => downloadJson('inkpress-site-config.json', state.site),
        }, icon('download', 16), '导出站点配置'),
        el('button', {
          class: 'btn btn-ghost',
          type: 'button',
          onclick: async () => {
            try {
              const data = await api('/api/assets');
              downloadJson('inkpress-content-manifest.json', {
                exportedAt: new Date().toISOString(),
                site: { name: state.site.name, release: state.site.releases.find((item) => item.current) },
                assets: data.assets.map(({ doc, ...rest }) => ({ ...rest, headings: doc?.headings || [] })),
              });
            } catch (err) {
              toast(err.message, 'error');
            }
          },
        }, icon('download', 16), '导出内容清单'))),
  });

  const currentPassword = textInput({ type: 'password', autocomplete: 'current-password' });
  const newPassword = textInput({ type: 'password', autocomplete: 'new-password' });
  const confirmPassword = textInput({ type: 'password', autocomplete: 'new-password' });
  const passwordError = el('p', { class: 'notice notice--danger', hidden: true });
  const passwordSave = el('button', { class: 'btn btn-ghost', type: 'button' }, '更新密码');
  passwordSave.addEventListener('click', async () => {
    passwordError.hidden = true;
    if (newPassword.value.length < 8) {
      passwordError.textContent = '新密码至少需要 8 个字符';
      passwordError.hidden = false;
      return;
    }
    if (newPassword.value !== confirmPassword.value) {
      passwordError.textContent = '两次输入的新密码不一致';
      passwordError.hidden = false;
      return;
    }
    passwordSave.disabled = true;
    try {
      await api('/api/account/password', {
        method: 'POST',
        json: { currentPassword: currentPassword.value, newPassword: newPassword.value },
      });
      toast('密码已更新，其他登录会话已失效');
      currentPassword.value = '';
      newPassword.value = '';
      confirmPassword.value = '';
    } catch (err) {
      passwordError.textContent = err.message;
      passwordError.hidden = false;
    } finally {
      passwordSave.disabled = false;
    }
  });

  const accountPanel = card({
    title: '我的账号',
    subtitle: `${state.me.displayName} · ${state.me.roleLabel}`,
    body: el('div', { class: 'form-stack' },
      el('div', { class: 'form-grid' },
        field('当前密码', currentPassword),
        field('新密码', newPassword, '至少 8 位'),
        field('确认新密码', confirmPassword)),
      passwordError,
      el('div', { class: 'row' }, passwordSave,
        el('span', { class: 'field-hint' }, '修改后其他设备上的登录会失效，当前会话保留。'))),
  });

  const meta = state.meta || {};
  const app = meta.app || { name: 'Inkpress', version: '1.0.0' };
  const aboutPanel = card({
    title: '关于',
    body: el('div', { class: 'about-admin' },
      el('div', { class: 'about-row' }, el('span', {}, '程序'), el('strong', {}, `${app.name} v${app.version}`)),
      el('div', { class: 'about-row' }, el('span', {}, '许可'), el('strong', {}, 'MIT 开源许可')),
      el('div', { class: 'about-row' }, el('span', {}, '当前版本'), el('strong', {}, state.site.releases.find((item) => item.current)?.name || '—')),
      el('div', { class: 'about-row' }, el('span', {}, '最近排版'), el('strong', {}, fmtDate(state.site.layout.generatedAt, true))),
      el('div', { class: 'about-row' }, el('span', {}, '数据目录'), el('strong', { class: 'mono' }, 'data/')),
      el('p', { class: 'field-hint' }, 'Inkpress 是一个零依赖、可自托管的开源图文刊物系统：上传即排版，账号与权限内置。')),
  });

  return el('div', { class: 'page' },
    head,
    el('div', { class: 'grid-2', style: { 'align-items': 'start' } },
      el('div', { class: 'stack' }, uploadPanel, maintenancePanel, dataPanel),
      el('div', { class: 'stack' }, accountPanel, aboutPanel)));
}
