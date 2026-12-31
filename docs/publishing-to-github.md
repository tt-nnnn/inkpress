# 发布到 GitHub

这份说明把 Inkpress 变成一个完整的 GitHub 开源仓库，并给出推送后可选的仓库设置。所有命令都在仓库根目录（`inkpress/`）执行。

## 1. 仓库建议

| 项目 | 建议值 |
| --- | --- |
| 仓库名 | `inkpress` |
| 可见性 | Public（MIT 开源） |
| 描述 | `Inkpress 墨间 · 零依赖的开源图文刊物站：上传图片/文档，自动排版，内置账号与权限。` |
| 主题（Topics） | `cms` `publishing` `markdown` `documents` `layout` `self-hosted` `rbac` `nodejs` `cloudflare-workers` `zero-dependencies` |
| 网站 | 若已部署：`https://inkpress.ttnnnn.workers.dev`（换成你自己的地址） |
| 初始化 | **不要**勾选 Add README / .gitignore / license，仓库里已经有这些文件 |

> GitHub Pages 只能托管静态文件，不能运行本项目的 Node 或 Worker 后端。GitHub 在这里承担源码托管、Issue、CI 与发布，线上站点仍需部署到 Cloudflare Workers / VPS / Docker。

## 2. 推送代码

### 方式 A：命令行（保留提交历史，推荐）

本机没有全局 Git，但仓库自带了 MinGit：

```powershell
cd D:\HuaweiMoveData\Users\H1388\Documents\deepseek-harness\default-workspace\inkpress
.\.tools\mingit\cmd\git.exe remote add origin https://github.com/<你的用户名>/inkpress.git
.\.tools\mingit\cmd\git.exe push -u origin main
```

第一次推送会要求输入账号与密码：

- 用户名：你的 GitHub 用户名；
- 密码：**Personal Access Token（PAT）**，不是登录密码。在 GitHub → Settings → Developer settings → Personal access tokens 创建，勾选 `repo`（或 Fine-grained token 的 `Contents: Read and write`）。

如果提示 `remote origin already exists`，改用：

```powershell
.\.tools\mingit\cmd\git.exe remote set-url origin https://github.com/<你的用户名>/inkpress.git
```

MinGit 不带凭据管理器，每次推送都要输入 Token；可以在自己的电脑上安装 [Git for Windows](https://git-scm.com/download/win) 或 [GitHub Desktop](https://desktop.github.com/) 获得图形化的登录与推送体验。

### 方式 B：网页上传（不熟悉命令行时）

1. 在 GitHub 新建空仓库（同样不要初始化任何文件）；
2. 解压本目录的 `inkpress-github.zip`（不含 `.git`、`data/`、`.tools/`）；
3. 在仓库页面点击 **Add file → Upload files**，把解压后的**内容**（不是外层文件夹）拖进去；
4. 填写提交信息并提交。

网页一次最多接受 100 个文件；如果超出，先提交主体，再补传剩余文件。

### 方式 C：GitHub Desktop

把 `inkpress/` 添加为本地仓库，Publish repository 即可；之后所有改动都能可视化提交与推送。

## 3. 推送后的仓库设置

- **About**：粘贴上面的描述与 Topics，勾选 Issues。
- **Settings → Actions → General**：保持允许 GitHub Actions。
- **Security**：启用 Private vulnerability reporting（配合 [SECURITY.md](../SECURITY.md)）。
- **Branches**：为 `main` 加保护规则，要求 CI 通过后再合并。
- **Discussions**（可选）：作为使用答疑区，Issue 模板只保留 Bug 与功能建议。
- **Releases**：基于 `v1.0.0` 创建第一个 Release，说明可直接引用 [CHANGELOG.md](../CHANGELOG.md)。
- **Cloudflare 自动部署**（可选）：在 Settings → Secrets and variables → Actions 添加 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID`，push 到 `main` 后 `.github/workflows/deploy.yml` 会自动迁移 D1 并部署 Worker。
- **Dependabot**：`.github/dependabot.yml` 已配置每周检查 Actions、每月检查 npm 开发依赖。

## 4. 仓库文件一览

| 文件 | 作用 |
| --- | --- |
| `README.md` | 项目介绍、快速开始、功能、API 与部署 |
| `LICENSE` | MIT 许可证 |
| `CONTRIBUTING.md` | 开发环境、代码约定、PR 流程 |
| `CODE_OF_CONDUCT.md` | 贡献者行为准则 |
| `SECURITY.md` | 漏洞报告流程与部署加固清单 |
| `CHANGELOG.md` | 版本变更记录（Keep a Changelog） |
| `.gitignore` / `.gitattributes` | 排除运行期数据，统一 LF 与二进制处理 |
| `.editorconfig` | 编辑器缩进与换行约定 |
| `.github/workflows/ci.yml` | Node 20/22/24 单元测试 + 启动健康检查 |
| `.github/workflows/deploy.yml` | 推送到 `main` 时部署 Cloudflare Worker |
| `.github/ISSUE_TEMPLATE/` | Bug / 功能建议模板 |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR 检查清单 |
| `.github/dependabot.yml` | 依赖与 Actions 自动更新 |
| `docs/screenshots/` | 首页与后台截图（供 README 引用） |

## 5. 发布前检查

```powershell
# 1. 测试通过
npm test

# 2. 工作区没有运行期数据进入暂存区
.\.tools\mingit\cmd\git.exe status --short

# 3. 确认没有敏感信息
.\.tools\mingit\cmd\git.exe grep -n -E "cfat_|ghp_|CLOUDFLARE_API_TOKEN=" -- .
```

- `data/`、`.env`、`.tools/`、`node_modules/` 已被 `.gitignore` 排除；
- 截图放在 `docs/screenshots/`，不要提交根目录的临时预览图；
- `wrangler.toml` 里的 D1/KV ID 是当前演示账号的资源，换账号部署时替换；
- 首次部署后立即修改管理员密码，并确认没有把真实用户数据带进仓库。
