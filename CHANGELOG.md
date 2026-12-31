# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [Unreleased]

### 计划中

- 可选的 R2 文件存储，降低 Worker 版 20 MB 单文件限制的影响
- 图片缩略图与更省流量的图集加载
- 更多导入格式（EPUB、纯 HTML 目录）

## [1.0.0] — 2026-11-26

首个开源版本：一个零运行时依赖、可自托管的图文刊物站。

### 新增

- **内容上传与解析**：图片（PNG / JPG / WebP / GIF / AVIF）、Markdown、Word（`.docx`）、纯文本、CSV、JSON、HTML、PDF；按文件头校验真实类型，SHA-256 去重，单文件默认上限 40 MB。
- **自动排版**：读取图片宽高比拼成整行图集，自动挑选篇幅最长的文档作为主文，CSV 生成表格预览；内置杂志、画廊、内刊、展陈四套版式。
- **账号与权限**：管理员 / 编辑 / 成员三种角色、10 项细粒度权限、按账号授予或收回权限；公开、成员可见、私密、草稿四级可见性。
- **可视化后台**：站点与版本设置、主题与字体、布局区块拖拽排序、内容库、用户与权限、版本记录、审计日志、系统设置与数据导出。
- **版本命名**：为每个版本设置名称与代号（如 `v1.2.0 · 秋日版`），公开 `/changelog` 同步展示。
- **安全默认**：scrypt 加盐密码、HttpOnly 会话、CSRF 与 Origin 校验、按 IP 与账号的登录限流、文件头校验、Markdown 白名单渲染、CSP 与安全响应头。
- **零依赖**：仅使用 Node.js 标准库，无 `node_modules`、无构建步骤；`data/` 目录即完整备份。
- **部署方式**：Node 直跑、Docker Compose、Nginx 反向代理；另有 `worker/` 目录提供 Cloudflare Worker + D1 + KV + Static Assets 的 Serverless 实现。
- **测试**：34 个 `node:test` 单元测试，覆盖 Markdown、DOCX/CSV 解析、上传校验、权限与排版；附带部署后冒烟脚本与 Worker 本地测试脚本。
- **GitHub 工程化**：README、MIT License、贡献指南、安全策略、行为准则、Issue/PR 模板、GitHub Actions CI、Dependabot 与发布说明。

### 已知边界

- 单进程 + JSON 文档存储，适合个人、小团队与内网刊物，不适合多实例水平扩展。
- PDF 仅内嵌预览、不抽取文本；DOCX 只读取段落与标题。
- 无邮件找回密码，使用 `node scripts/reset-password.mjs` 重置。
- GitHub Pages 只能托管静态文件，无法运行本项目的 Node / Worker 后端。
