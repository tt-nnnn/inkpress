import {
  el, icon, state, api, pageHead, card, field, textInput, textarea, toggle,
  toast, reloadSite, releaseOf, fmtDate,
} from '../lib.js';

const ACCENTS = ['#b4472e', '#2f4858', '#4d6a4a', '#a06a2c', '#74445c', '#1c1915'];

function segmented(options, current, onSelect) {
  const wrap = el('div', { class: 'segmented' });
  const buttons = options.map((option) => {
    const button = el('button', {
      type: 'button',
      class: option.value === current ? 'is-active' : '',
      onclick: () => {
        buttons.forEach((item) => item.classList.remove('is-active'));
        button.classList.add('is-active');
        onSelect(option.value);
      },
    }, option.label);
    wrap.append(button);
    return button;
  });
  return wrap;
}

function editorRows(items, config) {
  const list = el('div', { class: 'editor-rows' });
  const addRow = (item = {}) => {
    const row = el('div', { class: 'editor-row' },
      el('input', { class: 'input', value: item.label || '', placeholder: config.labelPlaceholder, maxlength: '24', 'data-label': '' }),
      el('input', { class: 'input', value: item.href || '', placeholder: config.hrefPlaceholder, maxlength: '300', 'data-href': '' }),
      el('button', { class: 'btn-icon is-danger', type: 'button', title: '删除', onclick: () => row.remove() }, icon('trash', 16)));
    list.append(row);
  };
  items.forEach(addRow);
  return {
    node: el('div', { class: 'editor-rows-wrap' },
      list,
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => addRow() }, icon('plus'), config.addLabel)),
    read: () => [...list.children]
      .map((row) => ({
        label: row.querySelector('[data-label]').value.trim(),
        href: row.querySelector('[data-href]').value.trim() || '/',
      }))
      .filter((item) => item.label),
  };
}

