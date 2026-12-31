import {
  el, icon, state, api, pageHead, card, toggle, toast, reloadSite, confirmDialog, can,
} from '../lib.js';

const BLOCK_ICONS = {
  hero: 'sparkles',
  mosaic: 'image',
  feature: 'content',
  documents: 'file',
  dataset: 'database',
  stats: 'overview',
  timeline: 'versions',
  cta: 'mail',
};

function templatePreview(key) {
  if (key === 'gallery') {
    return el('div', { class: 'tpl-preview tpl--gallery' },
      el('span', { class: 'tp-hero' }),
      el('span', { class: 'tp-row' }, el('span'), el('span')),
      el('span', { class: 'tp-row' }, el('span'), el('span')));
  }
  if (key === 'journal') {
    return el('div', { class: 'tpl-preview tpl--journal' },
      el('span', { class: 'tp-hero' }),
      el('div', { class: 'tp-lines' }, el('span'), el('span'), el('span')),
      el('span', { class: 'tp-row' }, el('span'), el('span')));
  }
  if (key === 'showcase') {
    return el('div', { class: 'tpl-preview tpl--showcase' },
      el('span', { class: 'tp-hero' }),
      el('span', { class: 'tp-row' }, el('span'), el('span'), el('span')));
  }
  return el('div', { class: 'tpl-preview tpl--magazine' },
    el('span', { class: 'tp-hero' }),
    el('span', { class: 'tp-row' }, el('span'), el('span'), el('span')),
    el('div', { class: 'tp-lines' }, el('span'), el('span')));
}

