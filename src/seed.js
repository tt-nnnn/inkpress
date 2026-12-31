import fsp from 'node:fs/promises';
import path from 'node:path';
import { SEED_DIR } from './config.js';
import { addAsset, allAssets } from './assets.js';
import { getSite } from './site.js';
import { regenerateLayout } from './layout.js';
import { nowISO } from './util.js';

const ITEMS = [
  {
    file: 'cinnabar-field.jpg',
    title: '朱砂与留白',
    summary: '一块朱砂色的圆形，停在米色纸面偏右的位置；其余全部留白。',
    tags: ['构成', '封面', '留白'],
    days: 19,
    featured: true,
  },
  {
    file: 'sunset-terrace.jpg',
    title: '日落台地',
    summary: '三层山脊把暮色分成三段，太阳像一枚被磨薄的印章。',
    tags: ['风景', '暮色', '暖色'],
    days: 16,
  },
  {
    file: 'arches-in-shadow.jpg',
    title: '拱与影',
    summary: '三个拱形色块站在同一道光里，影子整齐地向右偏移。',
    tags: ['建筑', '构成', '色彩'],
    days: 13,
  },
  {
    file: 'botanical-study.jpg',
    title: '植物研究',
    summary: '深绿底色上，叶片以近乎标本的方式排列，像一页没有文字的研究笔记。',
    tags: ['植物', '色彩', '研究'],
    days: 10,
  },
  {
    file: 'night-tide.jpg',
    title: '夜潮',
    summary: '月亮很低，潮水一层压着一层，把蓝色分成六个层次。',
    tags: ['海', '夜色', '风景'],
    days: 6,
  },
  {
    file: 'grid-study.jpg',
    title: '网格练习',
    summary: '把一张纸分成方格，再让几个形状彼此错开，留出呼吸的位置。',
    tags: ['平面', '构成', '练习'],
    days: 2,
  },
  {
    file: '发刊词：让图文重新有版式.md',
    title: '发刊词：让图文重新有版式',
    summary: '我们不缺内容，缺的是一个愿意替内容安排位置的地方。这是 Inkpress 的第一册。',
    tags: ['发刊词', '编辑', '排版'],
    days: 17,
  },
  {
    file: '编辑手记：自动排版是怎样工作的.md',
    title: '编辑手记：自动排版是怎样工作的',
    summary: '从一张图片的宽高比，到一篇文章的目录，Inkpress 如何在几毫秒内把素材排成一册。',
    tags: ['自动排版', '技术', '编辑手记'],
    days: 11,
  },
  {
    file: '图片比例备忘.txt',
    title: '关于图片比例的一份备忘',
    summary: '竖图并排、横图通栏、方图做节奏点——一份写给编辑的排版经验。',
    tags: ['经验', '图片', '排版'],
    days: 7,
  },
  {
    file: '内部备忘：秋季选题清单.md',
    title: '内部备忘：秋季选题清单',
    summary: '仅成员可见的选题池，用来演示「成员可见」这一档权限。',
    tags: ['内部', '选题'],
    days: 8,
    visibility: 'members',
  },
  {
    file: 'Inkpress 使用手册.docx',
    title: 'Inkpress 使用手册',
    summary: '账号与权限、上传与解析、自动排版、版本管理——一份完整的后台使用说明。',
    tags: ['手册', 'Word', '权限'],
    days: 4,
  },
  {
    file: '草稿：下一期的三个方向.md',
    title: '草稿：下一期的三个方向',
    summary: '尚未发布，只在后台内容库与预览中可见。用来演示草稿与发布流程。',
    tags: ['草稿', '选题'],
    days: 3,
    published: false,
  },
  {
    file: '秋季图文统计.csv',
    title: '2026 秋季图文统计',
    summary: '按栏目汇总的图片、文档、字数与更新日期，用来演示 CSV 自动出表。',
    tags: ['数据', '统计', 'CSV'],
    days: 1,
  },
];

/**
 * 首次启动写入演示内容：6 幅图、5 篇公开文档、1 篇成员文档、1 篇草稿、1 份 CSV。
 */
export async function seedDemo(store) {
  const editor = { id: 'u_seed_editor', username: 'editor', displayName: '编辑部' };
  const created = [];

  for (const item of ITEMS) {
    const buffer = await fsp.readFile(path.join(SEED_DIR, item.file));
    const asset = await addAsset({
      store,
      buffer,
      filename: item.file,
      fields: {
        title: item.title,
        summary: item.summary,
        tags: item.tags.join(','),
        visibility: item.visibility || 'public',
        published: item.published === false ? 'false' : 'true',
      },
      user: editor,
    });
    created.push({ asset, item });
  }

  const db = store.load('assets', () => ({ assets: [] }));
  for (const { asset, item } of created) {
    const record = db.assets.find((entry) => entry.id === asset.id);
    if (!record) continue;
    const when = new Date(Date.now() - item.days * 24 * 60 * 60 * 1000).toISOString();
    record.createdAt = when;
    record.updatedAt = when;
    record.featured = Boolean(item.featured);
    record.uploadedByName = '编辑部';
  }
  store.set('assets', db);

  const site = getSite(store);
  site.releases[0].notes = '发布第一册：六幅图像、五篇文档、一份数据表；自动排版、账号权限与后台改版能力全部就位。';
  site.footer.text = '一本会自己排版的小刊物。图片与文档在这里相遇，然后被编成一册。';
  site.updatedAt = nowISO();
  site.updatedBy = 'seed';
  regenerateLayout(site, allAssets(store));
  store.set('site', site);
  await store.flushAll();
}
