import { clamp, pick, nowISO } from './util.js';
import { APP_VERSION } from './config.js';

export const TEMPLATES = [
  { key: 'magazine', name: '杂志', description: '大图开篇，主文与图集交错，适合综合刊物', glyph: 'M' },
  { key: 'gallery', name: '画廊', description: '图像优先，留白克制，适合作品集与影集', glyph: 'G' },
  { key: 'journal', name: '内刊', description: '文字优先，目录式阅读，适合简报与长文', glyph: 'J' },
  { key: 'showcase', name: '展陈', description: '整屏视觉与大幅拼贴，适合发布页', glyph: 'S' },
];

export const DENSITIES = ['airy', 'normal', 'compact'];
export const THEMES = ['auto', 'light', 'dark'];
export const FONT_PAIRS = ['serif', 'sans', 'mono'];

export const BLOCK_TYPES = [
  { type: 'hero', name: '刊头', hint: '站点标语 + 主视觉' },
  { type: 'mosaic', name: '图集', hint: '按图片比例自动拼贴' },
  { type: 'feature', name: '主文', hint: '自动选取篇幅最长的文档' },
  { type: 'documents', name: '文档', hint: '文档卡片或列表' },
  { type: 'dataset', name: '数据表', hint: 'CSV 表格预览' },
  { type: 'stats', name: '统计', hint: '图片 / 文档 / 字数' },
  { type: 'timeline', name: '时间线', hint: '最近更新' },
  { type: 'cta', name: '引导', hint: '一段收尾文案与按钮' },
];

export function defaultSite() {
  const createdAt = nowISO();
  return {
    name: '墨间 Inkpress',
    tagline: '把图片与文档，排成一册会呼吸的刊物。',
    description: '上传图片、文档与数据表，Inkpress 会自动读取内容结构并完成排版。登录后可在后台修改站名、版本名称、主题与布局。',
    logoText: '墨',
    accent: '#b4472e',
    theme: 'auto',
    font: 'serif',
    radius: 14,
    density: 'normal',
    layout: {
      template: 'magazine',
      mode: 'auto',
      columns: 3,
      blocks: [],
      generatedAt: null,
    },
    nav: [
      { label: '首页', href: '/' },
      { label: '图文库', href: '/library' },
      { label: '版本', href: '/changelog' },
    ],
    footer: {
      text: '以开源的方式，安放每一份图文。',
      links: [],
    },
    customCss: '',
    settings: {
      maxUploadMB: 40,
      autoLayout: true,
      maintenance: false,
      maintenanceNote: '站点正在改版，稍后回来。',
      showVersion: true,
    },
    releases: [
      {
        id: 'rel_initial',
        name: `v${APP_VERSION}`,
        codename: '创刊号',
        notes: '完成图文上传、自动排版、账号权限与后台改版能力。',
        releasedAt: createdAt,
        createdAt,
        current: true,
      },
    ],
    createdAt,
    updatedAt: createdAt,
    updatedBy: '',
  };
}

export function currentRelease(site) {
  const releases = site.releases || [];
  return releases.find((release) => release.current) || releases[0] || null;
}

export function layoutTemplates() {
  return TEMPLATES;
}

