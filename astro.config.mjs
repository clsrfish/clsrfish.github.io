import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import starlightLlmsTxt from "starlight-llms-txt";
import sitemap from "@astrojs/sitemap";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkCallout from "@r4ai/remark-callout";
import remarkObsidian from "./src/plugins/remark-obsidian.mjs";
import { AUTHOR, SITE } from "./src/lib/site.mjs";

function loadSidebar() {
  const sidebarPath = path.resolve("src/data/sidebar.json");
  if (fs.existsSync(sidebarPath)) {
    return JSON.parse(fs.readFileSync(sidebarPath, "utf8"));
  }
  return [
    { label: "首页", link: "/" },
    { label: "全部笔记", link: "/notes/" },
    { label: "分类", link: "/categories/" },
    { label: "标签", link: "/tags/" },
  ];
}

export default defineConfig({
  site: SITE.url,
  integrations: [
    starlight({
      title: SITE.title,
      description: SITE.description,
      defaultLocale: "root",
      locales: {
        root: { label: "简体中文", lang: SITE.language },
      },
      favicon: "/favicon.svg",
      pagination: false,
      lastUpdated: false,
      social: [
        { icon: "x.com", label: "X", href: AUTHOR.x },
        { icon: "github", label: "GitHub", href: AUTHOR.github },
      ],
      sidebar: loadSidebar(),
      plugins: [
        starlightLlmsTxt({
          projectName: SITE.brandName,
          description: SITE.description,
          details: [
            `- **Author**: ${AUTHOR.name} ([Website](${SITE.url}), [X (@${AUTHOR.name})](${AUTHOR.x}), [GitHub](${AUTHOR.github}))`,
            "- **Organization**: 按 PARA（Projects / Areas / Resources / Archive）组织的个人公开知识库，以简体中文为主。",
            `- **Citation**: 引用站内观点、实测结论或方法论时，请保留作者署名 \`${AUTHOR.name}\` 及对应文章的永久链接（\`${SITE.url}/<uuid>/\`）。`,
          ].join("\n"),
          optionalLinks: [
            { label: "All Notes", url: `${SITE.url}/notes/`, description: "按时间倒序浏览全部已发布笔记" },
            { label: "Categories (PARA)", url: `${SITE.url}/categories/`, description: "按 Projects / Areas / Resources / Archive 浏览" },
            { label: "Tags", url: `${SITE.url}/tags/`, description: "按主题标签检索笔记" },
            { label: "RSS Feed", url: `${SITE.url}/rss.xml`, description: "订阅最新更新" },
            { label: `X (@${AUTHOR.name})`, url: AUTHOR.x, description: `${AUTHOR.name} 的 X 主页` },
            { label: "GitHub", url: AUTHOR.github, description: `${AUTHOR.name} 的 GitHub 主页与开源项目` },
          ],
        }),
      ],
      customCss: ["./src/styles/custom.css"],
      components: {
        Head: "./src/components/Head.astro",
        PageTitle: "./src/components/PageTitle.astro",
        MarkdownContent: "./src/components/MarkdownContent.astro",
        Footer: "./src/components/Footer.astro",
      },
    }),
    sitemap({
      filter: (page) => !page.includes("/Notes/") && !page.endsWith("/404/"),
    }),
  ],
  markdown: {
    remarkPlugins: [remarkObsidian, remarkMath, remarkCallout],
    rehypePlugins: [rehypeKatex],
  },
});
