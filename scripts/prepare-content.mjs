import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import excalirender from "excalirender";
import { dump as yamlDump } from "js-yaml";

const [srcDir, projectDir = process.cwd()] = process.argv.slice(2);
if (!srcDir) {
  console.error("Usage: node scripts/prepare-content.mjs <vault-dir> [astro-project-dir]");
  process.exit(1);
}

function obsidianEval(code) {
  const stdout = execFileSync("obsidian", ["eval", `code=${code}`], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
  const line = stdout.split(/\r?\n/).reverse().find((l) => l.startsWith("=> "));
  if (!line) throw new Error("Unexpected obsidian eval output");
  return JSON.parse(line.slice(3));
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Wait for Obsidian's metadataCache to index all markdown files.
const readyCode = `
const files = app.vault.getMarkdownFiles();
const indexed = files.filter(f => app.metadataCache.getFileCache(f) !== null).length;
JSON.stringify({ total: files.length, indexed, ready: files.length > 0 && indexed === files.length });
`;

let ready = false;
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    if (obsidianEval(readyCode).ready) {
      ready = true;
      break;
    }
  } catch {
    // Obsidian IPC warming up
  }
  sleep(1000);
}
if (!ready) {
  console.error("Obsidian metadataCache did not finish indexing within 60s");
  process.exit(1);
}

const queryCode = `
const EXCLUDED = new Set(["AGENTS.md", "CLAUDE.md", "USER.md"]);
const mdFiles = app.vault.getMarkdownFiles().filter(f =>
  (f.path.startsWith("Notes/") || f.path.startsWith("Categories/")) &&
  !EXCLUDED.has(f.name)
);

const publishedSet = new Set();
const notes = [];
for (const f of mdFiles) {
  const cache = app.metadataCache.getFileCache(f);
  if (cache?.frontmatter?.publish !== true) continue;
  publishedSet.add(f.path);
  notes.push({
    path: f.path,
    basename: f.basename,
    folder: f.path.split("/")[0],
    frontmatter: cache.frontmatter || {},
  });
}

const attachments = new Set();
const linkMap = {};
const backlinks = {};
const embedMap = {};
const coverMap = {};

for (const n of notes) {
  const f = app.vault.getAbstractFileByPath(n.path);
  const cache = app.metadataCache.getFileCache(f) || {};
  const perFileLinks = {};
  const perFileEmbeds = {};

  const resolved = app.metadataCache.resolvedLinks[n.path] || {};
  for (const target of Object.keys(resolved)) {
    if (target.startsWith("Attachments/")) attachments.add(target);
  }

  for (const item of cache.links || []) {
    const rawLink = item.link.split("#")[0];
    const dest = app.metadataCache.getFirstLinkpathDest(rawLink, n.path);
    if (!dest) continue;
    if (publishedSet.has(dest.path)) {
      perFileLinks[rawLink] = dest.path;
      if (!backlinks[dest.path]) backlinks[dest.path] = [];
      if (!backlinks[dest.path].includes(n.path)) backlinks[dest.path].push(n.path);
    } else if (dest.path.startsWith("Attachments/")) {
      attachments.add(dest.path);
      perFileLinks[rawLink] = dest.path;
    }
  }

  for (const item of cache.embeds || []) {
    const rawLink = item.link.split("#")[0];
    const dest = app.metadataCache.getFirstLinkpathDest(rawLink, n.path);
    if (!dest) continue;
    if (dest.path.startsWith("Attachments/")) {
      attachments.add(dest.path);
      perFileEmbeds[rawLink] = dest.path;
    } else if (publishedSet.has(dest.path)) {
      perFileEmbeds[rawLink] = dest.path;
    }
  }

  const rawCover = n.frontmatter?.cover;
  if (typeof rawCover === "string" && rawCover.trim()) {
    const trimmed = rawCover.trim();
    if (/^https?:\\/\\//i.test(trimmed)) {
      coverMap[n.path] = trimmed;
    } else {
      const wikiMatch = trimmed.match(/^!?\\[\\[([^\\]|#]+)/);
      const candidate = (wikiMatch ? wikiMatch[1] : trimmed).replace(/^(?:\\.\\.\\/|\\.\\/)+/, "").trim();
      const dest = app.metadataCache.getFirstLinkpathDest(candidate, n.path);
      if (dest && dest.path.startsWith("Attachments/")) {
        attachments.add(dest.path);
        coverMap[n.path] = dest.path;
      } else if (candidate.startsWith("Attachments/")) {
        attachments.add(candidate);
        coverMap[n.path] = candidate;
      }
    }
  }

  linkMap[n.path] = perFileLinks;
  embedMap[n.path] = perFileEmbeds;
}

JSON.stringify({ notes, attachments: [...attachments], linkMap, embedMap, backlinks, coverMap });
`;

