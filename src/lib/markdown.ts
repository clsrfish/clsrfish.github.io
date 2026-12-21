import fs from "node:fs";
import path from "node:path";

interface FullGraphData {
  byPath?: Record<string, { slug: string; title: string; folder: string }>;
  linkMap?: Record<string, Record<string, string>>;
  embedMap?: Record<string, Record<string, string>>;
  excalidrawSvgMap?: Record<string, string>;
}

let cachedFullGraph: FullGraphData | null = null;
function loadFullGraph(): FullGraphData {
  if (cachedFullGraph) return cachedFullGraph;
  const p = path.resolve("src/data/vault-graph.json");
  if (!fs.existsSync(p)) {
    cachedFullGraph = {};
    return cachedFullGraph;
  }
  cachedFullGraph = JSON.parse(fs.readFileSync(p, "utf8"));
  return cachedFullGraph!;
}

function encodeUrlPath(rel: string): string {
  return rel
    .replace(/^\/+/, "")
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function isMediaEmbedUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return (
      host === "youtu.be" ||
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "bilibili.com" ||
      host === "m.bilibili.com" ||
      host === "player.bilibili.com" ||
      host === "x.com" ||
      host === "twitter.com"
    );
  } catch {
    return false;
  }
}

function transformInline(
  text: string,
  baseUrl: string,
  graph: FullGraphData,
  fileLinks: Record<string, string>,
  fileEmbeds: Record<string, string>,
): string {
  const byPath = graph.byPath ?? {};
  const svgMap = graph.excalidrawSvgMap ?? {};

  // 1. Convert Obsidian ![[embed]] and [[wikilink]]
  let out = text.replace(/(!?)\[\[([^\]]+)\]\]/g, (_m, bang: string, inner: string) => {
    const isEmbed = bang === "!";
    const [rawTargetWithAnchor, rawAlias] = inner.split("|");
    const [rawTarget, rawAnchor] = rawTargetWithAnchor.split("#");
    const target = rawTarget.trim();
    const alias = rawAlias?.trim();

    if (isEmbed) {
      const dest = fileEmbeds[target] || fileLinks[target];
      if (dest && dest.startsWith("Attachments/")) {
        const finalPath = svgMap[dest] || dest;
        const url = `${baseUrl}${encodeUrlPath(finalPath)}`;
        const widthOnly = alias && /^\d+(?:x\d+)?$/.test(alias);
        const alt = widthOnly ? path.basename(dest) : alias || path.basename(dest);
        return /\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(finalPath)
          ? `![${alt}](${url})`
          : `[${alt}](${url})`;
      }
      const noteMeta = dest ? byPath[dest] : null;
      if (noteMeta && noteMeta.folder === "Notes") {
        return `[${alias || noteMeta.title}](${baseUrl}${noteMeta.slug}/index.md)`;
      }
      return alias || target;
    }

    const dest = fileLinks[target];
    const noteMeta = dest ? byPath[dest] : null;
    const display = alias || (noteMeta ? noteMeta.title : target.split("/").pop() || target);
    if (noteMeta) {
      if (noteMeta.folder === "Notes") {
        const anchor = rawAnchor ? `#${encodeURIComponent(rawAnchor.trim())}` : "";
        return `[${display}](${baseUrl}${noteMeta.slug}/index.md${anchor})`;
      }
      if (noteMeta.folder === "Categories") {
        return `[${display}](${baseUrl}categories/${encodeURIComponent(noteMeta.title)}.md)`;
      }
    }
    if (dest && dest.startsWith("Attachments/")) {
      const finalPath = svgMap[dest] || dest;
      return `[${display}](${baseUrl}${encodeUrlPath(finalPath)})`;
    }
    return display;
  });

  // 2. Convert relative Attachments/ links/images and external video/tweet image embeds
  out = out.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (full, bang: string, alt: string, rawUrl: string) => {
    if (bang === "!" && /^https?:\/\//i.test(rawUrl) && isMediaEmbedUrl(rawUrl)) {
      return `[${alt || rawUrl}](${rawUrl})`;
    }
    if (!/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith("#")) {
      const decoded = (() => {
        try {
          return decodeURIComponent(rawUrl);
        } catch {
          return rawUrl;
        }
      })();
      const cleaned = decoded.replace(/^(?:\.\.\/|\.\/)+/, "").replace(/^\/+/, "");
      if (cleaned.startsWith("Attachments/")) {
        const finalPath = svgMap[cleaned] || cleaned;
        return `${bang}[${alt}](${baseUrl}${encodeUrlPath(finalPath)})`;
      }
    }
    return full;
  });

  return out;
}

/**
 * Convert Obsidian-specific syntax in a note body into portable standard Markdown
 * with absolute URLs, preserving fenced and inline code untouched.
 */
export function renderPortableMarkdown(body: string, relPath: string, siteUrl: string): string {
  const baseUrl = siteUrl.endsWith("/") ? siteUrl : `${siteUrl}/`;
  const graph = loadFullGraph();
  const fileLinks = graph.linkMap?.[relPath] ?? {};
  const fileEmbeds = graph.embedMap?.[relPath] ?? {};

  const lines = body.split(/\r?\n/);
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  const transformed = lines.map((line) => {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) {
        inFence = false;
      }
      return line;
    }
    if (inFence) return line;

    // Split by inline code spans (`...`) so code spans stay untouched
    return line
      .split(/(`+[^`]*?`+)/g)
      .map((seg, i) => (i % 2 === 1 ? seg : transformInline(seg, baseUrl, graph, fileLinks, fileEmbeds)))
      .join("");
  });

  return transformed.join("\n").trim();
}
