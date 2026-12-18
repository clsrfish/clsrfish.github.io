import fs from "node:fs";
import path from "node:path";

const [srcDir, dstDir] = process.argv.slice(2);
if (!srcDir || !dstDir) {
  console.error("Usage: node prepare-content.mjs <vault-dir> <quartz-content-dir>");
  process.exit(1);
}

const PUBLISH_DIRS = ["Notes", "Categories"];
const EXCLUDED_NAMES = new Set(["AGENTS.md", "CLAUDE.md", "USER.md"]);

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function isPublishedMarkdown(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return false;
  return /^publish:\s*true\s*$/m.test(match[1]);
}

function normalizeTarget(raw) {
  let target = raw.trim();
  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1).trim();
  }
  // Drop alias/display text (|...) and heading/block anchor (#...) and query (?...)
  target = target.split("|")[0].split("#")[0].split("?")[0].trim();
  try {
    target = decodeURIComponent(target);
  } catch {
    // Keep raw target if percent-encoding is malformed
  }
  target = target.replace(/\\/g, "/").replace(/^(?:\.\.\/|\.\/|\/)+/, "");
  return target;
}

function collectReferences(markdown) {
  const refs = new Set();

  // Obsidian wikilinks & embeds: ![[target|alias]] or [[target#heading|alias]]
  for (const m of markdown.matchAll(/!?\[\[([^\]]+)\]\]/g)) {
    const t = normalizeTarget(m[1]);
    if (t) refs.add(t);
  }

  // Markdown links & images: ![alt](target "title") or [text](target)
  for (const m of markdown.matchAll(/!?\[[^\]]*\]\(([^)\r\n]+)\)/g)) {
    let raw = m[1].trim();
    if (!raw.startsWith("<")) {
      raw = raw.replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, "");
    }
    const t = normalizeTarget(raw);
    if (t && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) refs.add(t);
  }

  // Raw HTML src / href attributes
  for (const m of markdown.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const t = normalizeTarget(m[1]);
    if (t && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) refs.add(t);
  }

  return refs;
}

fs.rmSync(dstDir, { recursive: true, force: true });
fs.mkdirSync(dstDir, { recursive: true });

const pathRefs = new Set();
const bareRefs = new Set();
let publishedNotes = 0;

for (const folder of PUBLISH_DIRS) {
  const folderPath = path.join(srcDir, folder);
  for (const file of walk(folderPath)) {
    if (!file.endsWith(".md")) continue;
    if (EXCLUDED_NAMES.has(path.basename(file))) continue;

    const text = fs.readFileSync(file, "utf8");
    if (!isPublishedMarkdown(text)) continue;

    const rel = path.relative(srcDir, file);
    const outPath = path.join(dstDir, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.copyFileSync(file, outPath);
    publishedNotes++;

    for (const ref of collectReferences(text)) {
      if (ref.includes("/")) {
        pathRefs.add(ref);
      } else {
        bareRefs.add(ref);
      }
    }
  }
}

let copiedAttachments = 0;
const attachmentsRoot = path.join(srcDir, "Attachments");
for (const file of walk(attachmentsRoot)) {
  const relFromVault = path.relative(srcDir, file).split(path.sep).join("/");
  const relFromAtt = path.relative(attachmentsRoot, file).split(path.sep).join("/");
  const base = path.basename(file);

  let isReferenced = bareRefs.has(base) || pathRefs.has(relFromVault) || pathRefs.has(relFromAtt);
  if (!isReferenced) {
    for (const ref of pathRefs) {
      if (relFromVault.endsWith(`/${ref}`)) {
        isReferenced = true;
        break;
      }
    }
  }

  if (!isReferenced) continue;

  const outPath = path.join(dstDir, relFromVault);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.copyFileSync(file, outPath);
  copiedAttachments++;
}

fs.writeFileSync(
  path.join(dstDir, "index.md"),
  [
    "---",
    "title: Knowledgebase",
    "publish: true",
    "---",
    "Welcome to my knowledgebase. Browse notes by [tags](/tags) or explore the [graph](/graph).",
    "",
  ].join("\n"),
  "utf8"
);

// Only emit non-sensitive summary counts so public CI logs never leak private paths.
console.log(`Prepared ${publishedNotes} published notes and ${copiedAttachments} referenced attachments.`);
