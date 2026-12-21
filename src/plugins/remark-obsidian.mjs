import fs from "node:fs";
import path from "node:path";
import { visit } from "unist-util-visit";

function loadGraph() {
  const p = path.resolve("src/data/vault-graph.json");
  if (!fs.existsSync(p)) {
    return { byPath: {}, linkMap: {}, embedMap: {}, excalidrawSvgMap: {}, oembedCache: {} };
  }
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function encodeUrlPath(p) {
  return "/" + p.split("/").map((seg) => encodeURIComponent(seg)).join("/");
}

function parseYouTube(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      return id ? { embed: `https://www.youtube.com/embed/${id}`, watch: url } : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = u.searchParams.get("v");
      if (v) return { embed: `https://www.youtube.com/embed/${v}`, watch: url };
      const list = u.searchParams.get("list");
      if (list) return { embed: `https://www.youtube.com/embed/videoseries?list=${list}`, watch: url };
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/);
      if (m) return { embed: `https://www.youtube.com/embed/${m[1]}`, watch: url };
    }
  } catch {
    return null;
  }
  return null;
}

function parseBilibili(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "player.bilibili.com") {
      const embed = new URL(u.toString());
      embed.protocol = "https:";
      if (!embed.searchParams.has("autoplay")) embed.searchParams.set("autoplay", "0");
      const bvid = embed.searchParams.get("bvid");
      const aid = embed.searchParams.get("aid");
      const watch = bvid
        ? `https://www.bilibili.com/video/${bvid}`
        : aid
          ? `https://www.bilibili.com/video/av${aid}`
          : url;
      return { embed: embed.toString(), watch };
    }
    if (host === "bilibili.com" || host === "m.bilibili.com") {
      const page = u.searchParams.get("p") || "1";
      const bvMatch = u.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
      if (bvMatch) {
        const bvid = bvMatch[1];
        return {
          embed: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&page=${encodeURIComponent(page)}&autoplay=0&high_quality=1`,
          watch: url,
        };
      }
      const avMatch = u.pathname.match(/\/video\/av(\d+)/i);
      if (avMatch) {
        const aid = avMatch[1];
        return {
          embed: `https://player.bilibili.com/player.html?aid=${encodeURIComponent(aid)}&page=${encodeURIComponent(page)}&autoplay=0&high_quality=1`,
          watch: url,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isTweetUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    return (host === "x.com" || host === "twitter.com") && /\/status\/\d+/.test(u.pathname);
  } catch {
    return false;
  }
}

export default function remarkObsidian() {
  const graph = loadGraph();
  const contentRoot = path.resolve("src/content/notes");

  return (tree, file) => {
    const relPath = file.path ? path.relative(contentRoot, file.path).split(path.sep).join("/") : "";
    const fileLinks = graph.linkMap[relPath] || {};
    const fileEmbeds = graph.embedMap[relPath] || {};

    visit(tree, "code", (node) => {
      if (typeof node.lang === "string" && node.lang) {
        const lower = node.lang.toLowerCase();
        node.lang = lower === "conf" ? "ini" : lower;
      }
    });

    visit(tree, "image", (node, index, parent) => {
      if (!parent || typeof index !== "number") return;
      const url = node.url || "";

      const yt = parseYouTube(url);
      if (yt) {
        parent.children[index] = {
          type: "html",
          value: `<div class="embed-video"><iframe src="${esc(yt.embed)}" title="${esc(node.alt || "YouTube video")}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe><p class="embed-fallback"><a href="${esc(yt.watch)}" target="_blank" rel="noopener noreferrer">YouTube: ${esc(yt.watch)}</a></p></div>`,
        };
        return;
      }

      const bili = parseBilibili(url);
      if (bili) {
        parent.children[index] = {
          type: "html",
          value: `<div class="embed-video"><iframe src="${esc(bili.embed)}" title="${esc(node.alt || "Bilibili video")}" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts" allowfullscreen></iframe><p class="embed-fallback"><a href="${esc(bili.watch)}" target="_blank" rel="noopener noreferrer">Bilibili: ${esc(bili.watch)}</a></p></div>`,
        };
        return;
      }

      if (isTweetUrl(url)) {
        const twitterHref = url.replace(/^https?:\/\/(?:www\.)?x\.com\//i, "https://twitter.com/");
        const authorMatch = url.match(/(?:x\.com|twitter\.com)\/([^/]+)\/status/);
        const label = authorMatch ? `X / Twitter (@${authorMatch[1]}): ${url}` : url;
        parent.children[index] = {
          type: "html",
          value: `<div class="embed-tweet"><blockquote class="twitter-tweet" data-dnt="true"><a href="${esc(twitterHref)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></blockquote></div>`,
        };
        return;
      }

      if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) {
        const decoded = (() => {
          try { return decodeURIComponent(url); } catch { return url; }
        })();
        const cleaned = decoded.replace(/^(?:\.\.\/|\.\/)+/, "");
        if (cleaned.startsWith("Attachments/")) {
          const mapped = graph.excalidrawSvgMap?.[cleaned] || cleaned;
          node.url = encodeUrlPath(mapped);
        }
      }
    });

    visit(tree, "text", (node, index, parent) => {
      if (!parent || typeof index !== "number" || !node.value.includes("[[")) return;

      const regex = /(!?)\[\[([^\]]+)\]\]/g;
      const parts = [];
      let lastIndex = 0;
      let match;

      while ((match = regex.exec(node.value)) !== null) {
        if (match.index > lastIndex) {
          parts.push({ type: "text", value: node.value.slice(lastIndex, match.index) });
        }

        const isEmbed = match[1] === "!";
        const inner = match[2];
        const [rawTargetWithAnchor, rawAlias] = inner.split("|");
        const [rawTarget, rawAnchor] = rawTargetWithAnchor.split("#");
        const target = rawTarget.trim();
        const alias = rawAlias?.trim();

        if (isEmbed) {
          const dest = fileEmbeds[target] || fileLinks[target];
          if (dest && dest.startsWith("Attachments/")) {
            const isExcalidraw = dest.endsWith(".excalidraw");
            const finalPath = graph.excalidrawSvgMap?.[dest] || dest;
            const src = encodeUrlPath(finalPath);
            const widthMatch = alias && /^\d+(?:x\d+)?$/.test(alias) ? alias.split("x")[0] : null;
            const widthAttr = widthMatch ? ` style="max-width:min(100%, ${widthMatch}px)"` : "";
            const alt = widthMatch ? path.basename(dest) : (alias || path.basename(dest));
            const cls = isExcalidraw ? "embed-img excalidraw-svg" : "embed-img";
            if (/\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(finalPath)) {
              parts.push({
                type: "html",
                value: `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy"${widthAttr} />`,
              });
            } else {
              parts.push({
                type: "html",
                value: `<a href="${esc(src)}" target="_blank" rel="noopener noreferrer">${esc(alt)}</a>`,
              });
            }
          } else {
            parts.push({ type: "text", value: alias || target });
          }
        } else {
          const dest = fileLinks[target];
          const noteMeta = dest ? graph.byPath[dest] : null;
          const display = alias || (noteMeta ? noteMeta.title : target.split("/").pop());
          if (noteMeta) {
            const href = `/${noteMeta.slug}${rawAnchor ? `#${encodeURIComponent(rawAnchor)}` : ""}`;
            parts.push({
              type: "html",
              value: `<a class="internal-link" href="${esc(href)}">${esc(display)}</a>`,
            });
          } else if (dest && dest.startsWith("Attachments/")) {
            parts.push({
              type: "html",
              value: `<a href="${esc(encodeUrlPath(dest))}">${esc(display)}</a>`,
            });
          } else {
            parts.push({
              type: "html",
              value: `<span class="unresolved-link">${esc(display)}</span>`,
            });
          }
        }

        lastIndex = regex.lastIndex;
      }

      if (parts.length > 0) {
        if (lastIndex < node.value.length) {
          parts.push({ type: "text", value: node.value.slice(lastIndex) });
        }
        parent.children.splice(index, 1, ...parts);
        return index + parts.length;
      }
    });
  };
}
