import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * 零依赖测试入口：在同一个进程里加载所有 test/*.test.js。
 * 避免 node --test 默认按文件派生子进程（在受限环境中可能被拒绝）。
 */
const dir = path.join(process.cwd(), 'test');
const files = fs.readdirSync(dir).filter((file) => file.endsWith('.test.js')).sort();

if (!files.length) {
  console.error('没有找到测试文件');
  process.exit(1);
}

for (const file of files) {
  await import(pathToFileURL(path.join(dir, file)).href);
}