export default async function render() {
  const site = state.site;
  const release = releaseOf(site) || {};
  const templates = state.meta?.templates || [];
  const template = templates.find((item) => item.key === site.layout.template);

  let theme = site.theme;
  let font = site.font;
  let density = site.density;
  let showVersion = site.settings.showVersion !== false;

  const name = textInput({ value: site.name, maxlength: 60 });
  const taglineInput = textInput({ value: site.tagline, maxlength: 120 });
  const description = textarea({ value: site.description, rows: 3, maxlength: 400 });
  const logoText = textInput({ value: site.logoText, maxlength: 2 });
  const accent = el('input', { type: 'color', class: 'color-input', value: site.accent });
  const swatches = el('div', { class: 'swatches' },
    ACCENTS.map((color) => {
      const button = el('button', {
        class: `swatch${color.toLowerCase() === String(site.accent).toLowerCase() ? ' is-active' : ''}`,
        type: 'button',
        title: color,
        style: { background: color },
        onclick: () => {
          accent.value = color;
          swatches.querySelectorAll('.swatch').forEach((item) => item.classList.remove('is-active'));
          button.classList.add('is-active');
        },
      });
      return button;
    }));

  const radius = Number(site.radius) || 0;
  const radiusValue = el('span', { class: 'mono' }, `${radius}px`);
  const radiusRange = el('input', { type: 'range', class: 'range', min: '0', max: '28', value: radius, 'aria-label': '圆角' });
  radiusRange.addEventListener('input', () => { radiusValue.textContent = `${radiusRange.value}px`; });

  const releaseName = textInput({ value: release.name || '', maxlength: 40 });
  const releaseCode = textInput({ value: release.codename || '', maxlength: 40 });
  const releaseNotes = textarea({ value: release.notes || '', rows: 4, maxlength: 1500 });

  const navEditor = editorRows(site.nav || [], {
    labelPlaceholder: '标签，如「图文库」',
    hrefPlaceholder: '/library',
    addLabel: '添加导航项',
  });

  const footerText = textInput({ value: site.footer?.text || '', maxlength: 200 });
  const footerLinks = editorRows(site.footer?.links || [], {
    labelPlaceholder: '链接文字，如「GitHub」',
    hrefPlaceholder: 'https://…',
    addLabel: '添加页脚链接',
  });

  const customCss = textarea({ value: site.customCss || '', rows: 6, maxlength: 20000 });

  const preview = el('iframe', { src: '/', title: '站点预览', loading: 'lazy' });
  const refreshPreview = () => { preview.src = `/?t=${Date.now()}`; };

  const saveButton = el('button', { class: 'btn btn-primary', type: 'submit', form: 'site-form' }, icon('check'), '保存设置');
  const head = pageHead({
    kicker: 'SITE · 站点与版本',
    title: '站点与版本',
    description: '改站名、版本名称、主题与页脚，右侧会同步预览公开站点。保存后立即生效。',
    actions: [
      el('a', { class: 'btn btn-ghost', href: '/', target: '_blank', rel: 'noopener' }, icon('external'), '打开站点'),
      saveButton,
    ],
  });

  const basicPanel = card({
    title: '基本信息',
    subtitle: '站点名称会出现在浏览器标题、页眉与页脚',
    body: el('div', { class: 'form-grid' },
      field('站点名称', name),
      field('Logo 字符', logoText, '页眉左侧的方形标记，1–2 个字符'),
      el('div', { class: 'span-2' }, field('一句话标语', taglineInput, '显示在首页刊头的最大标题位置')),
      el('div', { class: 'span-2' }, field('站点描述', description, '用于 SEO 描述与刊头导语，建议 80–160 字')),
      el('div', { class: 'span-2' }, field('主题色', el('div', { class: 'color-row' }, accent, swatches), '会同步影响按钮、标签与强调线')),
      el('div', { class: 'span-2' },
        el('p', { class: 'notice' }, icon('alert', 16),
          el('span', {}, '修改版本名称后，页眉与页脚的版本标识会一起更新；历史版本在「版本记录」中管理。')))),
  });

  const versionPanel = card({
    title: '当前版本',
    subtitle: release.releasedAt ? `发布于 ${fmtDate(release.releasedAt)}` : '尚未发布版本',
    actions: [el('a', { class: 'btn btn-ghost btn-sm', href: '#/versions' }, '版本记录')],
    body: el('div', { class: 'form-grid' },
      field('版本名称', releaseName, '例如 v1.2.0'),
      field('版本代号', releaseCode, '例如 秋日版、创刊号'),
      el('div', { class: 'span-2' }, field('更新说明', releaseNotes, '会显示在公开的 /changelog 页面'))),
  });

  const appearancePanel = card({
    title: '外观',
    subtitle: '版式模板在「排版布局」里切换',
    body: el('div', { class: 'form-stack' },
      el('div', { class: 'form-grid' },
        field('明暗模式', segmented([
          { value: 'auto', label: '跟随系统' },
          { value: 'light', label: '浅色' },
          { value: 'dark', label: '深色' },
        ], theme, (value) => { theme = value; })),
        field('字体组合', segmented([
          { value: 'serif', label: '衬线' },
          { value: 'sans', label: '无衬线' },
          { value: 'mono', label: '等宽' },
        ], font, (value) => { font = value; })),
        field('版面密度', segmented([
          { value: 'airy', label: '疏朗' },
          { value: 'normal', label: '标准' },
          { value: 'compact', label: '紧凑' },
        ], density, (value) => { density = value; })),
        field('圆角', el('div', { class: 'range-row' }, radiusRange, radiusValue), '0–28px，影响卡片与按钮'),
      ),
      el('div', { class: 'switch-row' },
        el('div', {},
          el('span', {}, '在页眉显示版本名称'),
          el('small', { class: 'field-hint' }, '关闭后仅页脚与版本页显示')),
        toggle(showVersion, (value) => { showVersion = value; })),
      el('p', { class: 'notice' }, icon('layout', 16),
        el('span', {}, `当前版式：${template ? template.name : site.layout.template} · ${site.layout.columns} 栏。`),
        el('a', { class: 'btn-link', href: '#/layout' }, '去调整'))),
  });

  const navPanel = card({
    title: '导航',
    subtitle: '最多 8 项；站内路径以 / 开头',
    body: navEditor.node,
  });

  const footerPanel = card({
    title: '页脚',
    subtitle: '一段短文案与若干外链',
    body: el('div', { class: 'form-stack' },
      field('页脚文案', footerText, '建议一句话，会显示在页脚品牌下方'),
      field('页脚链接', footerLinks.node)),
  });

  const cssPanel = card({
    title: '自定义 CSS',
    subtitle: '高级选项：会追加到公开站点的样式表末尾',
    body: el('div', { class: 'form-stack' },
      el('p', { class: 'notice notice--danger' }, icon('alert', 16),
        el('span', {}, '只在确认自己了解 CSS 时使用。写错可能影响排版，清空即可恢复。')),
      customCss),
  });

  const previewPanel = el('div', { class: 'preview-box' },
    el('div', { class: 'preview-frame' },
      el('div', { class: 'preview-bar' },
        el('span', { class: 'preview-dots' }, el('span'), el('span'), el('span')),
        el('span', { class: 'preview-url' }, '站点首页 /'),
        el('button', { class: 'btn-icon', type: 'button', title: '刷新预览', onclick: refreshPreview }, icon('refresh', 15))),
      preview),
    el('div', { class: 'preview-foot' },
      el('span', {}, '保存后刷新即可看到改动'),
      el('button', { class: 'btn-link', type: 'button', onclick: refreshPreview }, '刷新预览')));

  const form = el('form', { class: 'site-form', id: 'site-form' },
    el('div', { class: 'site-grid' },
      el('div', { class: 'stack' },
        basicPanel, versionPanel, appearancePanel, navPanel, footerPanel, cssPanel,
        el('div', { class: 'form-actions' },
          saveButton.cloneNode(true),
          el('a', { class: 'btn btn-ghost', href: '#/overview' }, '取消'))),
      previewPanel));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      await api('/api/admin/site', {
        method: 'PATCH',
        json: {
          name: name.value.trim(),
          tagline: taglineInput.value.trim(),
          description: description.value.trim(),
          logoText: logoText.value.trim(),
          accent: accent.value,
          theme,
          font,
          density,
          radius: Number(radiusRange.value),
          nav: navEditor.read(),
          footer: { text: footerText.value.trim(), links: footerLinks.read() },
          customCss: customCss.value,
          settings: { showVersion },
          release: {
            name: releaseName.value.trim(),
            codename: releaseCode.value.trim(),
            notes: releaseNotes.value.trim(),
          },
        },
      });
      await reloadSite();
      toast('站点设置已保存');
      refreshPreview();
      const page = document.getElementById('page');
      if (page) page.replaceChildren(await render());
    } catch (err) {
      toast(err.message, 'error');
      saveButton.disabled = false;
    }
  });

  return el('div', { class: 'page' },
    head,
    el('p', { class: 'site-version-line' },
      el('span', {}, '当前版本'),
      el('strong', {}, release.name || '—'),
      release.codename ? el('em', {}, release.codename) : null,
      el('span', { class: 'mono muted' }, release.releasedAt ? fmtDate(release.releasedAt) : '')),
    form);
}
