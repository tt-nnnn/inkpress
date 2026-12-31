import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '../src/config.js';
import { hashPassword } from '../src/auth.js';

const [, , username, password] = process.argv;

if (!username || !password) {
  console.log('用法：node scripts/reset-password.mjs <用户名> <新密码>');
  console.log('示例：node scripts/reset-password.mjs admin "新的强密码"');
  process.exit(1);
}
if (password.length < 8) {
  console.error('密码至少需要 8 个字符');
  process.exit(1);
}

const usersFile = path.join(DATA_DIR, 'users.json');
let db;
try {
  db = JSON.parse(await fs.readFile(usersFile, 'utf8'));
} catch (err) {
  console.error(`读取用户文件失败：${usersFile}`);
  console.error(err.message);
  process.exit(1);
}

const user = (db.users || []).find((item) => item.username.toLowerCase() === String(username).toLowerCase());
if (!user) {
  console.error(`没有找到用户：${username}`);
  console.error(`现有账号：${(db.users || []).map((item) => item.username).join('、') || '（无）'}`);
  process.exit(1);
}

user.passwordHash = await hashPassword(password);
user.disabled = false;
user.updatedAt = new Date().toISOString();
await fs.writeFile(usersFile, `${JSON.stringify(db, null, 2)}\n`, 'utf8');

// 让该账号的所有登录会话立即失效
try {
  const sessionsFile = path.join(DATA_DIR, 'sessions.json');
  const sessions = JSON.parse(await fs.readFile(sessionsFile, 'utf8'));
  for (const [id, session] of Object.entries(sessions.sessions || {})) {
    if (session.userId === user.id) delete sessions.sessions[id];
  }
  await fs.writeFile(sessionsFile, `${JSON.stringify(sessions, null, 2)}\n`, 'utf8');
} catch { /* 没有会话文件也可以 */ }

console.log(`已重置 ${user.username} 的密码，并恢复该账号为可用状态。`);
console.log('如果服务正在运行，请先停止再执行本脚本；完成后重新启动服务。');
