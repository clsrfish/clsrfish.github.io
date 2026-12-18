import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [srcDir, dstDir] = process.argv.slice(2);
if (!srcDir || !dstDir) {
  console.error("Usage: node prepare-content.mjs <vault-dir> <quartz-content-dir>");
  process.exit(1);
}

function obsidianEval(code) {
  const stdout = execFileSync("obsidian", ["eval", `code=${code}`], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
  const line = stdout.split(/\r?\n/).reverse().find((l) => l.startsWith("=> "));
  if (!line) {
    throw new Error("Unexpected obsidian eval output");
  }
  return JSON.parse(line.slice(3));
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Wait until Obsidian's metadataCache has indexed all markdown files in the vault.
const readyCode = `
const files = app.vault.getMarkdownFiles();
const indexed = files.filter(f => app.metadataCache.getFileCache(f) !== null).length;
JSON.stringify({ total: files.length, indexed, ready: files.length > 0 && indexed === files.length });
`;

let ready = false;
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    const status = obsidianEval(readyCode);
    if (status.ready) {
      ready = true;
      break;
    }
  } catch {
    // Obsidian IPC may still be warming up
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
const notes = [];
const attachments = new Set();
for (const f of mdFiles) {
  const cache = app.metadataCache.getFileCache(f);
  if (cache?.frontmatter?.publish !== true) continue;
  notes.push(f.path);
  const resolved = app.metadataCache.resolvedLinks[f.path] || {};
  for (const target of Object.keys(resolved)) {
    if (target.startsWith("Attachments/")) attachments.add(target);
  }
  for (const item of [...(cache.embeds || []), ...(cache.links || [])]) {
    const dest = app.metadataCache.getFirstLinkpathDest(item.link.split("#")[0], f.path);
    if (dest && dest.path.startsWith("Attachments/")) attachments.add(dest.path);
  }
}
JSON.stringify({ notes, attachments: [...attachments] });
`;

const { notes, attachments } = obsidianEval(queryCode);

fs.rmSync(dstDir, { recursive: true, force: true });
fs.mkdirSync(dstDir, { recursive: true });

for (const rel of [...notes, ...attachments]) {
  const srcPath = path.join(srcDir, rel);
  if (!fs.existsSync(srcPath)) continue;
  const outPath = path.join(dstDir, rel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.copyFileSync(srcPath, outPath);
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
console.log(`Prepared ${notes.length} published notes and ${attachments.length} referenced attachments via Obsidian CLI.`);
