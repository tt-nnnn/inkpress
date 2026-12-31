import {
  el, icon, state, api, pageHead, card, field, textInput, textarea, selectInput,
  toggle, toast, uploadFiles, fmtBytes, fmtDate, timeAgo, formatLabel,
  visibilityBadge, statusBadge, openDrawer, confirmDialog, emptyState,
  can, VISIBILITY_LABEL,
} from '../lib.js';

const KIND_ICON = { image: 'image', document: 'file' };

function assetThumb(asset, className = 'thumb') {
  if (asset.kind === 'image') {
    return el('img', { class: className, src: asset.fileUrl, alt: '', loading: 'lazy' });
  }
  return el('span', { class: `${className} thumb--doc` }, icon(asset.format === 'csv' ? 'database' : 'file', 18));
}

export default async function render() {
  const data = await api('/api/assets');
  let assets = data.assets || [];
  const maxMB = Number(state.site?.settings?.maxUploadMB) || 40;
  const supported = state.meta?.supportedTypes || 'PNG / JPG / WebP / PDF / DOCX / Markdown / TXT / CSV';

  let query = '';
  let kind = '';
  let status = 'all';

  /* ---------------- 上传 ---------------- */
  const fileInput = el('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: '.png,.jpg,.jpeg,.webp,.gif,.avif,.pdf,.docx,.md,.markdown,.txt,.csv,.json,.html,.htm',
  });
  const uploadBar = el('div', { class: 'progress-bar' });
  const uploadProgress = el('div', { class: 'progress', hidden: true }, uploadBar);
  const uploadStatus = el('p', { class: 'upload-status' });
  const visibilitySelect = selectInput([
    { value: 'public', label: '公开 · 所有人可见' },
    { value: 'members', label: '成员可见 · 登录后可见' },
    { value: 'private', label: '私密 · 仅管理员' },
  ], 'public');
  const tagsInput = textInput({ placeholder: '标签，逗号分隔（可选）' });
  let publishNow = true;
  const publishSwitch = toggle(true, (value) => { publishNow = value; });

  const zone = el('div', { class: 'upload-zone', tabindex: '0', role: 'button' },
    el('span', { class: 'up-ico' }, icon('upload', 20)),
    el('strong', {}, '拖拽文件到这里，或点击选择'),
    el('span', {}, `单文件不超过 ${maxMB} MB，一次最多 10 个`),
    el('span', { class: 'up-types' }, supported));
  zone.addEventListener('click', () => fileInput.click());
  zone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });
  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.classList.add('is-drag');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-drag'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('is-drag');
    if (event.dataTransfer?.files?.length) startUpload([...event.dataTransfer.files]);
  });

  const uploadPanel = el('div', { class: 'panel', style: { 'margin-bottom': '18px' } },
    el('div', { class: 'panel-head' },
      el('div', {},
        el('h2', {}, '上传素材'),
        el('p', {}, '识别类型、读取结构、写入内容库，并自动重新排版')),
      el('span', { class: 'badge badge--muted' }, '自动排版已开启')),
    el('div', { class: 'panel-body' },
      el('div', { class: 'upload-panel' },
        el('div', {}, zone, fileInput, uploadProgress, uploadStatus),
        el('div', { class: 'upload-options' },
          field('可见性', visibilitySelect, '上传后仍可在内容库中修改'),
          field('标签', tagsInput, '会显示在内容详情页，便于筛选'),
          can('asset.publish')
            ? el('div', { class: 'switch-row' },
                el('div', {}, el('span', {}, '上传后立即发布'), el('small', { class: 'field-hint' }, '关闭则先存为草稿')),
                publishSwitch)
            : el('p', { class: 'notice' }, icon('lock', 16), el('span', {}, '当前账号没有发布权限，上传内容会先存为草稿。'))))));

  async function startUpload(files) {
    if (!files.length) return;
    if (files.length > 10) {
      toast('一次最多上传 10 个文件', 'error');
      return;
    }
    const tooBig = files.find((file) => file.size > maxMB * 1024 * 1024);
    if (tooBig) {
      toast(`“${tooBig.name}” 超过 ${maxMB} MB 上限`, 'error');
      return;
    }
    uploadProgress.hidden = false;
    uploadBar.style.width = '0%';
    uploadStatus.textContent = `正在上传 ${files.length} 个文件…`;
    zone.style.pointerEvents = 'none';
    try {
      const result = await uploadFiles(files, {
        visibility: visibilitySelect.value,
        tags: tagsInput.value.trim(),
        published: can('asset.publish') ? (publishNow ? 'true' : 'false') : 'false',
      }, (ratio) => {
        uploadBar.style.width = `${Math.round(ratio * 100)}%`;
        uploadStatus.textContent = `正在上传… ${Math.round(ratio * 100)}%`;
      });
      uploadBar.style.width = '100%';
      uploadStatus.textContent = `完成：新增 ${result.assets?.length || 0} 件素材`;
      if (result.errors?.length) toast(result.errors.join('；'), 'error');
      if (result.assets?.length) toast(`已上传 ${result.assets.length} 件素材，版式已自动更新`);
      tagsInput.value = '';
      await load();
      setTimeout(() => { uploadProgress.hidden = true; uploadStatus.textContent = ''; }, 2600);
    } catch (err) {
      toast(err.message, 'error');
      uploadStatus.textContent = '上传失败，请重试';
      uploadProgress.hidden = true;
    } finally {
      zone.style.pointerEvents = '';
      fileInput.value = '';
    }
  }

  fileInput.addEventListener('change', () => startUpload([...fileInput.files]));

  /* ---------------- 列表 ---------------- */
  const searchInput = el('input', { class: 'input', type: 'search', placeholder: '搜索标题、摘要或标签…' });
  const statusSelect = selectInput([
    { value: 'all', label: '全部状态' },
    { value: 'published', label: '已发布' },
    { value: 'draft', label: '草稿' },
    { value: 'members', label: '成员可见' },
    { value: 'private', label: '私密' },
  ], 'all');
  const countLabel = el('span', { class: 'mono muted' }, '');
  const tbody = el('tbody');
  const tablePanel = el('div', { class: 'panel' },
    el('div', { class: 'panel-head' },
      el('div', {}, el('h2', {}, '内容库'), el('p', {}, '图片、文档、数据表都在这里；编辑后会立即影响公开站点')),
      countLabel),
    el('div', { class: 'panel-body panel-body--flush' },
      el('div', { class: 'toolbar', style: { padding: '16px 22px 0' } },
        el('div', { class: 'search-box' }, icon('search'), searchInput),
        el('div', { class: 'chips' },
          el('button', { class: 'chip is-active', type: 'button', 'data-kind': '' }, '全部', el('span', { 'data-count': 'all' })),
          el('button', { class: 'chip', type: 'button', 'data-kind': 'image' }, '图片', el('span', { 'data-count': 'image' })),
          el('button', { class: 'chip', type: 'button', 'data-kind': 'document' }, '文档', el('span', { 'data-count': 'document' }))),
        statusSelect),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'data-table' },
          el('thead', {}, el('tr', {},
            el('th', {}, '内容'),
            el('th', {}, '类型'),
            el('th', {}, '可见性'),
            el('th', {}, '状态'),
            el('th', {}, '更新'),
            el('th', {}, '大小'),
            el('th', { style: { 'text-align': 'right' } }, '操作'))),
          tbody))));

  const applyFilters = () => {
    const keyword = query.trim().toLowerCase();
    const filtered = assets.filter((asset) => {
      if (kind && asset.kind !== kind) return false;
      if (status === 'published' && !asset.published) return false;
      if (status === 'draft' && asset.published) return false;
      if (status === 'members' && asset.visibility !== 'members') return false;
      if (status === 'private' && asset.visibility !== 'private') return false;
      if (keyword) {
        const haystack = `${asset.title} ${asset.summary || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });

    const setCount = (key, value) => {
      const node = tablePanel.querySelector(`[data-count="${key}"]`);
      if (node) node.textContent = String(value);
    };
    setCount('all', assets.length);
    setCount('image', assets.filter((asset) => asset.kind === 'image').length);
    setCount('document', assets.filter((asset) => asset.kind === 'document').length);
    countLabel.textContent = `${filtered.length} 件 · 共 ${assets.length} 件`;

    tbody.replaceChildren();
    if (!filtered.length) {
      tbody.append(el('tr', {}, el('td', { colspan: '7' },
        emptyState({
          iconName: 'search',
          title: '没有匹配的素材',
          description: '换一个关键词、类型或状态试试。',
          action: el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            onclick: () => {
              query = '';
              kind = '';
              status = 'all';
              searchInput.value = '';
              statusSelect.value = 'all';
              tablePanel.querySelectorAll('.chip').forEach((chip) => chip.classList.toggle('is-active', chip.dataset.kind === ''));
              applyFilters();
            },
          }, '清除筛选'),
        }))));
      return;
    }

    for (const asset of filtered) {
      const actions = el('div', { class: 'row-actions' },
        asset.published
          ? el('a', { class: 'btn-icon', href: asset.url, target: '_blank', rel: 'noopener', title: '查看公开页面' }, icon('eye', 16))
          : null,
        el('button', { class: 'btn-icon', type: 'button', title: '编辑', onclick: () => openEditor(asset) }, icon('edit', 16)),
        can('asset.delete')
          ? el('button', { class: 'btn-icon is-danger', type: 'button', title: '删除', onclick: () => removeAsset(asset) }, icon('trash', 16))
          : null);

      tbody.append(el('tr', {},
        el('td', {},
          el('div', { class: 'cell-main' },
            assetThumb(asset),
            el('div', { class: 'cell-title' },
              el('strong', {}, asset.title),
              el('small', {}, asset.summary || `${formatLabel(asset)} · ${asset.originalName}`)))),
        el('td', {}, el('span', { class: 'badge badge--muted' }, formatLabel(asset))),
        el('td', {}, visibilityBadge(asset.visibility)),
        el('td', {}, statusBadge(asset)),
        el('td', { title: fmtDate(asset.updatedAt, true) }, el('span', { class: 'mono muted' }, timeAgo(asset.updatedAt))),
        el('td', { class: 'num' }, fmtBytes(asset.size)),
        el('td', {}, actions)));
    }
  };

  async function load() {
    const res = await api('/api/assets');
    assets = res.assets || [];
    applyFilters();
  }

  async function removeAsset(asset) {
    const ok = await confirmDialog({
      title: `删除「${asset.title}」？`,
      message: '素材与原始文件会从内容库移除，相关区块会在下次排版时更新。此操作不可撤销。',
      confirmLabel: '删除素材',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/assets/${asset.id}`, { method: 'DELETE' });
      toast('素材已删除');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function openEditor(asset) {
    const editable = can('asset.update');
    const canPublish = can('asset.publish');
    const titleInput = textInput({ value: asset.title, maxlength: 120 });
    const summaryInput = textarea({ value: asset.summary || '', rows: 3, maxlength: 300 });
    const tagsField = textInput({ value: (asset.tags || []).join(', '), placeholder: '用逗号分隔' });
    const visibility = selectInput([
      { value: 'public', label: '公开 · 所有人可见' },
      { value: 'members', label: '成员可见 · 登录后可见' },
      { value: 'private', label: '私密 · 仅管理员' },
    ], asset.visibility);
    let published = asset.published;
    let featured = Boolean(asset.featured);
    const publishedSwitch = toggle(published, (value) => { published = value; });
    const featuredSwitch = toggle(featured, (value) => { featured = value; });
    const error = el('p', { class: 'notice notice--danger', hidden: true });

    const info = el('dl', { class: 'meta-list' },
      el('div', {}, el('dt', {}, '格式'), el('dd', {}, formatLabel(asset))),
      el('div', {}, el('dt', {}, '原始文件'), el('dd', {}, asset.originalName)),
      el('div', {}, el('dt', {}, '大小'), el('dd', {}, fmtBytes(asset.size))),
      asset.width ? el('div', {}, el('dt', {}, '尺寸'), el('dd', {}, `${asset.width} × ${asset.height}`)) : null,
      el('div', {}, el('dt', {}, '链接'), el('dd', {}, `/i/${asset.slug}`)),
      el('div', {}, el('dt', {}, '上传者'), el('dd', {}, asset.uploadedByName || '—')),
      el('div', {}, el('dt', {}, '创建时间'), el('dd', {}, fmtDate(asset.createdAt, true))),
      el('div', {}, el('dt', {}, '更新时间'), el('dd', {}, fmtDate(asset.updatedAt, true))));

    const headings = asset.doc?.headings || [];
    const previewBlock = asset.kind === 'image'
      ? el('img', { class: 'drawer-image', src: asset.fileUrl, alt: asset.title })
      : el('div', { class: 'doc-preview' },
          el('div', { class: 'doc-preview-head' },
            icon(asset.format === 'csv' ? 'database' : 'file', 18),
            el('div', {},
              el('strong', {}, formatLabel(asset)),
              el('small', {}, asset.doc?.chars ? `${asset.doc.chars} 字 · 约 ${asset.doc.minutes} 分钟` : '文档'))),
          headings.length
            ? el('ol', { class: 'doc-preview-toc' }, headings.slice(0, 8).map((item) => el('li', {}, item.text)))
            : null);

    let drawer;
    const save = el('button', { class: 'btn btn-primary', type: 'button' }, '保存修改');
    save.addEventListener('click', async () => {
      error.hidden = true;
      save.disabled = true;
      try {
        const payload = {
          title: titleInput.value.trim(),
          summary: summaryInput.value.trim(),
          tags: tagsField.value,
          visibility: visibility.value,
          featured,
        };
        if (canPublish) payload.published = published;
        await api(`/api/assets/${asset.id}`, { method: 'PATCH', json: payload });
        toast('素材已更新');
        drawer.close();
        await load();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        save.disabled = false;
      }
    });

    const footer = [];
    if (can('asset.delete')) {
      footer.push(el('button', {
        class: 'btn btn-danger-soft',
        type: 'button',
        style: { 'margin-right': 'auto' },
        onclick: async () => {
          drawer.close();
          await removeAsset(asset);
        },
      }, icon('trash', 16), '删除'));
    }
    footer.push(el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => drawer.close() }, '取消'));
    if (editable) footer.push(save);

    drawer = openDrawer({
      title: asset.title,
      description: `${formatLabel(asset)} · ${fmtDate(asset.createdAt)}`,
      width: 520,
      content: el('div', { class: 'form-stack' },
        previewBlock,
        editable
          ? el('div', { class: 'form-stack' },
              field('标题', titleInput),
              field('摘要', summaryInput, '会显示在卡片与详情页导语'),
              field('标签', tagsField),
              field('可见性', visibility),
              el('div', { class: 'switch-row' },
                el('div', {}, el('span', {}, '发布到公开站点'), el('small', { class: 'field-hint' }, canPublish ? '关闭后仅后台可见' : '没有发布权限')),
                canPublish ? publishedSwitch : el('span', { class: 'badge badge--muted' }, asset.published ? '已发布' : '草稿')),
              el('div', { class: 'switch-row' },
                el('div', {}, el('span', {}, '推荐素材'), el('small', { class: 'field-hint' }, '优先成为刊头主图或本期主文')),
                featuredSwitch),
              error)
          : el('p', { class: 'notice' }, icon('lock', 16), el('span', {}, '当前账号只有查看权限，不能修改素材。')),
        el('div', { class: 'drawer-section' },
          el('p', { class: 'drawer-section-title' }, '素材信息'),
          info),
        asset.published ? el('a', { class: 'btn btn-ghost', href: asset.url, target: '_blank', rel: 'noopener' }, icon('external'), '查看公开页面') : null),
      footer,
    });
  }

  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    applyFilters();
  });
  statusSelect.addEventListener('change', () => {
    status = statusSelect.value;
    applyFilters();
  });
  tablePanel.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      kind = chip.dataset.kind || '';
      tablePanel.querySelectorAll('.chip').forEach((item) => item.classList.toggle('is-active', item === chip));
      applyFilters();
    });
  });

  applyFilters();

  const head = pageHead({
    kicker: 'CONTENT · 内容库',
    title: '内容库',
    description: `共 ${assets.length} 件素材。上传后会自动读取结构并参与排版；草稿与私密内容不会出现在公开站点。`,
    actions: [
      can('asset.upload')
        ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => zone.click() }, icon('upload'), '上传素材')
        : null,
    ].filter(Boolean),
  });

  return el('div', { class: 'page' }, head, uploadPanel, tablePanel);
}
