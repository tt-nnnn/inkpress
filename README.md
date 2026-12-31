# Inkpress · 墨间

<p>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f6f4e?style=flat-square"></a>
  <img alt="Node.js >= 20" src="https://img.shields.io/badge/Node.js-%E2%89%A520-3c873a?style=flat-square">
  <img alt="Runtime dependencies: 0" src="https://img.shields.io/badge/runtime%20dependencies-0-2f6f4e?style=flat-square">
  <img alt="Tests: 34 passing" src="https://img.shields.io/badge/tests-34%20passing-2f6f4e?style=flat-square">
  <img alt="Cloudflare Workers ready" src="https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square">
</p>

**一个开箱即用的开源图文刊物站。** 上传图片与文档，它会读取内容结构并自动排版；内置密码登录、角色权限、版本命名与可视化后台。零运行时依赖，一条命令即可自托管。

<p align="center">
  <img src="docs/screenshots/admin.png" alt="Inkpress 后台登录页" width="90%">
</p>

```
上传图片 / Markdown / Word / CSV / PDF
        │
        ├─ 读取宽高、标题、表格与正文
        ├─ 按比例拼图集、选主文、生成数据表
        └─ 自动生成首页版式 → 后台还能逐块调整
```

- **自动排版**：不用先选模板。图片按真实宽高比拼成整行，篇幅最长的文档自动成为主文，CSV 自动生成表格预览。
- **权限内置**：管理员 / 编辑 / 成员三种角色，外加 10 项细粒度权限；公开、成员可见、私密、草稿四级可见性。
- **后台改版**：站名、**版本名称**、版本代号、主题色、明暗模式、字体、圆角、密度、导航、页脚、自定义 CSS、版式与区块顺序，全部可视化修改。
- **安全默认**：scrypt 加盐密码、HttpOnly 会话、CSRF 与 Origin 校验、登录限流、文件头校验、Markdown 白名单渲染、审计日志。
- **零依赖**：只用 Node.js 标准库，没有 `node_modules`，没有构建步骤。

<details>
<summary>查看完整首页截图</summary>

![Inkpress 首页](docs/screenshots/home.png)

</details>

