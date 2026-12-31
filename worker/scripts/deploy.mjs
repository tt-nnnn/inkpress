import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const token = process.env.CF_TOKEN;
const accountId = process.env.CF_ACCOUNT_ID;
const d1Id = process.env.CF_D1_ID;
const kvId = process.env.CF_KV_ID;
const scriptName = process.env.CF_WORKER_NAME || 'inkpress';

if (!token || !accountId || !d1Id || !kvId) {
  console.error('需要 CF_TOKEN / CF_ACCOUNT_ID / CF_D1_ID / CF_KV_ID');
  process.exit(1);
}

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const publicDir = path.join(root, 'public');
const srcDir = path.join(root, 'worker', 'src');
const apiBase = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;

async function listFiles(dir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(path.join(dir, entry.name), rel));
    else files.push({ abs: path.join(dir, entry.name), rel });
  }
  return files;
}

async function uploadStatic() {
  const files = await listFiles(publicDir);
  console.log(`static files: ${files.length}`);
  for (const file of files) {
    const key = `static/${file.rel}`;
    const bytes = await fs.readFile(file.abs);
    const res = await fetch(`${apiBase}/storage/kv/namespaces/${kvId}/values/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      body: bytes,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`KV ${key} -> ${res.status} ${text.slice(0, 200)}`);
    }
    console.log('  static:', key);
  }
}

async function deployWorker() {
  const files = await listFiles(srcDir);
  const modules = files.filter((file) => file.rel.endsWith('.js'));
  const metadata = {
    main_module: 'index.js',
    compatibility_date: '2026-11-01',
    bindings: [
      { type: 'd1', name: 'DB', id: d1Id },
      { type: 'kv_namespace', name: 'FILES', namespace_id: kvId },
    ],
  };
  const form = new FormData();
  form.append('metadata', JSON.stringify(metadata));
  for (const file of modules) {
    const content = await fs.readFile(file.abs);
    form.append(file.rel, new Blob([content], { type: 'application/javascript+module' }), file.rel);
  }
  const res = await fetch(`${apiBase}/workers/scripts/${scriptName}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Worker deploy -> ${res.status} ${text.slice(0, 1000)}`);
  console.log('worker deployed:', text.slice(0, 300));
}

async function enableSubdomain() {
  const res = await fetch(`${apiBase}/workers/scripts/${scriptName}/subdomain`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true, previews_enabled: false }),
  });
  const text = await res.text();
  if (!res.ok) console.warn('subdomain:', res.status, text.slice(0, 300));
  else console.log('subdomain enabled');
}

await uploadStatic();
await deployWorker();
await enableSubdomain();

const sub = await fetch(`${apiBase}/workers/subdomain`, { headers: { authorization: `Bearer ${token}` } });
const subData = await sub.json();
const subdomain = subData?.result?.subdomain;
console.log(`\nURL: https://${scriptName}.${subdomain || 'YOUR_SUBDOMAIN'}.workers.dev`);
