import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** 项目根目录 */
export const ROOT = path.resolve(here, '..');
/** 运行期数据（用户/素材/站点配置/上传文件），已加入 .gitignore */
export const DATA_DIR = process.env.INKPRESS_DATA
  ? path.resolve(process.env.INKPRESS_DATA)
  : path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const SEED_DIR = path.join(ROOT, 'seed');

export const PORT = Number(process.env.PORT || 8787);
export const HOST = process.env.HOST || '0.0.0.0';

export const SESSION_COOKIE = 'ink_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 天
export const SESSION_TTL_DAYS = 7;

/** JSON 请求体上限 */
export const JSON_LIMIT = 2 * 1024 * 1024;
/** 单次上传的硬上限（站点设置里的 maxUploadMB 会被夹在 1 与该值之间） */
export const UPLOAD_HARD_LIMIT = 200 * 1024 * 1024;

export const APP_NAME = 'Inkpress';
export const APP_VERSION = '1.0.0';
export const REPO_URL = 'https://github.com/inkpress/inkpress';

export const IS_PROD = process.env.NODE_ENV === 'production';
export const COOKIE_SECURE = process.env.INKPRESS_SECURE_COOKIE === '1';

/** 首次启动时是否写入演示内容 */
export const SEED_DEMO = process.env.INKPRESS_SEED !== '0';

export function ensureDirs(fs) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
