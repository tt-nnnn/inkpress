# Inkpress on Cloudflare Workers

这是 Inkpress 的 Cloudflare Worker 版本：**Worker + D1 + KV + Static Assets**，不依赖 Node 常驻进程，也不需要 R2。

- 页面：复用主项目的服务端渲染模板；
- 数据：D1（用户、素材元数据、站点配置、会话、审计）；
- 文件：KV（`file/<sha>.<ext>`，单文件上限 20MB）；
- 静态资源：`public/` 由 Wrangler 作为 Workers Static Assets 上传（也兼容旧的 KV 静态资源回退）；
- 密码：Web Crypto PBKDF2（Worker 不支持 Node scrypt，旧密码无法迁移）。

## 从 GitHub 部署（推荐）

> ⚠️ **不要使用 Workers 控制台的「Upload / 上传项目」**：它不支持带 `wrangler.toml`、需要构建与绑定的项目。请用 Connect to Git、GitHub Actions，或本地 `wrangler deploy`。

仓库根目录的 `wrangler.toml` 已配置 D1/KV 绑定和 Static Assets。

1. 把仓库推到 GitHub。
2. 在 Cloudflare 控制台进入 **Workers & Pages → Create → Worker → Connect to Git**，选择该仓库（不是 Upload）。
3. 构建命令填 `npm install`，部署命令填：

```bash
npm run cf:release
```

`cf:release` 会先执行 D1 schema（幂等），再运行 `wrangler deploy`，Wrangler 会自动上传 `public/` 下的静态资源。

也可以改用 GitHub Actions：在仓库 Settings → Secrets 添加 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID`，工作流 `.github/workflows/deploy.yml` 会在 push 到 `main` 时自动部署。

### 新账号首次部署

如果 D1/KV 不是当前账号里的资源，先在 Cloudflare 创建：

```bash
wrangler d1 create inkpress
wrangler kv namespace create FILES
```

把返回的 `database_id` 和 `id` 写进 `wrangler.toml`，再推送。

## 命令行部署

```bash
export CLOUDFLARE_API_TOKEN=...
export CLOUDFLARE_ACCOUNT_ID=...
npm install
npm run cf:release
```

默认地址：

```text
https://<worker-name>.<account-subdomain>.workers.dev
```

## 同步本地站点数据（可选）

Worker 的 D1 是独立数据库。需要把本地 `data/` 的站点与素材同步过去时：

```bash
INKPRESS_ADMIN_PASSWORD='你的管理员密码' node worker/scripts/seed-d1.mjs
```

> `seed-d1.mjs` 会读取本地 `data/site.json`、`data/assets.json`、`data/users.json` 和 `data/uploads/`，并以本地第一个管理员为模板创建 Worker 端管理员。旧账号的 scrypt 密码无法在 Worker 中验证，需要重新设置密码。

## 自定义域名

Cloudflare 的 **Workers 自定义域名要求域名和 Worker 在同一个 Cloudflare 账号**。如果 `dotlo.org` 在另一个账号：

1. 把 `dotlo.org` 的 zone 移到 Worker 所在账号；或
2. 在拥有 `dotlo.org` 的账号里创建新的 Worker、D1、KV，重新部署。

拥有 zone 的 API Token 需要：

- `Zone → Zone → Read`
- `Zone → DNS → Edit`
- `Zone → Workers Routes → Edit`
- 以及 Worker 所在账号的 `Workers Scripts → Edit`

配置好后在 Workers & Pages → Inkpress → Settings → Domains & Routes 添加 `ttnnnn.dotlo.org`，或使用：

```bash
CF_ZONE_ID=... node worker/scripts/bind-domain.mjs
```

## 本地测试

```bash
node worker/scripts/local-render-test.mjs   # 渲染/解析/密码哈希
node worker/scripts/local-api-test.mjs      # 内存 SQLite + KV/Assets 模拟完整 API
```

## 已知限制

- KV 单值上限 25MB，因此上传限制为 20MB。
- 会话与限流状态在 D1 / 单 isolate 内存中；多节点登录限流不共享。
- 未启用 R2；如果文件量变大，建议切换到 R2。
- Workers Free 的 CPU 额度有限，大 DOCX 解析可能接近限制；生产建议 Workers Paid。
- 旧站点的 scrypt 密码无法直接迁移；账号需要重置密码或重新创建。
- GitHub Pages 不能运行这个 Node/Worker 后端；请使用 Cloudflare Workers 或 VPS。
