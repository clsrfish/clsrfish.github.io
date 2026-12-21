import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getPublishedNotes } from "../lib/vault";

export async function GET(context: APIContext) {
  const notes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  return rss({
    title: "KnowledgeBase",
    description: "clsrfish 的个人公开知识库与长期思考沉淀",
    site: context.site ?? "https://clsrfish.github.io",
    items: notes.slice(0, 50).map((n) => ({
      title: n.title,
      description: n.description,
      pubDate: n.created ?? n.updated ?? new Date(),
      link: `/${n.slug}/`,
    })),
  });
}
