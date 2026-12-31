/** 本地渲染/解析自测：不访问 Cloudflare，只验证 Worker 复用的纯模块。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderChangelog, renderFavicon, renderHome, renderItem, renderLibrary, renderLogin,
} from '../src/pages.js';
import { extractDocument } from '../src/docparse.js';
import { detectUpload } from '../src/upload.js';
import { hashPassword, verifyPassword } from '../src/auth.js';

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const dataDir = path.join(root, 'data');
const seedDir = path.join(root, 'seed');

const site = JSON.parse(await fs.readFile(path.join(dataDir, 'site.json'), 'utf8'));
const assets = JSON.parse(await fs.readFile(path.join(dataDir, 'assets.json'), 'utf8')).assets;

const home = renderHome({ site, assets, user: null });
const doc = assets.find((asset) => asset.kind === 'document');
const item = renderItem({ site, asset: doc, assets, user: null, canRead: true });
const library = renderLibrary({ site, assets, user: null, query: {} });
const changelog = renderChangelog({ site, user: null });
const login = renderLogin({ site, next: '/admin' });
const favicon = renderFavicon(site);

console.log('home:', home.length, home.includes('hero-title'), home.includes(site.name));
console.log('item:', item.length, item.includes('prose'));
console.log('library:', library.length, library.includes('lib-card'));
console.log('changelog:', changelog.length, changelog.includes('release'));
console.log('login:', login.length, login.includes('data-login-form'));
console.log('favicon:', favicon.slice(0, 60));

const md = await fs.readFile(path.join(seedDir, '编辑手记：自动排版是怎样工作的.md'));
const mdDoc = extractDocument({ ext: 'md', buffer: new Uint8Array(md) });
console.log('markdown:', mdDoc.headings.length, mdDoc.html.includes('<h2'));

const docx = await fs.readFile(path.join(seedDir, 'Inkpress 使用手册.docx'));
const docxDoc = extractDocument({ ext: 'docx', buffer: new Uint8Array(docx) });
console.log('docx:', docxDoc.headings.length, docxDoc.html.includes('账号与权限'));

const pdf = Buffer.from('%PDF-1.7 test');
const pdfDoc = extractDocument({ ext: 'pdf', buffer: new Uint8Array(pdf) });
console.log('pdf:', pdfDoc.format);

const image = await fs.readFile(path.join(seedDir, 'sunset-terrace.jpg'));
const detected = detectUpload(new Uint8Array(image), 'sunset-terrace.jpg');
console.log('image:', detected.kind, detected.width, detected.height);

const hash = await hashPassword('Inkpress@2026');
console.log('pbkdf2:', hash.split('$')[0], await verifyPassword('Inkpress@2026', hash), await verifyPassword('wrong', hash));
