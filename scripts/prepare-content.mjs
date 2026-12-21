import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { excalidrawToSvg } from "./excalidraw-to-svg.mjs";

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

  linkMap[n.path] = perFileLinks;
  embedMap[n.path] = perFileEmbeds;
}

JSON.stringify({ notes, attachments: [...attachments], linkMap, embedMap, backlinks });
`;

const { notes, attachments, linkMap, embedMap, backlinks } = obsidianEval(queryCode);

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

const contentDir = path.join(projectDir, "src", "content", "notes");
const attachmentsOutDir = path.join(projectDir, "public", "Attachments");
const dataDir = path.join(projectDir, "src", "data");

fs.rmSync(contentDir, { recursive: true, force: true });
fs.rmSync(attachmentsOutDir, { recursive: true, force: true });
fs.rmSync(path.join(projectDir, ".astro"), { recursive: true, force: true });
fs.rmSync(path.join(projectDir, "node_modules", ".astro"), { recursive: true, force: true });
fs.mkdirSync(contentDir, { recursive: true });
fs.mkdirSync(attachmentsOutDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

const byPath = {};
const bySlug = {};
const tweetUrls = new Set();

for (const n of notes) {
  const srcPath = path.join(srcDir, n.path);
  if (!fs.existsSync(srcPath)) continue;
  const rawText = fs.readFileSync(srcPath, "utf8");
  const fmMatch = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const body = fmMatch ? rawText.slice(fmMatch[0].length) : rawText;

  const slug = deriveSlug(n.path, n.frontmatter);
  const title = deriveTitle(n.basename, n.frontmatter, body);
  const category = parseCategory(n.frontmatter);

  byPath[n.path] = {
    path: n.path,
    slug,
    title,
    category,
    folder: n.folder,
    description: typeof n.frontmatter.description === "string" ? n.frontmatter.description : "",
  };
  bySlug[slug] = byPath[n.path];

  const outPath = path.join(contentDir, n.path);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, rawText, "utf8");
}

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
      const svg = excalidrawToSvg(fs.readFileSync(srcPath, "utf8"));
      fs.writeFileSync(svgOut, svg, "utf8");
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

fs.writeFileSync(
  path.join(dataDir, "vault-graph.json"),
  JSON.stringify({ byPath, bySlug, linkMap, embedMap, backlinks, excalidrawSvgMap }, null, 2),
  "utf8"
);

console.log(
  `Prepared ${notes.length} published notes and ${attachments.length} referenced attachments (${convertedExcalidraw} Excalidraw -> SVG) via Obsidian CLI.`
);
