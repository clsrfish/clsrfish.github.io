import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const dateLike = z.union([z.date(), z.string(), z.number()]).optional().nullable();

const notes = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/notes" }),
  schema: z.object({
    title: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    tags: z.union([z.array(z.union([z.string(), z.number()])), z.string()]).optional().nullable(),
    category: z.string().optional().nullable(),
    permalink: z.string().optional().nullable(),
    aliases: z.union([z.array(z.string()), z.string()]).optional().nullable(),
    created: dateLike,
    updated: dateLike,
    publish: z.boolean().optional(),
  }),
});

export const collections = { notes };
