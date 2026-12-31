import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * 极简 JSON 文档存储：
 * - 启动后整库读入内存，读操作同步、零等待；
 * - 写操作先落内存，再按顺序原子写盘（tmp + rename）；
 * - 数据结构小（用户/素材/站点配置），无需数据库即可单机自托管。
 */
export class JsonStore {
  constructor(dir) {
    this.dir = dir;
    this.data = new Map();
    this.queues = new Map();
    this.lastError = null;
    fs.mkdirSync(dir, { recursive: true });
  }

  #file(name) {
    return path.join(this.dir, `${name}.json`);
  }

  /** 同步读取一份文档；不存在时用 fallback 并立即落盘 */
  load(name, fallback) {
    if (this.data.has(name)) return this.data.get(name);
    let value;
    let existed = false;
    try {
      const raw = fs.readFileSync(this.#file(name), 'utf8');
      value = JSON.parse(raw);
      existed = true;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        this.lastError = err;
        console.error(`[store] 读取 ${name}.json 失败，使用默认值：`, err.message);
        try {
          fs.renameSync(this.#file(name), this.#file(`${name}.corrupt-${Date.now()}`));
        } catch { /* 忽略备份失败 */ }
      }
      value = typeof fallback === 'function' ? fallback() : fallback;
    }
    this.data.set(name, value);
    if (!existed) this.#schedule(name);
    return value;
  }

  /** 直接替换整份文档 */
  set(name, value) {
    this.data.set(name, value);
    this.#schedule(name);
  }

  /** 原地修改并落盘，返回 mutator 的返回值 */
  update(name, fallback, mutator) {
    const value = this.load(name, fallback);
    const result = mutator(value);
    this.#schedule(name);
    return result;
  }

  snapshot(name) {
    const value = this.data.get(name);
    return value === undefined ? undefined : structuredClone(value);
  }

  #schedule(name) {
    const previous = this.queues.get(name) ?? Promise.resolve();
    const next = previous
      .catch(() => {})
      .then(() => this.#flushOne(name));
    this.queues.set(name, next);
    return next;
  }

  async #flushOne(name) {
    const value = this.data.get(name);
    if (value === undefined) return;
    const file = this.#file(name);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    const payload = `${JSON.stringify(value, null, 2)}\n`;
    await fsp.writeFile(tmp, payload, 'utf8');
    await fsp.rename(tmp, file);
  }

  /** 等待某份文档写盘完成（测试/关停时使用） */
  async flush(name) {
    await (this.queues.get(name) ?? Promise.resolve());
  }

  async flushAll() {
    await Promise.all([...this.queues.keys()].map((name) => this.flush(name)));
  }
}
