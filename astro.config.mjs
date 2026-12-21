import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkCallout from "@r4ai/remark-callout";
import remarkObsidian from "./src/plugins/remark-obsidian.mjs";

export default defineConfig({
  site: "https://clsrfish.github.io",
  integrations: [
    sitemap({
      filter: (page) => !page.includes("/Notes/") && !page.endsWith("/404/"),
    }),
  ],
  markdown: {
    remarkPlugins: [remarkObsidian, remarkMath, remarkCallout],
    rehypePlugins: [rehypeKatex],
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "github-dark-dimmed",
      },
    },
  },
});