const { notes, attachments, linkMap, embedMap, backlinks, coverMap } = obsidianEval(queryCode);

function deriveTitle(basename, fm, body) {
  if (typeof fm.title === "string" && fm.title.trim()) return fm.title.trim();
  const h1 = body.match(/^#\s+(.+?)\s*$/m);
  if (h1) return h1[1].trim();
  return basename.replace(/^\d{4}-\d{2}-\d{2}-/, "");
}

function deriveSlug(notePath, fm) {
  if (typeof fm.permalink === "string" && fm.permalink.trim()) {
    return fm.permalink.trim().replace(/^\/+|\/+$/g, "");
  }
  return notePath.replace(/\.md$/, "");
}

function parseCategory(fm) {
  const raw = fm.category;
  if (typeof raw !== "string") return null;
  const m = raw.match(/\[\[(?:Categories\/)?([^\]|]+)/);
  return m ? m[1].trim() : raw.trim() || null;
}

function normalizeTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean);
  if (typeof raw === "string") return [raw.trim()].filter(Boolean);
  return [];
}

function toIsoDate(val) {
  if (!val) return undefined;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function encodeUrlPath(p) {
  return "/" + p.split("/").map((seg) => encodeURIComponent(seg)).join("/");
}

function stripDuplicateLeadingH1(body, title) {
  const match = body.match(/^\s*#\s+(.+?)\s*(?:\r?\n|$)/);
  if (match && match[1].trim() === title.trim()) {
    return body.slice(match[0].length).replace(/^\r?\n/, "");
  }
  return body;
}

const contentDir = path.join(projectDir, "src", "content", "docs");
const attachmentsOutDir = path.join(projectDir, "public", "Attachments");
const dataDir = path.join(projectDir, "src", "data");

fs.rmSync(contentDir, { recursive: true, force: true });
fs.rmSync(path.join(projectDir, "src", "content", "notes"), { recursive: true, force: true });
fs.rmSync(attachmentsOutDir, { recursive: true, force: true });
fs.rmSync(path.join(projectDir, ".astro"), { recursive: true, force: true });
fs.rmSync(path.join(projectDir, "node_modules", ".astro"), { recursive: true, force: true });
fs.mkdirSync(contentDir, { recursive: true });
fs.mkdirSync(attachmentsOutDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

let convertedExcalidraw = 0;
const excalidrawSvgMap = {};

for (const rel of attachments) {
  const srcPath = path.join(srcDir, rel);
  if (!fs.existsSync(srcPath)) continue;

  if (rel.endsWith(".excalidraw")) {
    const svgRel = `${rel}.svg`;
    const svgOut = path.join(projectDir, "public", svgRel);
    fs.mkdirSync(path.dirname(svgOut), { recursive: true });
    try {
      await excalirender(srcPath, { output: svgOut });
      excalidrawSvgMap[rel] = svgRel;
      convertedExcalidraw++;
    } catch {
      const outPath = path.join(projectDir, "public", rel);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.copyFileSync(srcPath, outPath);
    }
  } else {
    const outPath = path.join(projectDir, "public", rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.copyFileSync(srcPath, outPath);
  }
}

const byPath = {};
const bySlug = {};
const notesForSidebar = [];

for (const n of notes) {
  const srcPath = path.join(srcDir, n.path);
  if (!fs.existsSync(srcPath)) continue;
  const rawText = fs.readFileSync(srcPath, "utf8");
  const fmMatch = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const rawBody = fmMatch ? rawText.slice(fmMatch[0].length) : rawText;

  const slug = deriveSlug(n.path, n.frontmatter);
  const title = deriveTitle(n.basename, n.frontmatter, rawBody);
  const category = parseCategory(n.frontmatter);
  const description = typeof n.frontmatter.description === "string" ? n.frontmatter.description.trim() : "";
  const tags = normalizeTags(n.frontmatter.tags);
  const created = toIsoDate(n.frontmatter.created);
  const updated = toIsoDate(n.frontmatter.updated) ?? created;

  let cover;
  const resolvedCover = coverMap[n.path];
  if (resolvedCover) {
    if (/^https?:\/\//i.test(resolvedCover)) {
      cover = resolvedCover;
    } else {
      const finalCoverPath = excalidrawSvgMap[resolvedCover] || resolvedCover;
      cover = encodeUrlPath(finalCoverPath);
    }
  }

  byPath[n.path] = {
    path: n.path,
    slug,
    title,
    category,
    folder: n.folder,
    description,
    cover: cover ?? null,
    created: created ?? null,
    updated: updated ?? null,
  };
  bySlug[slug] = byPath[n.path];

  if (n.folder === "Notes") {
    notesForSidebar.push({
      title,
      slug,
      category: category || "未分类",
      sortTime: new Date(created ?? updated ?? 0).getTime(),
    });
  }

  const starlightFm = {
    title,
    slug,
    ...(description ? { description } : {}),
    ...(category ? { category } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(created ? { created } : {}),
    ...(updated ? { updated } : {}),
    ...(cover ? { cover } : {}),
    relPath: n.path,
    folder: n.folder,
  };

  const body = stripDuplicateLeadingH1(rawBody, title);
  const serialized = `---\n${yamlDump(starlightFm, { lineWidth: -1 })}---\n\n${body}`;

  const outPath = path.join(contentDir, n.path);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, serialized, "utf8");
}

const CATEGORY_ORDER = ["Projects", "Areas", "Resources", "Archive"];
const grouped = new Map();
for (const item of notesForSidebar) {
  if (!grouped.has(item.category)) grouped.set(item.category, []);
  grouped.get(item.category).push(item);
}

const orderedCategories = [...grouped.keys()].sort((a, b) => {
  const ia = CATEGORY_ORDER.indexOf(a);
  const ib = CATEGORY_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, "zh-CN");
});

const sidebar = [
  {
    label: "导览",
    items: [
      { label: "首页", link: "/" },
      { label: "全部笔记", link: "/notes/" },
      { label: "分类总览", link: "/categories/" },
      { label: "标签云", link: "/tags/" },
    ],
  },
  ...orderedCategories.map((cat) => {
    const items = grouped
      .get(cat)
      .sort((a, b) => b.sortTime - a.sortTime)
      .map((item) => ({
        label: item.title,
        link: `/${item.slug}/`,
      }));
    return {
      label: `${cat} (${items.length})`,
      collapsed: true,
      items,
    };
  }),
];

fs.writeFileSync(
  path.join(dataDir, "vault-graph.json"),
  JSON.stringify({ byPath, bySlug, linkMap, embedMap, backlinks, excalidrawSvgMap }, null, 2),
  "utf8"
);

fs.writeFileSync(
  path.join(dataDir, "sidebar.json"),
  JSON.stringify(sidebar, null, 2),
  "utf8"
);

console.log(
  `Prepared ${notes.length} published notes and ${attachments.length} referenced attachments (${convertedExcalidraw} Excalidraw -> SVG) via Obsidian CLI.`
);