/** 兼容旧配置 / 防御非法值 */
export function normalizeSite(site) {
  const defaults = defaultSite();
  const out = site && typeof site === 'object' ? site : defaults;
  for (const key of ['name', 'tagline', 'description', 'logoText', 'customCss']) {
    if (typeof out[key] !== 'string') out[key] = defaults[key];
  }
  out.name = out.name.slice(0, 60) || defaults.name;
  out.tagline = out.tagline.slice(0, 120);
  out.description = out.description.slice(0, 400);
  out.logoText = out.logoText.slice(0, 4) || out.name.slice(0, 1);
  if (!/^#[0-9a-fA-F]{6}$/.test(out.accent || '')) out.accent = defaults.accent;
  out.theme = pick(out.theme, THEMES, 'auto');
  out.font = pick(out.font, FONT_PAIRS, 'serif');
  out.radius = clamp(out.radius, 0, 28);
  out.density = pick(out.density, DENSITIES, 'normal');
  out.customCss = out.customCss.slice(0, 20000);

  out.layout = out.layout && typeof out.layout === 'object' ? out.layout : {};
  out.layout.template = pick(out.layout.template, TEMPLATES.map((t) => t.key), 'magazine');
  out.layout.mode = pick(out.layout.mode, ['auto', 'manual'], 'auto');
  out.layout.columns = clamp(out.layout.columns, 2, 4);
  out.layout.blocks = Array.isArray(out.layout.blocks) ? out.layout.blocks.filter((b) => b && typeof b === 'object' && typeof b.type === 'string') : [];

  out.nav = Array.isArray(out.nav) ? out.nav.slice(0, 8).map((item) => ({
    label: String(item?.label || '').slice(0, 20),
    href: String(item?.href || '/').slice(0, 200),
  })).filter((item) => item.label) : defaults.nav;

  out.footer = out.footer && typeof out.footer === 'object' ? out.footer : {};
  out.footer.text = String(out.footer.text || '').slice(0, 200);
  out.footer.links = Array.isArray(out.footer.links)
    ? out.footer.links.slice(0, 6).map((link) => ({
        label: String(link?.label || '').slice(0, 20),
        href: String(link?.href || '/').slice(0, 300),
      })).filter((link) => link.label)
    : [];

  out.settings = out.settings && typeof out.settings === 'object' ? out.settings : {};
  out.settings.maxUploadMB = clamp(out.settings.maxUploadMB, 1, 100);
  out.settings.autoLayout = out.settings.autoLayout !== false;
  out.settings.maintenance = out.settings.maintenance === true;
  out.settings.maintenanceNote = String(out.settings.maintenanceNote || defaults.settings.maintenanceNote).slice(0, 200);
  out.settings.showVersion = out.settings.showVersion !== false;

  if (!Array.isArray(out.releases) || !out.releases.length) {
    out.releases = [
      {
        id: 'rel_initial',
        name: `v${APP_VERSION}`,
        codename: '创刊号',
        notes: '',
        releasedAt: nowISO(),
        createdAt: nowISO(),
        current: true,
      },
    ];
  }
  out.releases = out.releases.slice(0, 50).map((release, index) => ({
    id: String(release.id || `rel_${index}`),
    name: String(release.name || `v${APP_VERSION}`).slice(0, 40),
    codename: String(release.codename || '').slice(0, 40),
    notes: String(release.notes || '').slice(0, 1500),
    releasedAt: release.releasedAt || nowISO(),
    createdAt: release.createdAt || nowISO(),
    current: Boolean(release.current),
  }));
  if (!out.releases.some((release) => release.current)) out.releases[0].current = true;
  let seenCurrent = false;
  for (const release of out.releases) {
    if (release.current && seenCurrent) release.current = false;
    if (release.current) seenCurrent = true;
  }

  return out;
}

export function getSite(store) {
  const site = normalizeSite(store.load('site', defaultSite));
  return site;
}

export function releaseLabel(release) {
  if (!release) return '';
  return release.codename ? `${release.name} · ${release.codename}` : release.name;
}

/** 给公开接口的精简配置 */
export function publicSiteConfig(site) {
  return {
    name: site.name,
    tagline: site.tagline,
    description: site.description,
    logoText: site.logoText,
    accent: site.accent,
    theme: site.theme,
    font: site.font,
    radius: site.radius,
    density: site.density,
    nav: site.nav,
    footer: site.footer,
    release: currentRelease(site),
    releases: site.releases.map((release) => ({ ...release })),
    settings: {
      maxUploadMB: site.settings.maxUploadMB,
      maintenance: site.settings.maintenance,
      showVersion: site.settings.showVersion,
    },
    layout: site.layout,
    updatedAt: site.updatedAt,
  };
}
