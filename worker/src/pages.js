import { escapeHtml as esc, safeUrl } from './http.js';
import { icon } from './icons.js';
import { APP_NAME, APP_VERSION } from './config.js';
import { currentRelease, releaseLabel, publicSiteConfig } from './site.js';
import { generateBlocks } from './layout.js';
import { formatDate, formatBytes } from './util.js';
import { fileUrl, canView, assetAspect } from './assets.js';

const FORMAT_LABEL = {
  md: 'Markdown',
  markdown: 'Markdown',
  txt: '纯文本',
  csv: 'CSV 数据',
  json: 'JSON',
  docx: 'Word 文档',
  pdf: 'PDF',
  html: 'HTML',
  png: 'PNG 图片',
  jpg: 'JPG 图片',
  webp: 'WebP 图片',
  gif: 'GIF 图片',
  avif: 'AVIF 图片',
};

const KIND_LABEL = { image: '图片', document: '文档' };

function fmtFormat(asset) {
  if (!asset) return '';
  return FORMAT_LABEL[asset.kind === 'image' ? asset.ext : asset.doc?.format || asset.ext] || String(asset.ext || '').toUpperCase();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function mmdd(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

function initials(name) {
  const text = String(name || '?').trim();
  return [...text].slice(0, 2).join('');
}

function isActive(href, path) {
  const target = String(href || '/');
  if (target === '/') return path === '/';
  return path === target || path.startsWith(`${target}/`);
}

function countAssets(assets) {
  const images = assets.filter((asset) => asset.kind === 'image').length;
  const docs = assets.filter((asset) => asset.kind === 'document').length;
  const words = assets.reduce((sum, asset) => sum + (asset.doc?.chars || 0), 0);
  return { images, docs, words, total: assets.length };
}

function latestDate(assets) {
  const times = assets.map((asset) => Date.parse(asset.updatedAt || asset.createdAt || 0)).filter(Boolean);
  if (!times.length) return '';
  return new Date(Math.max(...times)).toISOString();
}

// ---------------------------------------------------------------------------
// 页面骨架
// ---------------------------------------------------------------------------

function head({ site, title, description, path }) {
  const release = currentRelease(site);
  return `<!doctype html>
<html lang="zh-CN" data-theme="${esc(site.theme)}" data-font="${esc(site.font)}" data-density="${esc(site.density)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title || site.name)}</title>
<meta name="description" content="${esc(description || site.description)}" />
<meta name="generator" content="${APP_NAME} ${APP_VERSION}" />
<meta name="theme-color" content="${esc(site.accent)}" />
<meta property="og:title" content="${esc(title || site.name)}" />
<meta property="og:description" content="${esc(description || site.description)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="${esc(site.name)}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/styles.css" />
<style>:root{--accent:${esc(site.accent)};--radius:${Number(site.radius) || 14}px;}</style>
${site.customCss ? `<style>${site.customCss}</style>` : ''}
<script>try{var t=localStorage.getItem('ink-theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;}}catch(e){}</script>
</head>
<body data-path="${esc(path || '/')}">`;
}

function brandMark(site, small = false) {
  return `<span class="brand-mark${small ? ' brand-mark--sm' : ''}" aria-hidden="true">${esc(site.logoText || site.name.slice(0, 1))}</span>`;
}

function header({ site, user, path }) {
  const release = site.settings.showVersion ? currentRelease(site) : null;
  const nav = (site.nav || []).map((item) => `<a class="nav-link${isActive(item.href, path) ? ' is-active' : ''}" href="${esc(safeUrl(item.href))}">${esc(item.label)}</a>`).join('');
  const mobileNav = (site.nav || []).map((item) => `<a href="${esc(safeUrl(item.href))}">${esc(item.label)}</a>`).join('');
  return `<header class="site-head">
  <div class="wrap head-inner">
    <a class="brand" href="/" aria-label="${esc(site.name)} 首页">
      ${brandMark(site)}
      <span class="brand-text">
        <strong>${esc(site.name)}</strong>
        ${release ? `<small>${esc(releaseLabel(release))}</small>` : ''}
      </span>
    </a>
    <nav class="site-nav" aria-label="主导航">${nav}</nav>
    <div class="head-tools">
      <a class="icon-btn" href="/library" aria-label="搜索图文">${icon('search')}</a>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="切换深浅色">${icon('sun', 'icon-sun')}${icon('moon', 'icon-moon')}</button>
      ${user
        ? `<a class="user-chip" href="/admin" title="进入后台">
             <span class="avatar avatar--${esc(user.tone || 'ink')}">${esc(initials(user.displayName || user.username))}</span>
             <span class="user-chip-name">${esc(user.displayName || user.username)}</span>
           </a>`
        : `<a class="btn btn-ghost btn-xs" href="/login?next=${encodeURIComponent(path || '/')}">${icon('login')}<span>登录</span></a>`}
      <button class="icon-btn mobile-only" type="button" data-nav-toggle aria-label="展开导航" aria-expanded="false">${icon('menu')}</button>
    </div>
  </div>
  <div class="mobile-nav" data-mobile-nav hidden>
    <div class="wrap">
      ${mobileNav}
      ${user ? '<a href="/admin">后台管理</a>' : `<a href="/login">登录</a>`}
    </div>
  </div>
</header>`;
}

function footer({ site }) {
  const release = currentRelease(site);
  const year = new Date().getFullYear();
  const navLinks = (site.nav || []).map((item) => `<a href="${esc(safeUrl(item.href))}">${esc(item.label)}</a>`).join('');
  const extraLinks = (site.footer?.links || []).map((link) => `<a href="${esc(safeUrl(link.href))}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>`).join('');
  return `<footer class="site-foot">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      ${brandMark(site)}
      <p>${esc(site.footer?.text || site.tagline)}</p>
    </div>
    <div class="foot-col">
      <h4>浏览</h4>
      ${navLinks}
      ${extraLinks}
    </div>
    <div class="foot-col">
      <h4>版本</h4>
      <a href="/changelog">${esc(release ? releaseLabel(release) : `v${APP_VERSION}`)}</a>
      <span>由 ${APP_NAME} 驱动</span>
      <a href="/admin">后台管理</a>
    </div>
  </div>
  <div class="wrap foot-bottom">
    <span>© ${year} ${esc(site.name)}</span>
    <span class="foot-license">${APP_NAME} v${APP_VERSION} · MIT 开源</span>
  </div>
</footer>`;
}

function shell({ site, user, title, description, path, bodyClass = '', content }) {
  return `${head({ site, title, description, path })}
<div class="site-shell">
${header({ site, user, path })}
${content}
${footer({ site })}
</div>
<dialog class="lightbox" data-lightbox-dialog>
  <button class="lightbox-close" type="button" data-lightbox-close aria-label="关闭">${icon('close')}</button>
  <img data-lightbox-image alt="" />
  <p class="lightbox-caption" data-lightbox-caption></p>
</dialog>
<script src="/site.js" defer></script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 首页区块
// ---------------------------------------------------------------------------

function sectionHead(number, label, title, action) {
  return `<header class="sec-head">
    <div class="sec-heading">
      <span class="sec-index">${pad2(number)} <i>/</i> ${label}</span>
      <h2 class="sec-title">${esc(title)}</h2>
    </div>
    ${action ? `<a class="sec-link" href="${esc(safeUrl(action.href))}">${esc(action.label)} ${icon('arrowUpRight')}</a>` : ''}
  </header>`;
}

function imageTag(asset, { eager = false, className = '' } = {}) {
  const dims = asset.width && asset.height ? ` width="${asset.width}" height="${asset.height}"` : '';
  return `<img class="${className}" src="${fileUrl(asset)}" alt="${esc(asset.title)}"${dims} loading="${eager ? 'eager' : 'lazy'}" decoding="async" />`;
}

function renderHero(block, ctx) {
  const props = block.props || {};
  const image = ctx.map.get(props.imageId) || null;
  const style = ['split', 'full', 'minimal'].includes(props.style) ? props.style : 'split';
  const counts = countAssets(ctx.publicAssets);
  const release = ctx.release;
  const kicker = props.kicker || (release ? releaseLabel(release) : '');
  const actions = `
    <div class="hero-actions">
      <a class="btn btn-ink" href="${esc(safeUrl(props.primaryHref || '/library'))}">${esc(props.primaryLabel || '浏览图文库')} ${icon('arrow')}</a>
      ${props.secondaryLabel ? `<a class="btn btn-quiet" href="${esc(safeUrl(props.secondaryHref || '/library'))}">${esc(props.secondaryLabel)} ${icon('arrowUpRight')}</a>` : ''}
    </div>`;

  if (style === 'full' && image) {
    return `<section class="hero hero--full">
      <div class="hero-media">${imageTag(image, { eager: true })}<span class="hero-scrim"></span></div>
      <div class="wrap hero-full-inner">
        <p class="kicker kicker--light"><span class="kicker-dot"></span>${esc(kicker)}</p>
        <h1 class="hero-title hero-title--light">${esc(props.title || ctx.site.tagline)}</h1>
        <p class="hero-lead hero-lead--light">${esc(props.body || ctx.site.description)}</p>
        ${actions}
        <div class="hero-meta hero-meta--light">
          <span>${counts.images} 幅图片</span><span>${counts.docs} 篇文档</span><span>${esc(formatDate(latestDate(ctx.publicAssets)))}</span>
        </div>
      </div>
      ${image ? `<a class="hero-credit" href="/i/${esc(image.slug)}">封面 · ${esc(image.title)}</a>` : ''}
    </section>`;
  }

  const figure = image
    ? `<figure class="hero-figure">
        <div class="hero-image" style="--hero-aspect:${Math.min(1.85, Math.max(0.92, image.width && image.height ? image.width / image.height : 1.35)).toFixed(3)}">${imageTag(image, { eager: true })}</div>
        <figcaption>
          <span class="hero-cap-title">${esc(image.title)}</span>
          <span class="hero-cap-meta">${esc(fmtFormat(image))}${image.width ? ` · ${image.width}×${image.height}` : ''}</span>
        </figcaption>
        <span class="hero-stamp" aria-hidden="true"><small>ISSUE</small><strong>${esc((release?.name || '01').replace(/^v/i, '').split('.')[0].padStart(2, '0'))}</strong></span>
      </figure>`
    : `<div class="hero-plate" aria-hidden="true">
        <span class="hero-plate-char">${esc(ctx.site.logoText || '墨')}</span>
        <span class="hero-plate-line"></span>
        <span class="hero-plate-meta">${esc(release ? releaseLabel(release) : '')}</span>
      </div>`;

  return `<section class="hero hero--${style}">
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <p class="kicker"><span class="kicker-dot"></span>${esc(kicker)}</p>
        <h1 class="hero-title">${esc(props.title || ctx.site.tagline)}</h1>
        <p class="hero-lead">${esc(props.body || ctx.site.description)}</p>
        ${actions}
        <div class="hero-meta">
          <span>${counts.images} 幅图片</span><span>${counts.docs} 篇文档</span><span>${ctx.site.settings.showVersion && release ? esc(releaseLabel(release)) : `更新于 ${esc(formatDate(latestDate(ctx.publicAssets)))}`}</span>
        </div>
      </div>
      ${figure}
    </div>
  </section>`;
}

function mosaicRows(images, target = 4.4, maxPerRow = 4) {
  const rows = [];
  let current = [];
  let sum = 0;
  for (const image of images) {
    const aspect = Math.max(0.65, Math.min(2.2, assetAspect(image)));
    if (current.length >= maxPerRow) {
      rows.push({ items: current, sum });
      current = [];
      sum = 0;
    }
    current.push({ image, aspect });
    sum += aspect;
    if (sum >= target) {
      rows.push({ items: current, sum });
      current = [];
      sum = 0;
    }
  }
  if (current.length) rows.push({ items: current, sum });
  return rows;
}

function renderMosaic(block, ctx) {
  const ids = Array.isArray(block.props?.imageIds) ? block.props.imageIds : [];
  const images = ids.map((id) => ctx.map.get(id)).filter((asset) => asset && asset.kind === 'image');
  if (!images.length) return '';
  const target = ctx.site.layout.columns >= 4 ? 5.4 : ctx.site.layout.columns === 2 ? 2.8 : 4.2;
  const rows = mosaicRows(images, target);
  const markup = rows.map((row) => {
    const single = row.items.length === 1 && row.sum < target * 0.6;
    return `<div class="mosaic-row${single ? ' is-single' : ''}">
      ${row.items.map(({ image, aspect }) => `<figure class="mosaic-item" style="--a:${aspect.toFixed(3)}">
        <a href="/i/${esc(image.slug)}" class="mosaic-link" data-lightbox="${fileUrl(image)}" data-caption="${esc(image.title)}">
          ${imageTag(image)}
          <span class="mosaic-zoom">${icon('search')}</span>
        </a>
        <figcaption><span>${esc(image.title)}</span><span>${mmdd(image.createdAt)}</span></figcaption>
      </figure>`).join('')}
    </div>`;
  }).join('');
  return `<section class="section section--mosaic" id="gallery">
    <div class="wrap">
      ${sectionHead(block.__index, '图像', block.title || '图像札记', { label: '全部图片', href: '/library?kind=image' })}
      <div class="mosaic">${markup}</div>
      ${block.props?.caption ? `<p class="mosaic-note">${esc(block.props.caption)}</p>` : ''}
    </div>
  </section>`;
}

function renderFeature(block, ctx) {
  const doc = ctx.map.get(block.props?.assetId);
  if (!doc || doc.kind !== 'document') return '';
  const headings = (doc.doc?.headings || []).filter((heading) => heading.level >= 2 && heading.level <= 3).slice(0, 8);
  const toc = headings.length
    ? `<ol class="toc">${headings.map((heading, index) => `<li class="toc-item toc-item--l${heading.level}"><a href="/i/${esc(doc.slug)}#${esc(heading.id)}"><span>${pad2(index + 1)}</span>${esc(heading.text)}</a></li>`).join('')}</ol>`
    : `<p class="aside-empty">这篇文档没有分节标题。</p>`;
  return `<section class="section section--feature" id="feature">
    <div class="wrap">
      ${sectionHead(block.__index, '主文', block.title || '本期主文', { label: '全部文档', href: '/library?kind=document' })}
      <div class="feature-grid">
        <aside class="feature-aside">
          <p class="aside-label">目录 / CONTENTS</p>
          ${toc}
          <dl class="aside-meta">
            <div><dt>格式</dt><dd>${esc(fmtFormat(doc))}</dd></div>
            <div><dt>篇幅</dt><dd>${doc.doc?.chars ? `${doc.doc.chars} 字` : '—'}</dd></div>
            <div><dt>阅读</dt><dd>约 ${doc.doc?.minutes || 1} 分钟</dd></div>
          </dl>
        </aside>
        <article class="feature-main">
          <p class="doc-kicker">${esc(fmtFormat(doc))} · ${esc(formatDate(doc.createdAt))}</p>
          <h3 class="feature-title"><a href="/i/${esc(doc.slug)}">${esc(doc.title)}</a></h3>
          ${doc.summary ? `<p class="feature-summary">${esc(doc.summary)}</p>` : ''}
          <div class="prose prose--fade">${doc.doc?.html || ''}</div>
          <a class="btn btn-line" href="/i/${esc(doc.slug)}">阅读全文 ${icon('arrow')}</a>
        </article>
      </div>
    </div>
  </section>`;
}

function renderDocuments(block, ctx) {
  const ids = Array.isArray(block.props?.assetIds) ? block.props.assetIds : [];
  const docs = ids.map((id) => ctx.map.get(id)).filter((asset) => asset && asset.kind === 'document');
  if (!docs.length) return '';
  const listStyle = block.props?.style === 'list';
  const showExcerpt = block.props?.showExcerpt !== false;
  const cards = docs.map((doc, index) => listStyle
    ? `<a class="doc-row" href="/i/${esc(doc.slug)}">
        <span class="doc-row-index">${pad2(index + 1)}</span>
        <span class="doc-row-kind">${esc(fmtFormat(doc))}</span>
        <span class="doc-row-main">
          <strong>${esc(doc.title)}</strong>
          ${showExcerpt && doc.summary ? `<span>${esc(doc.summary)}</span>` : ''}
        </span>
        <span class="doc-row-meta">${esc(formatDate(doc.createdAt))}</span>
        <span class="doc-row-arrow">${icon('arrowUpRight')}</span>
      </a>`
    : `<a class="doc-card" href="/i/${esc(doc.slug)}">
        <div class="doc-card-top">
          <span class="badge">${esc(fmtFormat(doc))}</span>
          <span class="doc-date">${mmdd(doc.createdAt)}</span>
        </div>
        <h3>${esc(doc.title)}</h3>
        ${showExcerpt ? `<p>${esc(doc.summary || '打开阅读全文。')}</p>` : ''}
        <div class="doc-card-foot">
          <span>${doc.doc?.chars ? `${doc.doc.chars} 字` : '文档'} · ${doc.doc?.minutes || 1} 分钟</span>
          <span class="arrow">${icon('arrowUpRight')}</span>
        </div>
      </a>`).join('');
  return `<section class="section section--documents" id="documents">
    <div class="wrap">
      ${sectionHead(block.__index, '文本', block.title || '文档与手记', { label: '进入图文库', href: '/library' })}
      <div class="${listStyle ? 'doc-list' : 'doc-grid'}">${cards}</div>
    </div>
  </section>`;
}

function renderDataset(block, ctx) {
  const doc = ctx.map.get(block.props?.assetId);
  const table = doc?.doc?.table;
  if (!doc || !table || !table.rows?.length) return '';
  const rows = table.rows.slice(0, Number(block.props?.rows) || 6);
  return `<section class="section section--dataset" id="dataset">
    <div class="wrap">
      ${sectionHead(block.__index, '数据', block.title || '数据一览', { label: '下载原表', href: `/files/${doc.stored}?download=1` })}
      <div class="dataset-grid">
        <div class="dataset-copy">
          <p class="doc-kicker">${esc(fmtFormat(doc))} · ${table.totalRows} 行</p>
          <h3><a href="/i/${esc(doc.slug)}">${esc(doc.title)}</a></h3>
          <p>${esc(doc.summary || '上传的数据表会自动解析表头与行，并在版面上生成预览。')}</p>
          <a class="btn btn-line" href="/i/${esc(doc.slug)}">查看数据页 ${icon('arrow')}</a>
        </div>
        <div class="dataset-table table-wrap">
          <table>
            <thead><tr>${table.headers.slice(0, 6).map((cell) => `<th>${esc(cell)}</th>`).join('')}</tr></thead>
            <tbody>${rows.map((row) => `<tr>${row.slice(0, 6).map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
          ${table.totalRows > rows.length ? `<p class="table-note">仅显示前 ${rows.length} 行</p>` : ''}
        </div>
      </div>
    </div>
  </section>`;
}

function renderStats(block, ctx) {
  const counts = countAssets(ctx.publicAssets);
  const latest = latestDate(ctx.publicAssets);
  return `<section class="section section--stats" id="stats">
    <div class="wrap">
      <div class="stats-grid">
        <div class="stat"><span class="stat-num">${pad2(counts.images)}</span><span class="stat-label">幅图片</span></div>
        <div class="stat"><span class="stat-num">${pad2(counts.docs)}</span><span class="stat-label">篇文档</span></div>
        <div class="stat"><span class="stat-num">${counts.words >= 10000 ? `${(counts.words / 10000).toFixed(1)}w` : counts.words}</span><span class="stat-label">字被安放</span></div>
        <div class="stat"><span class="stat-num stat-num--date">${latest ? esc(mmdd(latest)) : '—'}</span><span class="stat-label">最近更新</span></div>
      </div>
    </div>
  </section>`;
}

function renderTimeline(block, ctx) {
  const limit = Number(block.props?.limit) || 6;
  const items = [...ctx.publicAssets].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit);
  if (!items.length) return '';
  return `<section class="section section--timeline" id="timeline">
    <div class="wrap">
      ${sectionHead(block.__index, '动态', block.title || '最近更新', { label: '全部内容', href: '/library' })}
      <div class="timeline">
        ${items.map((asset) => `<a class="tl-row" href="/i/${esc(asset.slug)}">
          <time>${mmdd(asset.createdAt)}</time>
          <span class="tl-kind tl-kind--${asset.kind}">${esc(fmtFormat(asset))}</span>
          <span class="tl-title">${esc(asset.title)}</span>
          <span class="tl-arrow">${icon('arrowUpRight')}</span>
        </a>`).join('')}
      </div>
    </div>
  </section>`;
}

function renderCta(block) {
  const props = block.props || {};
  return `<section class="section section--cta">
    <div class="wrap">
      <div class="cta-card">
        <div>
          <p class="sec-index">下一册 / NEXT</p>
          <h2>${esc(props.title || '把下一份图文交给 Inkpress')}</h2>
          <p>${esc(props.body || '登录后台，上传图片或文档，版式会自动重排。')}</p>
        </div>
        <a class="btn btn-ink" href="${esc(safeUrl(props.href || '/admin'))}">${esc(props.label || '进入后台')} ${icon('arrow')}</a>
      </div>
    </div>
  </section>`;
}

const RENDERERS = {
  hero: renderHero,
  mosaic: renderMosaic,
  feature: renderFeature,
  documents: renderDocuments,
  dataset: renderDataset,
  stats: renderStats,
  timeline: renderTimeline,
  cta: renderCta,
};

export function renderHome({ site, assets, user }) {
  const publicAssets = assets.filter((asset) => asset.published && asset.visibility === 'public');
  const ctx = {
    site,
    user,
    publicAssets,
    map: new Map(assets.map((asset) => [asset.id, asset])),
    release: currentRelease(site),
  };
  let blocks = (site.layout.blocks || []).filter((block) => block && block.enabled !== false);
  if (!blocks.length) blocks = generateBlocks({ site, assets });
  let index = 0;
  const sections = blocks.map((block) => {
    const renderer = RENDERERS[block.type];
    if (!renderer) return '';
    if (block.type !== 'hero') index += 1;
    return renderer({ ...block, __index: index }, ctx);
  }).filter(Boolean).join('\n');

  const empty = publicAssets.length === 0
    ? `<section class="section section--empty">
        <div class="wrap empty-card">
          <p class="sec-index">空册 / EMPTY</p>
          <h2>这册刊物还在等第一份图文</h2>
          <p>登录后台，把图片、Markdown、Word 或 CSV 拖进内容库，排版会自动生成。</p>
          <a class="btn btn-ink" href="/admin">${icon('arrow')} 进入后台</a>
        </div>
      </section>`
    : '';

  return shell({
    site,
    user,
    title: `${site.name} · ${site.tagline}`,
    description: site.description,
    path: '/',
    bodyClass: 'page-home',
    content: `<main class="home">
      ${sections}
      ${empty}
      <section class="section section--about">
        <div class="wrap about-grid">
          <div>
            <p class="sec-index">关于 / ABOUT</p>
            <h2 class="about-title">${esc(site.name)}</h2>
          </div>
          <div class="about-copy">
            <p>${esc(site.description)}</p>
            <p class="about-note">本站使用 <strong>${APP_NAME}</strong> 构建：图片与文档上传后自动解析结构、按比例排版；账号、角色与版本名称都在后台可视化管理。</p>
          </div>
        </div>
      </section>
    </main>`,
  });
}

// ---------------------------------------------------------------------------
// 内容详情
// ---------------------------------------------------------------------------

function relatedItems(asset, assets) {
  return assets
    .filter((item) => item.id !== asset.id && item.published && item.visibility === 'public' && item.kind === asset.kind)
    .slice(0, 3);
}

export function renderItem({ site, asset, assets, user, canRead }) {
  if (!canRead) {
    return shell({
      site,
      user,
      title: `仅成员可见 · ${site.name}`,
      description: '该内容需要登录后查看。',
      path: `/i/${asset.slug}`,
      bodyClass: 'page-gate',
      content: `<main class="gate-page">
        <div class="gate-card">
          <span class="gate-icon">${icon('lock')}</span>
          <p class="sec-index">成员内容 / MEMBERS</p>
          <h1>${esc(asset.title)}</h1>
          <p>这份内容设置了访问权限，登录后即可继续阅读。</p>
          <div class="gate-actions">
            <a class="btn btn-ink" href="/login?next=${encodeURIComponent(`/i/${asset.slug}`)}">登录查看 ${icon('arrow')}</a>
            <a class="btn btn-quiet" href="/library">返回图文库</a>
          </div>
        </div>
      </main>`,
    });
  }

  const related = relatedItems(asset, assets);
  const tags = (asset.tags || []).map((tag) => `<a class="tag" href="/library?tag=${encodeURIComponent(tag)}">${esc(tag)}</a>`).join('');
  const badge = asset.visibility === 'members'
    ? '<span class="badge badge-accent">成员可见</span>'
    : asset.visibility === 'private'
      ? '<span class="badge badge-accent">私密</span>'
      : !asset.published
        ? '<span class="badge badge-accent">未发布</span>'
        : '';
  const isDoc = asset.kind === 'document';
  const isPdf = asset.doc?.format === 'pdf';
  const headings = (asset.doc?.headings || []).filter((heading) => heading.level >= 2 && heading.level <= 4);
  const toc = headings.length
    ? `<aside class="doc-toc">
        <p class="aside-label">目录 / CONTENTS</p>
        <ol class="toc">${headings.map((heading, index) => `<li class="toc-item toc-item--l${heading.level}"><a href="#${esc(heading.id)}"><span>${pad2(index + 1)}</span>${esc(heading.text)}</a></li>`).join('')}</ol>
      </aside>`
    : '';
  const download = `<a class="btn btn-line btn-sm" href="/files/${asset.stored}?download=1">${icon('download')} 下载原文件 <span class="btn-sub">${esc(formatBytes(asset.size))}</span></a>`;

  let body = '';
  if (isPdf) {
    body = `<div class="pdf-frame">
      <iframe src="/files/${asset.stored}?inline=1#view=FitH" title="${esc(asset.title)}" loading="lazy"></iframe>
      <p class="pdf-note">若浏览器无法内嵌 PDF，请 ${download}。</p>
    </div>`;
  } else if (isDoc) {
    body = `<div class="doc-body${toc ? ' has-toc' : ''}">
      ${toc}
      <article class="prose" id="doc-content">${asset.doc?.html || '<p class="prose-empty">（没有可显示的内容）</p>'}</article>
    </div>`;
  } else {
    body = `<figure class="item-cover">
      ${imageTag(asset, { eager: true })}
      <figcaption>${esc(asset.title)}${asset.width ? ` · ${asset.width}×${asset.height}` : ''}</figcaption>
    </figure>`;
  }

  return shell({
    site,
    user,
    title: `${asset.title} · ${site.name}`,
    description: asset.summary || site.description,
    path: `/i/${asset.slug}`,
    bodyClass: `page-item page-item--${asset.kind}`,
    content: `<main class="item-page">
      <div class="wrap item-wrap">
        <nav class="crumbs" aria-label="面包屑">
          <a href="/">首页</a><span>/</span><a href="/library">图文库</a><span>/</span><span>${esc(KIND_LABEL[asset.kind] || '内容')}</span>
        </nav>
        <header class="item-head">
          <p class="kicker"><span class="kicker-dot"></span>${esc(fmtFormat(asset))} · ${esc(formatDate(asset.createdAt))}</p>
          <h1 class="item-title">${esc(asset.title)}</h1>
          ${asset.summary ? `<p class="item-lead">${esc(asset.summary)}</p>` : ''}
          <div class="item-meta">
            ${badge}
            ${tags}
            <span class="item-meta-sep"></span>
            ${asset.doc?.minutes && !isPdf ? `<span>约 ${asset.doc.minutes} 分钟</span>` : ''}
            ${asset.doc?.chars && !isPdf ? `<span>${asset.doc.chars} 字</span>` : ''}
            ${asset.width ? `<span>${asset.width}×${asset.height}</span>` : ''}
            <span>${esc(formatBytes(asset.size))}</span>
            ${download}
          </div>
        </header>
        ${body}
        <footer class="item-foot">
          <div class="item-foot-meta">
            <span>上传者 ${esc(asset.uploadedByName || '管理员')}</span>
            <span>${esc(asset.originalName)}</span>
            <span>更新于 ${esc(formatDate(asset.updatedAt))}</span>
          </div>
          <button class="btn btn-quiet btn-sm" type="button" data-copy-link>${icon('tag')} 复制链接</button>
        </footer>
        ${related.length ? `<section class="related">
          <header class="sec-head sec-head--tight">
            <div class="sec-heading"><span class="sec-index">继续 / MORE</span><h2 class="sec-title">同类${KIND_LABEL[asset.kind]}</h2></div>
            <a class="sec-link" href="/library?kind=${asset.kind}">全部 ${icon('arrowUpRight')}</a>
          </header>
          <div class="related-grid">
            ${related.map((item) => `<a class="related-card" href="/i/${esc(item.slug)}">
              ${item.kind === 'image' ? `<span class="related-cover">${imageTag(item)}</span>` : `<span class="related-doc">${icon('doc')}<em>${esc(fmtFormat(item))}</em></span>`}
              <span class="related-body"><strong>${esc(item.title)}</strong><small>${esc(item.summary || fmtFormat(item))}</small></span>
            </a>`).join('')}
          </div>
        </section>` : ''}
      </div>
    </main>`,
  });
}

// ---------------------------------------------------------------------------
// 图文库
// ---------------------------------------------------------------------------

export function renderLibrary({ site, assets, user, query }) {
  const kind = ['image', 'document'].includes(query.kind) ? query.kind : '';
  const tag = String(query.tag || '');
  const q = String(query.q || '').trim();
  const keyword = q.toLowerCase();
  const pageSize = 12;

  const tagCounts = new Map();
  for (const asset of assets) {
    for (const item of asset.tags || []) tagCounts.set(item, (tagCounts.get(item) || 0) + 1);
  }
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);

  let filtered = assets.filter((asset) => {
    if (kind && asset.kind !== kind) return false;
    if (tag && !(asset.tags || []).includes(tag)) return false;
    if (keyword) {
      const haystack = `${asset.title} ${asset.summary || ''} ${(asset.tags || []).join(' ')} ${asset.searchText || ''}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
  filtered = filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(pages, Math.max(1, Number(query.page) || 1));
  const slice = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const countImages = assets.filter((asset) => asset.kind === 'image').length;
  const countDocs = assets.filter((asset) => asset.kind === 'document').length;
  const buildQuery = (overrides) => {
    const params = new URLSearchParams();
    const merged = { kind, tag, q, ...overrides };
    if (merged.kind) params.set('kind', merged.kind);
    if (merged.tag) params.set('tag', merged.tag);
    if (merged.q) params.set('q', merged.q);
    if (merged.page && Number(merged.page) > 1) params.set('page', String(merged.page));
    const string = params.toString();
    return string ? `/library?${string}` : '/library';
  };

  const cards = slice.map((asset, index) => {
    const number = (currentPage - 1) * pageSize + index + 1;
    if (asset.kind === 'image') {
      return `<a class="lib-card lib-card--image" href="/i/${esc(asset.slug)}">
        <figure class="lib-cover">${imageTag(asset)}<span class="lib-num">${pad2(number)}</span></figure>
        <div class="lib-body">
          <div class="lib-top"><span class="badge">图片</span><span>${esc(fmtFormat(asset))}</span></div>
          <h3>${esc(asset.title)}</h3>
          ${asset.summary ? `<p>${esc(asset.summary)}</p>` : ''}
          <div class="lib-meta"><span>${esc(formatDate(asset.createdAt))}</span><span>${asset.width ? `${asset.width}×${asset.height}` : ''}</span></div>
        </div>
      </a>`;
    }
    return `<a class="lib-card lib-card--doc" href="/i/${esc(asset.slug)}">
      <div class="lib-doc-top">
        <span class="lib-num">${pad2(number)}</span>
        <span class="badge">${esc(fmtFormat(asset))}</span>
      </div>
      <h3>${esc(asset.title)}</h3>
      ${asset.summary ? `<p>${esc(asset.summary)}</p>` : ''}
      <div class="lib-doc-lines" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="lib-meta">
        <span>${asset.doc?.chars ? `${asset.doc.chars} 字` : '文档'}</span>
        <span>${esc(formatDate(asset.createdAt))}</span>
        <span class="lib-arrow">${icon('arrowUpRight')}</span>
      </div>
    </a>`;
  }).join('');

  const pagination = pages > 1
    ? `<nav class="pagination" aria-label="分页">
        ${currentPage > 1 ? `<a class="page-btn" href="${buildQuery({ page: currentPage - 1 })}">${icon('arrow')} 上一页</a>` : '<span class="page-btn is-disabled">上一页</span>'}
        <span class="page-count">${currentPage} / ${pages}</span>
        ${currentPage < pages ? `<a class="page-btn" href="${buildQuery({ page: currentPage + 1 })}">下一页 ${icon('arrow')}</a>` : '<span class="page-btn is-disabled">下一页</span>'}
      </nav>`
    : '';

  return shell({
    site,
    user,
    title: `图文库 · ${site.name}`,
    description: `浏览 ${site.name} 的图片与文档。`,
    path: '/library',
    bodyClass: 'page-library',
    content: `<main class="library">
      <section class="lib-head">
        <div class="wrap">
          <p class="kicker"><span class="kicker-dot"></span>ARCHIVE · ${total} 件内容</p>
          <h1 class="page-title">图文库</h1>
          <p class="page-lead">图片、文档与数据表都在这里。按类型或标签筛选，或直接搜索正文。</p>
          <form class="lib-search" action="/library" method="get" role="search">
            ${kind ? `<input type="hidden" name="kind" value="${esc(kind)}" />` : ''}
            ${tag ? `<input type="hidden" name="tag" value="${esc(tag)}" />` : ''}
            <span class="lib-search-icon">${icon('search')}</span>
            <input type="search" name="q" value="${esc(q)}" placeholder="搜索标题、摘要、标签或正文…" aria-label="搜索图文" />
            <button class="btn btn-ink btn-sm" type="submit">搜索</button>
          </form>
          <div class="lib-filters">
            <a class="chip${!kind ? ' is-active' : ''}" href="${buildQuery({ kind: '', page: 1 })}">全部 <span>${assets.length}</span></a>
            <a class="chip${kind === 'image' ? ' is-active' : ''}" href="${buildQuery({ kind: 'image', page: 1 })}">图片 <span>${countImages}</span></a>
            <a class="chip${kind === 'document' ? ' is-active' : ''}" href="${buildQuery({ kind: 'document', page: 1 })}">文档 <span>${countDocs}</span></a>
            ${topTags.length ? `<span class="chip-sep"></span>${topTags.map(([name, count]) => `<a class="chip chip--tag${tag === name ? ' is-active' : ''}" href="${buildQuery({ tag: tag === name ? '' : name, page: 1 })}">#${esc(name)} <span>${count}</span></a>`).join('')}` : ''}
          </div>
          ${tag || q ? `<p class="lib-result">筛选：${tag ? `标签 “${esc(tag)}”` : ''}${tag && q ? ' + ' : ''}${q ? `关键词 “${esc(q)}”` : ''} · ${total} 条结果 <a href="/library">清除</a></p>` : ''}
        </div>
      </section>
      <section class="wrap lib-grid-section">
        ${slice.length ? `<div class="lib-grid">${cards}</div>` : `<div class="empty-card"><h2>没有匹配的内容</h2><p>换一个关键词或标签试试。</p><a class="btn btn-line" href="/library">清空筛选</a></div>`}
        ${pagination}
      </section>
    </main>`,
  });
}

// ---------------------------------------------------------------------------
// 版本记录 / 登录 / 错误页
// ---------------------------------------------------------------------------

export function renderChangelog({ site, user }) {
  const releases = site.releases || [];
  return shell({
    site,
    user,
    title: `版本记录 · ${site.name}`,
    description: `${site.name} 的版本与改版记录。`,
    path: '/changelog',
    bodyClass: 'page-changelog',
    content: `<main class="simple-page">
      <div class="wrap narrow">
        <header class="page-head">
          <p class="kicker"><span class="kicker-dot"></span>VERSIONS · 版本记录</p>
          <h1 class="page-title">每一版，都留个记号</h1>
          <p class="page-lead">站点名称、版本名称与主题都可以在后台修改；这里记录每次改版的说明。</p>
        </header>
        <ol class="release-list">
          ${releases.map((release) => `<li class="release${release.current ? ' is-current' : ''}">
            <div class="release-head">
              <span class="release-version">${esc(release.name)}</span>
              ${release.codename ? `<span class="release-codename">${esc(release.codename)}</span>` : ''}
              ${release.current ? '<span class="badge badge-accent">当前版本</span>' : ''}
              <time>${esc(formatDate(release.releasedAt))}</time>
            </div>
            ${release.notes ? `<div class="release-notes">${release.notes.split('\n').filter(Boolean).map((line) => `<p>${esc(line)}</p>`).join('')}</div>` : '<p class="release-notes muted">这个版本没有留下说明。</p>'}
          </li>`).join('')}
        </ol>
        <p class="changelog-foot">${APP_NAME} v${APP_VERSION} · 以 MIT 协议开源</p>
      </div>
    </main>`,
  });
}

export function renderLogin({ site, next = '/admin' }) {
  const release = currentRelease(site);
  return `${head({ site, title: `登录 · ${site.name}`, description: '登录内容管理后台。', path: '/login' })}
<main class="login-page">
  <section class="login-art">
    <div class="login-art-top">
      <a class="brand brand--light" href="/">${brandMark(site)}<span class="brand-text"><strong>${esc(site.name)}</strong><small>${esc(release ? releaseLabel(release) : '')}</small></span></a>
    </div>
    <div class="login-art-copy">
      <p class="kicker kicker--light"><span class="kicker-dot"></span>EDITORIAL DESK</p>
      <h1>${esc(site.tagline)}</h1>
      <p>${esc(site.description)}</p>
    </div>
    <div class="login-art-foot">
      <span>${APP_NAME} · 开源图文刊物</span>
      <span>${new Date().getFullYear()}</span>
    </div>
  </section>
  <section class="login-panel">
    <div class="login-box">
      <a class="login-back" href="/">${icon('arrow')} 返回首页</a>
      <p class="sec-index">SIGN IN / 登录</p>
      <h2>进入编辑室</h2>
      <p class="login-lead">使用账号密码登录，管理内容、排版与权限。</p>
      <form class="login-form" data-login-form data-next="${esc(safeUrl(next))}">
        <label class="field">
          <span>账号</span>
          <input type="text" name="username" autocomplete="username" required autofocus placeholder="用户名" />
        </label>
        <label class="field">
          <span>密码</span>
          <input type="password" name="password" autocomplete="current-password" required placeholder="至少 8 位" />
        </label>
        <p class="form-error" data-login-error hidden></p>
        <button class="btn btn-ink btn-block" type="submit">登录 <span data-login-label></span></button>
      </form>
      <p class="login-foot">没有账号？请联系管理员在「用户与权限」中开通。</p>
    </div>
  </section>
</main>
<script src="/site.js" defer></script>
</body>
</html>`;
}

export function renderNotFound({ site, user }) {
  return shell({
    site,
    user,
    title: `页面不存在 · ${site.name}`,
    description: '页面不存在。',
    path: '/404',
    bodyClass: 'page-error',
    content: `<main class="error-page">
      <div class="wrap error-inner">
        <p class="error-code">404</p>
        <h1>这一页，没有被排进刊物里</h1>
        <p>链接可能已经失效，或者内容已被移走。</p>
        <div class="hero-actions"><a class="btn btn-ink" href="/">回到首页</a><a class="btn btn-quiet" href="/library">浏览图文库</a></div>
      </div>
    </main>`,
  });
}

export function renderMaintenance({ site }) {
  return `${head({ site, title: `维护中 · ${site.name}`, description: site.settings.maintenanceNote, path: '/' })}
<main class="maintenance">
  <div class="maint-card">
    ${brandMark(site)}
    <p class="sec-index">MAINTENANCE / 维护中</p>
    <h1>${esc(site.name)} 正在改版</h1>
    <p>${esc(site.settings.maintenanceNote)}</p>
    <a class="btn btn-line" href="/admin">管理员登录</a>
  </div>
</main>
</body>
</html>`;
}

export function renderFavicon(site) {
  const accent = site.accent || '#b4472e';
  const text = esc(site.logoText || site.name.slice(0, 1));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="${esc(accent)}"/>
  <text x="32" y="42" text-anchor="middle" font-family="Georgia, 'Songti SC', serif" font-size="34" fill="#fffaf1">${text}</text>
</svg>`;
}

/** 给前端 /api/site 用的完整公开配置 */
export function sitePayload(site) {
  return publicSiteConfig(site);
}
