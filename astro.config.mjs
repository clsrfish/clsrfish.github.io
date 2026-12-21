import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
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
