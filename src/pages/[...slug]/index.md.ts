import type { APIRoute, GetStaticPaths } from "astro";
import { renderPortableMarkdown } from "../../lib/markdown";
import { AUTHOR, SITE } from "../../lib/site.mjs";
import { formatDate, getPublishedNotes, type VaultNote } from "../../lib/vault";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = async () => {
  const notes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  return notes.map((note) => ({
    params: { slug: note.slug },
    props: { note },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const note = props.note as VaultNote;
  const baseUrl = SITE.url.endsWith("/") ? SITE.url : `${SITE.url}/`;
  const pageUrl = `${baseUrl}${note.slug}/`;
  const published = formatDate(note.created);
  const updated = formatDate(note.updated);

  const metaLines: string[] = [
    `- Author: ${AUTHOR.name} (${baseUrl})`,
    `- URL: ${pageUrl}`,
  ];
  if (note.category) metaLines.push(`- Category: ${note.category}`);
  if (published) metaLines.push(`- Published: ${published}`);
  if (updated && updated !== published) metaLines.push(`- Updated: ${updated}`);
  if (note.tags.length > 0) metaLines.push(`- Tags: ${note.tags.join(", ")}`);

  const parts: string[] = [`# ${note.title}`];
  if (note.description) parts.push(`> ${note.description}`);
  parts.push(metaLines.join("\n"));

  const body = renderPortableMarkdown(note.entry.body ?? "", note.relPath, baseUrl);
  if (body) parts.push(body);

  return new Response(`${parts.join("\n\n")}\n`, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
