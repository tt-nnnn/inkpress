# 参与贡献

感谢你愿意改进 Inkpress。这个项目刻意保持“零运行时依赖、无构建步骤”，所以在提交代码前，请先确认改动符合下面的约定。

## 行为准则

参与本项目即表示你同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。请保持友善、就事论事。

## 开发环境

- **Node.js ≥ 20**（CI 覆盖 20 / 22 / 24）
- 不需要 `npm install` 就能运行站点和测试；只有部署 Cloudflare Worker 时才需要 `wrangler`
- 推荐使用支持 EditorConfig 的编辑器（仓库已提供 [.editorconfig](.editorconfig)）

```bash
git clone <仓库地址>
cd inkpress
npm test          # 34 个单元测试
npm start         # http://localhost:8787
```

开发时可以用 `npm run dev`（`node --watch`）。首次启动会写入演示数据到 `data/`，删除该目录即可重置。

## 可以贡献什么

- **Bug 修复**：先在 Issue 中描述复现步骤；小修复可以直接提 PR。
- **文档**：README、`docs/`、`worker/README.md` 的错别字与过时说明。
- **新解析格式**：`src/docparse.js`（Node）与 `worker/src/docparse.js`（Worker）需要同步。
- **排版算法**：核心在 `src/layout.js`，改动请附上前后对比或截图，并补测试。
- **界面与可访问性**：`public/` 下的公开站点与后台 SPA。
- **部署方式**：Docker、反向代理、其他平台的适配说明。

## 目录速览

| 路径 | 说明 |
| --- | --- |
| `src/` | Node 版服务端：路由、API、鉴权、解析、排版、存储 |
| `public/` | 公开站点样式与后台 SPA（原生 ES Modules，无打包） |
| `worker/` | Cloudflare Worker 版实现（D1 + KV + Static Assets） |
| `test/` | `node:test` 单元测试 |
| `seed/` | 演示图片与文档 |
| `scripts/` | 测试入口、密码重置、演示素材生成、冒烟测试 |
| `docs/` | 截图与发布说明 |

## 代码约定

1. **只用 Node.js 标准库**。新增运行时依赖的 PR 需要先开 Issue 讨论；`devDependencies` 仅限部署/开发工具。
2. **ESM + 2 空格缩进 + LF**，文件保持 UTF-8。
3. **安全相关代码必须有测试**：`src/auth.js`、`src/upload.js`、`src/markdown.js`、`src/api.js` 的权限分支。
4. **公开站点与 Worker 双实现**：修改 `src/*.js` 中会被 Worker 复用的逻辑时，检查 `worker/src/` 是否有对应副本。
5. **不要提交运行期数据**：`data/`、`.env`、`.tools/`、`node_modules/` 已在 `.gitignore` 中；截图放 `docs/screenshots/`。
6. **文案用中文**，变量名与注释用英文；对外接口保持向后兼容，破坏性变更写进 CHANGELOG。

## 提交信息

使用简短的前缀式提交，例如：

```
feat: 支持 WebP 动图尺寸识别
fix: 修复成员可见文档在列表页泄露标题
docs: 补充 Cloudflare Workers 部署说明
test: 覆盖登录限流窗口
chore: 升级 wrangler
```

一个 PR 尽量只做一件事。提交前请运行 `npm test`。

## Pull Request 流程

1. Fork 仓库并从 `main` 建分支（`feat/xxx`、`fix/xxx`）。
2. 完成改动与测试，必要时更新 README / CHANGELOG。
3. 提交 PR，按模板填写：改了什么、为什么、如何验证、是否影响部署。
4. 维护者会尽快 review；CI 必须通过。

## 报告问题

- 功能缺陷与建议：使用仓库的 Issue 模板。
- **安全漏洞：不要开公开 Issue**，请按 [SECURITY.md](SECURITY.md) 私下报告。
- 使用问题：先搜索已有 Issue；提问时附上 Node 版本、启动方式（Node / Docker / Worker）与相关日志。

## 许可

提交的代码默认以 [MIT](LICENSE) 许可发布。
