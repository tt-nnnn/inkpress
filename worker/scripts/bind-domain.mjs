/**
 * 绑定 Workers 自定义域名（域名必须与 Worker 在同一 Cloudflare 账号）。
 * 需要：CF_TOKEN（Workers Scripts Edit + zone DNS/Workers Routes）
 *       CF_ACCOUNT_ID、CF_ZONE_ID
 */
const token = process.env.CF_TOKEN;
const accountId = process.env.CF_ACCOUNT_ID;
const zoneId = process.env.CF_ZONE_ID;
const hostname = process.env.CF_HOSTNAME || 'ttnnnn.dotlo.org';
const service = process.env.CF_WORKER_NAME || 'inkpress';
const environment = process.env.CF_ENVIRONMENT || 'production';

if (!token || !accountId || !zoneId) {
  console.error('需要 CF_TOKEN / CF_ACCOUNT_ID / CF_ZONE_ID');
  process.exit(1);
}

const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/domains`, {
  method: 'PUT',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ zone_id: zoneId, hostname, service, environment }),
});
const text = await res.text();
console.log(res.status, text);
if (!res.ok) process.exitCode = 1;