**目录** · [快速开始](#快速开始) · [功能](#功能) · [配置](#配置) · [Docker 与 Cloudflare](#docker) · [发布到 GitHub](#发布到-github) · [目录结构](#目录结构) · [开发与测试](#开发与测试) · [API](#api-摘要) · [安全](#安全说明) · [参与贡献](#参与贡献)

---

## 快速开始

要求 **Node.js ≥ 20**。克隆仓库或解压源码后，在项目根目录运行：

```bash
node server.js
# 或者
npm start
```

打开：

- 站点首页：<http://localhost:8787>
- 管理后台：<http://localhost:8787/admin>

第一次访问后台时，会引导创建管理员账号。默认会自动写入一组演示图文（6 幅图、5 篇公开文档、1 篇成员文档、1 篇草稿、1 份 CSV），方便直接看到排版效果；设置 `INKPRESS_SEED=0` 可得到空白站点。

> 如果从 Docker 启动，见下方 [Docker](#docker)。

### 本地演示数据

演示内容由 `seed/` 目录生成，首次启动时写入 `data/`。删除整个 `data/` 目录后重启，即回到“首次安装”状态（需要重新创建管理员）。

---

## 功能

### 1. 上传与解析

| 类型 | 扩展名 | 解析结果 |
| --- | --- | --- |
| 图片 | PNG / JPG / WebP / GIF / AVIF | 真实宽高、比例、上传信息 |
| Markdown | `.md` / `.markdown` | 标题层级、目录、正文 HTML、Front Matter（标题/摘要/标签） |
| Word | `.docx` | 段落、标题样式、项目符号、文档标题 |
| 纯文本 | `.txt` | 段落 |
| 数据表 | `.csv` | 分隔符识别、表头、行预览、可下载原表 |
| JSON | `.json` | 格式化预览与顶层字段 |
| HTML | `.html` / `.htm` | 去除脚本后抽取文本（不会执行上传的 HTML） |
| PDF | `.pdf` | 保留原文件，浏览器内嵌阅读 |

- 单文件默认上限 **40 MB**，可在「系统设置」调整到 1–100 MB；一次最多 10 个文件。
- 通过文件头（magic bytes）校验真实类型，扩展名与内容不一致会拒绝。
- 相同文件按 SHA-256 去重，多份记录共用同一份磁盘文件。
- 默认拒绝 SVG（可被用于 XSS）和可执行文件。

### 2. 自动排版

上传、发布、下线或删除素材后，如果处于「自动模式」，首页会自动重新组版：

1. **识别**：图片读宽高，文档读标题与正文，CSV 读表头。
2. **选主文**：标题层级多、正文长的文档优先；「推荐」素材会加分。
3. **拼图集**：把一行目标总比例设为约 4.2，依次累加图片宽高比，凑满一行换行；行内按比例分配宽度，不留空洞。
4. **组版**：按模板顺序输出刊头、主文、图集、文档、数据表、统计、时间线。
5. **留出人工口**：后台可以换模板、改栏数、开关区块、拖动排序、改区块标题；手动排序后自动排版暂停，点「重新生成」恢复。

四种版式：**杂志**（默认，主文与图集交错）、**画廊**（图像优先）、**内刊**（文档优先）、**展陈**（全幅刊头）。

### 3. 账号与权限

首次启动创建的管理员拥有全部权限。之后可在「用户与权限」中创建账号：

| 角色 | 默认权限 |
| --- | --- |
| 管理员 | 全部 10 项 |
| 编辑 | 排版、查看全部素材、上传、编辑、发布 |
| 成员 | 仅登录阅读成员可见内容 |

10 项细粒度权限：

```
site.manage      站点与版本设置
layout.manage    排版与布局
asset.moderate   查看全部素材（含草稿/私密）
asset.upload     上传素材
asset.update     编辑素材
asset.delete     删除素材
asset.publish    发布 / 下线
user.manage      用户与权限
audit.read       查看审计日志
settings.manage  系统设置
```

- 角色是权限起点，每个账号还能单独勾选「授予 / 收回」，实现自定义角色。
- 账号可停用、删除、重置密码；停用或重置会立即注销该账号的所有会话。
- 最后一个管理员不能被降级、停用或删除；不能停用/删除当前登录账号。
- 登录连续失败会按 IP 与账号分别限流（5 次锁定 1 分钟，逐级延长）。

### 4. 可见性与草稿

| 可见性 | 谁能看到 |
| --- | --- |
| 公开 | 所有人，出现在首页与图文库 |
| 成员可见 | 登录用户；未登录访问详情页会看到登录提示 |
| 私密 | 只有拥有「查看全部素材」权限的账号 |
| 草稿（未发布） | 后台可见，公开站点 404；有权限者可预览 |

文件下载同样走权限校验：匿名请求成员文件会得到 401；文档默认以附件下载，图片与 PDF 可内联预览。

### 5. 后台

| 页面 | 能做什么 |
| --- | --- |
| 概览 | 素材、存储、版本、排版状态；最近更新与审计动态 |
| 站点与版本 | 站名、标语、描述、Logo 字符、主题色、明暗、字体、密度、圆角、导航、页脚、自定义 CSS；**修改版本名称与代号**；右侧实时预览 |
| 排版布局 | 四套模板、图集栏数、区块开关与拖动排序、自动排版开关、手动模式 |
| 内容库 | 拖拽上传、进度条、搜索筛选、编辑标题/摘要/标签/可见性/推荐、发布与删除 |
| 用户与权限 | 新建账号、角色卡片、权限勾选、重置密码、停用、删除 |
| 版本记录 | 发布新版本、设为当前、编辑说明、删除历史；公开的 `/changelog` 同步更新 |
| 审计日志 | 登录、上传、编辑、发布、删除、改版等写操作留痕（最近 800 条） |
| 系统设置 | 上传上限、自动排版、维护模式、数据导出、修改自己的密码 |

**版本名称**示例：`v1.2.0` + 代号 `秋日版`，会显示在页眉、页脚和版本页。每次发布新版本会自动把旧版本归档到历史记录。

### 6. 维护模式与备份

- 开启维护模式后，公开页面返回 503 维护页；管理员与 `/login`、`/admin` 仍可访问。
- 所有数据都在 `data/`：`users.json`、`assets.json`、`site.json`、`sessions.json`、`audit.json` 与 `uploads/`。停止服务后复制整个目录即完成备份。
- 后台「系统设置」可以导出站点配置与内容清单 JSON。

---

## 配置

通过环境变量配置（也可用 `node --env-file=.env server.js` 读取 `.env`）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址；只想本机访问可设 `127.0.0.1` |
| `INKPRESS_DATA` | `./data` | 数据目录 |
| `INKPRESS_SEED` | `1` | 首次启动是否写入演示内容（`0` 关闭） |
| `INKPRESS_SECURE_COOKIE` | `0` | HTTPS 部署时设为 `1`，Cookie 加 `Secure` |
| `INKPRESS_TRUST_PROXY` | `0` | 位于可信反代后设为 `1`，限流使用 `X-Forwarded-For` |
| `NODE_ENV` | — | 设为 `production` 可减少调试输出 |

示例见 [`.env.example`](.env.example)。

### 忘记管理员密码

先**停止正在运行的服务**（脚本改的是磁盘上的 `users.json`，运行中的服务会把内存状态写回文件），再执行：

```bash
node scripts/reset-password.mjs admin "新的强密码"
```

脚本会更新密码哈希、恢复账号为可用状态，并清除该账号的所有会话。完成后重新启动服务，用新密码登录。

---

## Docker

```bash
docker compose up -d --build
```

或手动：

```bash
docker build -t inkpress .
docker run -d --name inkpress \
  -p 8787:8787 \
  -v "$PWD/data:/data" \
  -e INKPRESS_DATA=/data \
  inkpress
```

数据持久化在 `./data`。升级时替换镜像即可，数据不受影响。

### Cloudflare Worker 版

仓库内还包含一个 Serverless 实现：`worker/`（Worker + D1 + KV + Static Assets），不依赖 Node 常驻进程，部署方式与限制见 [`worker/README.md`](worker/README.md)。注意 Workers 自定义域名要求域名与 Worker 在同一个 Cloudflare 账号。

## 从 GitHub 自动部署（Cloudflare Workers）

项目根目录已经包含 `wrangler.toml`、`npm run cf:release` 和 GitHub Actions 工作流，推到 GitHub 后可以直接部署：

> ⚠️ **不要使用 Workers 控制台的「Upload / 上传项目」**。这个上传器不支持带 `wrangler.toml`、需要构建和绑定的项目，会提示“此上传程序暂不支持需要构建过程的项目”。请使用下面的 **Connect to Git**、GitHub Actions，或本地 `wrangler deploy`。

1. 在 Cloudflare 创建（或复用）D1 与 KV，把 `wrangler.toml` 里的 `database_id` / `id` 换成你的资源。
2. 把仓库推到 GitHub。
3. 任选一种：
   - **Workers Builds（Connect to Git）**：Cloudflare → Workers & Pages → Create → Worker → **Connect to Git**，选择仓库（不是 Upload）；构建命令 `npm install`，部署命令 `npm run cf:release`，根目录 `/`。
   - **GitHub Actions**：在仓库 Settings → Secrets and variables → Actions 添加 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`，push 到 `main` 即自动执行 `.github/workflows/deploy.yml`。
   - **本地 Wrangler**：`npm install` 后设置 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`，运行 `npm run cf:release`。
4. 首次访问 `https://<worker>.<subdomain>.workers.dev/admin` 创建管理员，或运行 `node worker/scripts/seed-d1.mjs` 导入本地数据。

> GitHub Pages 只能托管静态页面，不能运行这里的 Worker/Node 后端。
>
> `wrangler.toml` 中的 D1/KV ID 属于当前演示账号；换账号部署时请先创建新的 D1/KV 并更新 ID。

### 反向代理与 HTTPS

Nginx 示例：

```nginx
server {
    listen 443 ssl http2;
    server_name ink.example.com;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

同时设置 `INKPRESS_SECURE_COOKIE=1`，并只在可信代理后设置 `INKPRESS_TRUST_PROXY=1`。

---

## 发布到 GitHub

仓库已经包含 GitHub 开源仓库所需的工程文件：

| 文件 | 作用 |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 开发环境、代码约定与 PR 流程 |
| [SECURITY.md](SECURITY.md) | 漏洞私下报告流程与部署加固清单 |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | 贡献者行为准则 |
| [CHANGELOG.md](CHANGELOG.md) | 版本变更记录 |
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | Node 20/22/24 测试 + 启动检查 |
| [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | 推送到 `main` 自动部署 Cloudflare Worker |
| [.github/ISSUE_TEMPLATE](.github/ISSUE_TEMPLATE) | Bug 与功能建议模板 |
| [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) | PR 检查清单 |
| [.github/dependabot.yml](.github/dependabot.yml) | 依赖与 Actions 自动更新 |

创建空仓库、推送、设置描述与 Topics、配置 Actions Secrets、发布 `v1.0.0` 的完整步骤见 **[docs/publishing-to-github.md](docs/publishing-to-github.md)**。

> GitHub Pages 只能托管静态页面，不能运行这里的 Node / Worker 后端。GitHub 负责源码、Issue 与 CI；线上站点请部署到 Cloudflare Workers、Docker 或 VPS。

---

## 目录结构

```
inkpress/
├─ server.js                # 启动入口
├─ src/
│  ├─ app.js                # HTTP 路由、静态资源、公开页面
│  ├─ api.js                # /api 接口与权限校验
│  ├─ auth.js               # scrypt、会话、角色与权限、登录限流
│  ├─ upload.js             # multipart、类型识别、图片尺寸、落盘
│  ├─ docparse.js           # DOCX / CSV / JSON / PDF 解析
│  ├─ markdown.js           # 安全的 Markdown 渲染器
│  ├─ layout.js             # 自动排版引擎
│  ├─ pages.js              # 公开站点服务端渲染
│  ├─ site.js               # 站点配置、版本、校验
│  ├─ assets.js             # 内容库读写
│  ├─ store.js              # JSON 文档存储（原子写）
│  ├─ seed.js               # 演示内容
│  └─ ...
├─ public/
│  ├─ styles.css            # 公开站点样式
│  ├─ site.js               # 灯箱、主题、登录表单
│  └─ admin/                # 后台 SPA（原生 ES Modules）
├─ worker/                  # Cloudflare Worker + D1 + KV 版
├─ seed/                    # 演示图片与文档
├─ scripts/                 # 测试、密码重置、演示素材生成
├─ test/                    # node:test 单元测试
├─ docs/                    # 截图与 GitHub 发布说明
├─ .github/                 # CI、Issue/PR 模板、Dependabot
├─ README.md                # 项目介绍
├─ CONTRIBUTING.md          # 贡献指南
├─ SECURITY.md              # 安全策略
├─ CODE_OF_CONDUCT.md       # 行为准则
├─ CHANGELOG.md             # 更新日志
├─ LICENSE                  # MIT
└─ data/                    # 运行期数据（gitignore）
```

---

## 开发与测试

```bash
npm test                    # 34 个单元测试：Markdown、DOCX、CSV、上传、权限、排版
node --watch server.js      # 开发时自动重启
SMOKE_ADMIN=admin SMOKE_PASSWORD='你的密码' node scripts/smoke.mjs
```

`scripts/smoke.mjs` 会对运行中的实例做上传、权限、版本与维护模式的检查，适合部署后自测。它假设站点使用内置演示数据（13 件素材、1 篇成员文档、1 篇草稿）；可通过 `BASE_URL`、`SMOKE_ADMIN`、`SMOKE_PASSWORD` 覆盖连接信息。

---

## API 摘要

所有写操作需要 `X-CSRF-Token`（登录后由 `/api/me` 返回）；接口仅接受同源请求。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `POST` | `/api/setup` | 初始化首个管理员（仅空库） |
| `POST` | `/api/login` / `/api/logout` | 登录 / 退出 |
| `GET` | `/api/me` | 当前用户、CSRF、站点公开配置 |
| `GET` | `/api/site` | 公开站点配置与素材列表 |
| `GET` | `/api/assets` | 内容列表（按权限过滤） |
| `POST` | `/api/assets` | 上传（multipart，字段 `files`） |
| `PATCH` / `DELETE` | `/api/assets/:id` | 编辑 / 删除素材 |
| `POST` | `/api/layout/regenerate` | 重新自动排版 |
| `PATCH` | `/api/admin/site` | 站点、版本、布局与设置 |
| `POST` | `/api/admin/releases` | 发布新版本 |
| `GET/POST/PATCH/DELETE` | `/api/admin/users` | 用户与权限 |
| `GET` | `/api/admin/audit` | 审计日志 |
| `GET` | `/files/:name` | 文件（带权限校验，`?download=1`） |

---

## 安全说明

- 密码使用 `scrypt`（N=16384, r=8, p=1）加盐哈希；比较使用恒定时间比较。
- 会话令牌仅以 HttpOnly Cookie 保存；服务端只存 SHA-256 摘要。
- 所有写接口校验 CSRF Token 与 Origin；`SameSite=Lax` 作为兜底。
- 登录限流按 IP 与账号双维度；错误信息不区分“账号不存在”与“密码错误”。
- 上传按文件头识别，拒绝 SVG 与可执行文件；存储名使用哈希，路径穿越被拦截。
- Markdown 渲染先转义 HTML，再应用白名单语法；链接只允许 `http(s)`、`mailto`、站内路径。
- 公开页面设置 CSP、`X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`。
- 上传文件不作为 HTML 执行；文档默认以附件下载。
- 管理后台、API 与文件下载共享同一套权限校验；私密/草稿内容不会泄露到公开页面。

如果部署在公网，请务必：设置强管理员密码、启用 HTTPS 与 `INKPRESS_SECURE_COOKIE=1`、定期备份 `data/`。

---

## 已知边界

- 单进程 + JSON 文档存储，定位于个人、小团队与内网刊物；不适合多实例水平扩展或海量并发。数据量大时可平滑迁移到 SQLite/Postgres。
- 不解析 PDF 文本，只做内嵌预览；DOCX 只读取段落与标题，不保留图片、表格样式。
- 没有邮件找回密码；请使用 `scripts/reset-password.mjs`。
- 图片不生成缩略图（零依赖），大图较多的站点建议控制上传尺寸。
- 深色模式、响应式布局均使用现代 CSS（`color-mix`、`mask-image`），建议使用较新的浏览器。

---

## 参与贡献

- 提交代码前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并在本地运行 `npm test`。
- 发现安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要在公开 Issue 中披露细节。
- 版本变化与升级说明见 [CHANGELOG.md](CHANGELOG.md)；参与讨论请遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## License

[MIT](LICENSE) © 2026 Inkpress contributors

如果这个项目对你有帮助，欢迎 Star、提 Issue 或 PR。演示图片由 `scripts/make_seed_art.py` 生成，可自由替换。
