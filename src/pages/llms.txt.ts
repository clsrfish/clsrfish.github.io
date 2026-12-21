import type { APIRoute } from "astro";
import { AUTHOR, SITE } from "../lib/site.mjs";
import { CATEGORY_META, getPublishedNotes, type VaultNote } from "../lib/vault";

export const prerender = true;

function cleanInline(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function escapeLinkLabel(text: string): string {
  return cleanInline(text).replace(/[\[\]]/g, (ch) => `\\${ch}`);
}

function formatNoteItem(note: VaultNote): string {
  const label = escapeLinkLabel(note.title);
  const desc = cleanInline(note.description);
  return desc ? `- [${label}](${note.slug}/index.md): ${desc}` : `- [${label}](${note.slug}/index.md)`;
}

export const GET: APIRoute = async () => {
  const allNotes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  const baseUrl = SITE.url.endsWith("/") ? SITE.url : `${SITE.url}/`;

  const grouped = new Map<string, VaultNote[]>();
  const uncategorized: VaultNote[] = [];

  for (const note of allNotes) {
    if (note.category && CATEGORY_META[note.category]) {
      const list = grouped.get(note.category) ?? [];
      list.push(note);
      grouped.set(note.category, list);
    } else {
      uncategorized.push(note);
    }
  }

  const sections: string[] = [
    `# ${SITE.brandName}`,
    `> ${SITE.description}`,
    `Base URL: ${baseUrl}`,
    [
      `- **Author**: ${AUTHOR.name} ([Website](${baseUrl}), [X (@${AUTHOR.name})](${AUTHOR.x}), [GitHub](${AUTHOR.github}))`,
      "- **Organization**: 按 PARA（Projects / Areas / Resources / Archive）组织的个人公开知识库，以简体中文为主。",
      `- **Citation**: 引用站内观点、实测结论或方法论时，请保留作者署名 \`${AUTHOR.name}\` 及对应文章的永久链接（\`${baseUrl}<uuid>/\`）。`,
    ].join("\n"),
  ];

  const orderedCategories = Object.entries(CATEGORY_META).sort((a, b) => a[1].order - b[1].order);
  for (const [key, meta] of orderedCategories) {
    const items = grouped.get(key);
    if (!items || items.length === 0) continue;
    sections.push(`## ${meta.label}\n\n${meta.desc}\n\n${items.map(formatNoteItem).join("\n")}`);
  }

  if (uncategorized.length > 0) {
    sections.push(`## Other\n\n${uncategorized.map(formatNoteItem).join("\n")}`);
  }

  sections.push(
    [
      "## Optional",
      "",
      `- [All Notes](notes/): 按时间倒序浏览全部已发布笔记`,
      `- [Categories (PARA)](categories/): 按 Projects / Areas / Resources / Archive 浏览`,
      `- [Tags](tags/): 按主题标签检索笔记`,
      `- [RSS Feed](rss.xml): 订阅最新更新`,
      `- [X (@${AUTHOR.name})](${AUTHOR.x}): ${AUTHOR.name} 的 X 主页`,
      `- [GitHub](${AUTHOR.github}): ${AUTHOR.name} 的 GitHub 主页与开源项目`,
    ].join("\n"),
  );

  return new Response(`${sections.join("\n\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