export default async function render() {
  const site = state.site;
  const templates = state.meta?.templates || [];
  const blockTypes = state.meta?.blockTypes || [];
  const originalTemplate = site.layout.template;
  let template = site.layout.template;
  let columns = site.layout.columns;
  let mode = site.layout.mode;
  let autoLayout = site.settings.autoLayout !== false;
  let blocks = structuredClone(site.layout.blocks || []);
  const templateName = (key) => templates.find((item) => item.key === key)?.name || key;
  const blockType = (type) => blockTypes.find((item) => item.type === type) || { name: type, hint: '' };

  const preview = el('iframe', { src: '/', title: '站点预览', loading: 'lazy' });
  const refreshPreview = () => { preview.src = `/?t=${Date.now()}`; };
  const refreshPage = async () => {
    const page = document.getElementById('page');
    if (page) page.replaceChildren(await render());
  };

  const templateGrid = el('div', { class: 'template-grid' },
    templates.map((item) => {
      const cardEl = el('button', {
        class: `template-card${item.key === template ? ' is-active' : ''}`,
        type: 'button',
        onclick: () => {
          template = item.key;
          templateGrid.querySelectorAll('.template-card').forEach((node) => node.classList.remove('is-active'));
          cardEl.classList.add('is-active');
        },
      },
      templatePreview(item.key),
      el('span', { class: 'template-name' }, item.name, item.key === originalTemplate ? el('span', { class: 'badge badge--muted' }, '使用中') : null),
      el('span', { class: 'template-desc' }, item.description));
      return cardEl;
    }));

  const modeBadge = el('span', { class: `badge ${mode === 'manual' ? 'badge--warn' : 'badge--ok'}` }, mode === 'manual' ? '手动模式' : '自动模式');
  const blockList = el('div', { class: 'block-list' });
  let dragIndex = -1;

  const updateMode = () => {
    modeBadge.textContent = mode === 'manual' ? '手动模式' : '自动模式';
    modeBadge.className = `badge ${mode === 'manual' ? 'badge--warn' : 'badge--ok'}`;
  };

  const move = (from, to) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    const [item] = blocks.splice(from, 1);
    blocks.splice(to, 0, item);
    mode = 'manual';
    updateMode();
    renderBlocks();
  };

  const renderBlocks = () => {
    blockList.replaceChildren();
    if (!blocks.length) {
      blockList.append(el('div', { class: 'block-empty' }, '还没有区块，点击「重新生成自动排版」按当前模板生成。'));
      return;
    }
    blocks.forEach((block, index) => {
      const meta = blockType(block.type);
      const row = el('div', {
        class: `block-row${block.enabled === false ? ' is-disabled' : ''}`,
        draggable: 'true',
        dataset: { index: String(index) },
      },
      el('span', { class: 'drag-handle', title: '拖动排序' }, icon('grip', 16)),
      el('span', { class: 'block-type-ico' }, icon(BLOCK_ICONS[block.type] || 'layout', 16)),
      el('input', {
        class: 'block-title-input',
        value: block.title || '',
        placeholder: meta.name,
        maxlength: '40',
        'aria-label': '区块标题',
        oninput: (event) => { block.title = event.target.value; },
      }),
      el('span', { class: 'block-kind' }, meta.name),
      el('div', { class: 'block-toggle' }, toggle(block.enabled !== false, (value) => {
        block.enabled = value;
        row.classList.toggle('is-disabled', !value);
      })),
      el('div', { class: 'block-moves' },
        el('button', { class: 'move-btn', type: 'button', 'aria-label': '上移', onclick: () => move(index, index - 1) }, '↑'),
        el('button', { class: 'move-btn', type: 'button', 'aria-label': '下移', onclick: () => move(index, index + 1) }, '↓')));

      row.addEventListener('dragstart', (event) => {
        dragIndex = index;
        row.classList.add('is-dragging');
        event.dataTransfer.effectAllowed = 'move';
        try { event.dataTransfer.setData('text/plain', String(index)); } catch { /* ignore */ }
      });
      row.addEventListener('dragend', () => {
        row.classList.remove('is-dragging');
        dragIndex = -1;
      });
      row.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      });
      row.addEventListener('drop', (event) => {
        event.preventDefault();
        if (dragIndex >= 0) move(dragIndex, index);
      });
      blockList.append(row);
    });
  };
  renderBlocks();

  const saveButton = el('button', { class: 'btn btn-primary', type: 'submit', form: 'layout-form' }, icon('check'), '保存布局');

  const regenerate = async () => {
    const ok = await confirmDialog({
      title: '重新生成自动排版？',
      message: '会按当前版式与栏数重建区块；区块的开关与标题会保留，手动排序会丢失。',
      confirmLabel: '重新生成',
    });
    if (!ok) return;
    try {
      const result = await api('/api/layout/regenerate', { method: 'POST' });
      await reloadSite();
      toast(`已生成 ${result.blocks.length} 个区块`);
      refreshPreview();
      await refreshPage();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const head = pageHead({
    kicker: 'LAYOUT · 自动排版',
    title: '排版布局',
    description: '选择版式模板与栏数，决定区块的顺序与去留。图片会按原始比例拼版，文档会按篇幅自动选主文。',
    actions: [
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: regenerate }, icon('refresh'), '重新生成'),
      saveButton,
    ],
  });

  const templatePanel = card({
    title: '版式模板',
    subtitle: '保存时若更换模板，会自动按新模板重新组版',
    body: el('div', {},
      templateGrid,
      el('div', { class: 'layout-options' },
        el('div', { class: 'layout-option' },
          el('span', { class: 'field-label' }, '图集栏数'),
          el('div', { class: 'segmented' },
            [2, 3, 4].map((value) => el('button', {
              type: 'button',
              class: value === columns ? 'is-active' : '',
              onclick: (event) => {
                columns = value;
                event.currentTarget.parentElement.querySelectorAll('button').forEach((item) => item.classList.remove('is-active'));
                event.currentTarget.classList.add('is-active');
              },
            }, `${value} 栏`)))),
        el('div', { class: 'layout-option' },
          el('span', { class: 'field-label' }, '当前模式'),
          modeBadge))),
  });

  const blocksPanel = card({
    title: '页面区块',
    subtitle: '拖动排序，点击标题可直接改名；关闭的区块不会出现在首页',
    body: blockList,
  });

  const autoToggle = toggle(autoLayout, (value) => { autoLayout = value; });
  if (!can('site.manage')) {
    autoToggle.disabled = true;
    autoToggle.style.opacity = '0.45';
  }
  const autoPanel = card({
    title: '自动排版',
    subtitle: '素材上传、发布或删除后，首页是否自动重排',
    body: el('div', {},
      el('div', { class: 'switch-row' },
        el('div', {},
          el('span', {}, '素材变化时自动重排'),
          el('small', { class: 'field-hint' }, can('site.manage')
            ? '关闭后，需要手动点击「重新生成」才会应用新的素材。'
            : '需要「系统设置」权限才能修改，当前仅可查看。')),
        autoToggle),
      el('p', { class: 'notice' },
        icon('sparkles', 16),
        el('span', {}, '自动排版会：按宽高比把图片拼成整行、挑选篇幅最长的文档作为主文、为 CSV 生成表格预览。')),
    ),
  });

  const previewPanel = el('div', { class: 'preview-box' },
    el('div', { class: 'preview-frame' },
      el('div', { class: 'preview-bar' },
        el('span', { class: 'preview-dots' }, el('span'), el('span'), el('span')),
        el('span', { class: 'preview-url' }, '站点首页 /'),
        el('button', { class: 'btn-icon', type: 'button', title: '刷新预览', onclick: refreshPreview }, icon('refresh', 15))),
      preview),
    el('div', { class: 'preview-foot' },
      el('span', {}, `当前模板：${templateName(template)}`),
      el('button', { class: 'btn-link', type: 'button', onclick: refreshPreview }, '刷新预览')));

  const form = el('form', { class: 'layout-form', id: 'layout-form' },
    el('div', { class: 'layout-grid' },
      el('div', { class: 'stack' }, templatePanel, blocksPanel, autoPanel,
        el('div', { class: 'form-actions' },
          saveButton.cloneNode(true),
          el('button', { class: 'btn btn-ghost', type: 'button', onclick: refreshPreview }, '刷新预览'))),
      previewPanel));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      await api('/api/admin/site', {
        method: 'PATCH',
        json: {
          layout: {
            template,
            columns,
            mode,
            blocks: blocks.map((block) => ({
              id: block.id,
              type: block.type,
              title: block.title || '',
              enabled: block.enabled !== false,
              props: block.props || {},
            })),
          },
        },
      });
      if (can('site.manage') && autoLayout !== (site.settings.autoLayout !== false)) {
        await api('/api/admin/site', { method: 'PATCH', json: { settings: { autoLayout } } });
      }
      if (template !== originalTemplate) {
        await api('/api/layout/regenerate', { method: 'POST' });
      }
      await reloadSite();
      toast('布局已保存');
      refreshPreview();
      await refreshPage();
    } catch (err) {
      toast(err.message, 'error');
      saveButton.disabled = false;
    }
  });

  return el('div', { class: 'page' }, head, form);
}
