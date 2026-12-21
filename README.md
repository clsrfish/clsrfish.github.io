# clsrfish.github.io

基于 **Astro** + **Obsidian CLI** + **Pagefind** 的静态知识库发布管线。

## 工作原理

- 所有站点配置、主题样式与构建逻辑集中保存在本公开仓库；私有知识库仅负责纯 Obsidian 笔记维护。
- GitHub Actions 每日 `04:00`（Asia/Shanghai）或手动触发时，通过只读 Deploy Key（`KB_DEPLOY_KEY`）浅克隆私有仓库到临时目录 `_kb`。
- 使用原生 `obsidian` CLI 等待 `metadataCache` 索引就绪后，仅导出 `publish: true` 的公开笔记、已发布笔记实际引用的 `Attachments/` 附件（同时将 `.excalidraw` 转为矢量 `.svg`）以及已发布笔记间的反向链接图谱。
- 由 Astro 编译为静态页面，Pagefind 生成站内全文索引，并通过 GitHub Pages Actions 直接部署；构建结束后清理临时工作区与 Obsidian 配置。
