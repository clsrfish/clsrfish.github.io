import { getCollection, type CollectionEntry } from "astro:content";
import fs from "node:fs";
import path from "node:path";

export interface VaultNote {
  entry: CollectionEntry<"notes">;
  relPath: string;
  folder: string;
  slug: string;
  title: string;
  description: string;
  category: string | null;
  tags: string[];
  aliases: string[];
  created: Date | null;
  updated: Date | null;
  backlinks: Array<{ slug: string; title: string; description: string }>;
}

interface GraphData {
  byPath: Record<string, { path: string; slug: string; title: string; category: string | null; folder: string; description: string }>;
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

function toDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeList(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === "string") return [val.trim()].filter(Boolean);
  return [];
}

function parseCategory(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.match(/\[\[(?:Categories\/)?([^\]|]+)/);
  return m ? m[1].trim() : raw.trim() || null;
}

export function formatDate(d: Date | null): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

export async function getPublishedNotes(): Promise<VaultNote[]> {
  const entries = await getCollection("notes");
  const graph = getGraph();

  const list: VaultNote[] = entries.map((entry) => {
    const relPath = entry.filePath
      ? path.relative(path.resolve("src/content/notes"), path.resolve(entry.filePath)).split(path.sep).join("/")
      : `${entry.id}.md`;
    const meta = graph.byPath[relPath];
    const folder = meta?.folder ?? relPath.split("/")[0];
    const slug = meta?.slug ?? (entry.data.permalink?.trim().replace(/^\/+|\/+$/g, "") || entry.id);
    const title = meta?.title ?? entry.data.title ?? entry.id.split("/").pop()!.replace(/^\d{4}-\d{2}-\d{2}-/, "");
    const category = meta?.category ?? parseCategory(entry.data.category);
    const description = entry.data.description?.trim() ?? "";
    const tags = normalizeList(entry.data.tags);
    const aliases = normalizeList(entry.data.aliases);
    const created = toDate(entry.data.created);
    const updated = toDate(entry.data.updated) ?? created;

    const backlinkPaths = graph.backlinks[relPath] || [];
    const backlinks = backlinkPaths
      .map((p) => graph.byPath[p])
      .filter(Boolean)
      .map((b) => ({ slug: b.slug, title: b.title, description: b.description }));

    return {
      entry,
      relPath,
      folder,
      slug,
      title,
      description,
      category,
      tags,
      aliases,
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
