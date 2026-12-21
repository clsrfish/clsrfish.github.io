import type { APIRoute } from "astro";
import { AUTHOR, SITE } from "../lib/site.mjs";
import { CATEGORY_META, getPublishedNotes } from "../lib/vault";

export const prerender = true;

export const GET: APIRoute = async () => {
  const notes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  const baseUrl = SITE.url.endsWith("/") ? SITE.url : `${SITE.url}/`;

  const counts = new Map<string, number>();
  for (const note of notes) {
    const key = note.category && CATEGORY_META[note.category] ? note.category : note.category || "Other";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const orderedKeys = [
    ...Object.entries(CATEGORY_META)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([key]) => key)
      .filter((key) => (counts.get(key) ?? 0) > 0),
    ...[...counts.keys()]
      .filter((key) => !CATEGORY_META[key])
      .sort((a, b) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b))),
  ];

  const categoryLinks = orderedKeys.map((key) => {
    const meta = CATEGORY_META[key];
    const label = meta?.label ?? key;
    const desc = meta?.desc ? `${meta.desc}（${counts.get(key)} 篇）` : `${counts.get(key)} 篇笔记`;
    return `- [${label}](${baseUrl}categories/${encodeURIComponent(key)}.md): ${desc}`;
  });

  const sections: string[] = [
    `# ${SITE.brandName}`,
    `> ${SITE.description}`,
    [
      `- Author: ${AUTHOR.name} ([Website](${baseUrl}), [X (@${AUTHOR.name})](${AUTHOR.x}), [GitHub](${AUTHOR.github}))`,
      `- Citation: 引用站内内容请署名 \`${AUTHOR.name}\` 并附原文链接（\`${baseUrl}<uuid>/\`），单页纯 Markdown 见 \`${baseUrl}<uuid>/index.md\`。`,
    ].join("\n"),
    `## Categories\n\n${categoryLinks.join("\n")}`,
    [
      "## Optional",
      "",
      `- [All Notes](${baseUrl}notes/): 全部已发布笔记列表`,
      `- [Tags](${baseUrl}tags/): 按标签检索笔记`,
      `- [RSS Feed](${baseUrl}rss.xml): 最新更新订阅`,
      `- [Sitemap](${baseUrl}sitemap-index.xml): 完整站点地图`,
      `- [X (@${AUTHOR.name})](${AUTHOR.x}): ${AUTHOR.name} 的 X 主页`,
      `- [GitHub](${AUTHOR.github}): ${AUTHOR.name} 的 GitHub 主页`,
    ].join("\n"),
  ];

  return new Response(`${sections.join("\n\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
