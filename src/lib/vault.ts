import { getCollection, type CollectionEntry } from "astro:content";
import fs from "node:fs";
import path from "node:path";

export interface VaultNote {
  entry: CollectionEntry<"docs">;
  relPath: string;
  folder: string;
  slug: string;
  title: string;
  description: string;
  category: string | null;
  tags: string[];
  cover: string | null;
  created: Date | null;
  updated: Date | null;
  backlinks: Array<{ slug: string; title: string; description: string }>;
}

interface GraphData {
  byPath: Record<
    string,
    {
      path: string;
      slug: string;
      title: string;
      category: string | null;
      folder: string;
      description: string;
      cover: string | null;
    }
  >;
  backlinks: Record<string, string[]>;
}

let cachedGraph: GraphData | null = null;
function getGraph(): GraphData {
  if (cachedGraph) return cachedGraph;
  const p = path.resolve("src/data/vault-graph.json");
  if (!fs.existsSync(p)) {
    cachedGraph = { byPath: {}, backlinks: {} };
    return cachedGraph;
  }
  cachedGraph = JSON.parse(fs.readFileSync(p, "utf8"));
  return cachedGraph!;
}

export function getBacklinksForPath(relPath?: string): Array<{ slug: string; title: string; description: string }> {
  if (!relPath) return [];
  const graph = getGraph();
  const paths = graph.backlinks[relPath] || [];
  return paths
    .map((p) => graph.byPath[p])
    .filter(Boolean)
    .map((b) => ({ slug: b.slug, title: b.title, description: b.description }));
}

function toDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(d: Date | string | null | undefined): string {
  const date = d instanceof Date ? d : toDate(d);
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

export async function getPublishedNotes(): Promise<VaultNote[]> {
  const entries = await getCollection("docs");
  const graph = getGraph();

  const list: VaultNote[] = entries.map((entry) => {
    const relPath =
      entry.data.relPath ??
      (entry.filePath
        ? path.relative(path.resolve("src/content/docs"), path.resolve(entry.filePath)).split(path.sep).join("/")
        : `${entry.id}.md`);
    const meta = graph.byPath[relPath];
    const folder = entry.data.folder ?? meta?.folder ?? relPath.split("/")[0];
    const slug = meta?.slug ?? entry.id;
    const title = entry.data.title ?? meta?.title ?? slug;
    const category = entry.data.category ?? meta?.category ?? null;
    const description = entry.data.description?.trim() ?? "";
    const tags = entry.data.tags ?? [];
    const cover = entry.data.cover ?? meta?.cover ?? null;
    const created = toDate(entry.data.created);
    const updated = toDate(entry.data.updated) ?? created;
    const backlinks = getBacklinksForPath(relPath);

    return {
      entry,
      relPath,
      folder,
      slug,
      title,
      description,
      category,
      tags,
      cover,
      created,
      updated,
      backlinks,
    };
  });

  list.sort((a, b) => {
    const ta = (a.created ?? a.updated)?.getTime() ?? 0;
    const tb = (b.created ?? b.updated)?.getTime() ?? 0;
    return tb - ta;
  });

  return list;
}

export const CATEGORY_META: Record<string, { label: string; desc: string; order: number }> = {
  Projects: { label: "Projects", desc: "有明确目标与截止节点的短期项目", order: 1 },
  Areas: { label: "Areas", desc: "需要持续投入与维护的长期领域", order: 2 },
  Resources: { label: "Resources", desc: "跨主题的方法论、技术与参考资料", order: 3 },
  Archive: { label: "Archive", desc: "已归档的历史笔记与阶段沉淀", order: 4 },
};
