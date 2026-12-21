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
  site: "https://clsrfish.github.io",
  integrations: [
    starlight({
      title: "KnowledgeBase",
      description: "clsrfish 的个人公开知识库与长期思考沉淀",
      defaultLocale: "root",
      locales: {
        root: { label: "简体中文", lang: "zh-CN" },
      },
      favicon: "/favicon.svg",
      pagination: false,
      lastUpdated: false,
      social: [
        { icon: "github", label: "GitHub", href: "https://github.com/clsrfish" },
      ],
      sidebar: loadSidebar(),
      plugins: [starlightLlmsTxt()],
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
