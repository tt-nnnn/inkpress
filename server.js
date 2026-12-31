import { createApp } from './src/app.js';
import { APP_NAME, APP_VERSION, DATA_DIR, HOST, PORT } from './src/config.js';

const { server, store } = await createApp();

server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log('');
  console.log(`  ${APP_NAME} v${APP_VERSION} · 墨间`);
  console.log(`  站点  http://${shown}:${PORT}`);
  console.log(`  后台  http://${shown}:${PORT}/admin`);
  console.log(`  数据  ${DATA_DIR}`);
  console.log('');
  const hasUsers = store.load('users', () => ({ users: [] })).users.length > 0;
  console.log(hasUsers ? '  已有账号，可直接登录后台。' : '  首次访问后台会引导创建管理员账号。');
  console.log('');
});

server.on('error', (err) => {
  console.error(`[server] 启动失败：${err.message}`);
  process.exitCode = 1;
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n[server] 收到 ${signal}，正在保存数据…`);
  server.close();
  try {
    await store.flushAll();
  } catch (err) {
    console.error('[server] 数据落盘失败：', err);
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
