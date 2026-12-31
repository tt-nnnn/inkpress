import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.CF_TOKEN;
const accountId = process.env.CF_ACCOUNT_ID;
const dbId = process.env.CF_D1_ID;

if (!token || !accountId || !dbId) {
  console.error('需要 CF_TOKEN / CF_ACCOUNT_ID / CF_D1_ID');
  process.exit(1);
}

const schema = await fs.readFile(new URL('../schema.sql', import.meta.url), 'utf8');
const statements = schema.split(';').map((item) => item.trim()).filter(Boolean);

for (const sql of statements) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${dbId}/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ sql }),
  });
  const data = await res.json();
  if (!res.ok || data.success === false) {
    console.error('FAILED:', sql.split('\n')[0], res.status, JSON.stringify(data.errors));
    process.exit(1);
  }
  console.log('ok:', sql.split('\n')[0].slice(0, 70));
}

const check = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${dbId}/query`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ sql: "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" }),
});
const json = await check.json();
console.log('tables:', json.result?.[0]?.results?.map((row) => row.name).join(', '));
