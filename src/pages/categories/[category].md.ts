import type { APIRoute, GetStaticPaths } from "astro";
import { SITE } from "../../lib/site.mjs";
import { CATEGORY_META, getPublishedNotes, type VaultNote } from "../../lib/vault";

export const prerender = true;

function cleanInline(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function escapeLinkLabel(text: string): string {
  return cleanInline(text).replace(/[\[\]]/g, (ch) => `\\${ch}`);
}

function formatNoteItem(note: VaultNote, baseUrl: string): string {
  const label = escapeLinkLabel(note.title);
  const desc = cleanInline(note.description);
  const url = `${baseUrl}${note.slug}/index.md`;
  return desc ? `- [${label}](${url}): ${desc}` : `- [${label}](${url})`;
}

export const getStaticPaths: GetStaticPaths = async () => {
  const notes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  const grouped = new Map<string, VaultNote[]>();

  for (const note of notes) {
    const key = note.category && CATEGORY_META[note.category] ? note.category : note.category || "Other";
    const list = grouped.get(key) ?? [];
    list.push(note);
    grouped.set(key, list);
  }

  return [...grouped.entries()].map(([category, items]) => ({
    params: { category },
    props: { category, items },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { category, items } = props as { category: string; items: VaultNote[] };
  const meta = CATEGORY_META[category];
  const baseUrl = SITE.url.endsWith("/") ? SITE.url : `${SITE.url}/`;
  const label = meta?.label ?? category;

  const sections: string[] = [
    `# ${SITE.brandName} — ${label}`,
    ...(meta?.desc ? [`> ${meta.desc}`] : []),
    `- Index: [${SITE.brandName} llms.txt](${baseUrl}llms.txt)`,
    `## Notes\n\n${items.map((n) => formatNoteItem(n, baseUrl)).join("\n")}`,
  ];

  return new Response(`${sections.join("\n\n")}\n`, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
