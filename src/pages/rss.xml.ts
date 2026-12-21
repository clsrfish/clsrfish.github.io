import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { SITE } from "../lib/site.mjs";
import { getPublishedNotes } from "../lib/vault";

export async function GET(context: APIContext) {
  const notes = (await getPublishedNotes()).filter((n) => n.folder === "Notes");
  return rss({
    title: SITE.brandName,
    description: SITE.description,
    site: context.site ?? SITE.url,
    items: notes.slice(0, 50).map((n) => ({
      title: n.title,
      description: n.description,
      pubDate: n.created ?? n.updated ?? new Date(),
      link: `/${n.slug}/`,
    })),
  });
}
