import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, ".desktop-runtime", "engine");
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
const excluded = new Set([
  ".git", ".desktop-runtime", "node_modules", "release", "cv.md", "article-digest.md",
  "portals.yml", "voice-dna.md", ".career-ops-data", ".career-ops-web",
  "applications.md", "pipeline.md", "data", "documents", "jds",
  "reports", "output", "interview-prep", "writing-samples", "tests",
]);
const privatePaths = new Set([
  "config/profile.yml", "config/cv-facts.json", "config/ui-appearance.json", "modes/_profile.md",
  "modes/_custom.md", "modes/_brief.md", "batch/tracker-additions",
]);
// Git checkouts on Windows may represent these tracked links as text files.
// Package their shared content as ordinary files on every platform.
const skillLinks = new Set([
  ".antigravitycli", ".claude", ".grok", ".kimi", ".opencode", ".qwen",
].map(name => `${name}/skills/career-ops/SKILL.md`));
const copyOptions = {
  recursive: true,
  verbatimSymlinks: true,
  filter(source) {
    const rel = path.relative(root, source).split(path.sep).join("/");
    if (!rel) return true;
    if (skillLinks.has(rel)) return false;
    const parts = rel.split("/");
    if (parts.length === 1 && /\.(pdf|docx)$/i.test(rel)) return false;
    return !excluded.has(parts[0]) &&
      !parts.some(p => p === "node_modules" || p.startsWith(".env") || p.startsWith(".next")) &&
      !privatePaths.has(rel) && !rel.startsWith("electron/") && rel !== "electron";
  },
};
for (const entry of fs.readdirSync(root)) {
  if (!excluded.has(entry) && !entry.startsWith(".next")) {
    fs.cpSync(path.join(root, entry), path.join(target, entry), copyOptions);
  }
}
for (const link of skillLinks) {
  const destination = path.join(target, link);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, ".agents", "skills", "career-ops", "SKILL.md"), destination);
}
// Copy the production dependency closure without the development toolchain.
const npmArgs = ["ls", "--omit=dev", "--all", "--parseable"];
const npmCli = process.env.npm_execpath;
const dependencies = execFileSync(npmCli ? process.execPath : "npm", npmCli ? [npmCli, ...npmArgs] : npmArgs, {
  cwd: root, encoding: "utf8", shell: !npmCli && process.platform === "win32",
}).trim().split(/\r?\n/).slice(1);
for (const source of dependencies) {
  const destination = path.join(target, path.relative(root, source));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true, verbatimSymlinks: true });
}
const source = path.join(root, "web", ".next-desktop", "standalone");
const destination = path.join(target, "web", ".next-desktop", "standalone");
fs.cpSync(source, destination, { recursive: true, verbatimSymlinks: true });
const staticSource = path.join(root, "web", ".next-desktop", "static");
fs.cpSync(staticSource, path.join(destination, ".next-desktop", "static"), { recursive: true });
const publicSource = path.join(root, "web", "public");
if (fs.existsSync(publicSource)) fs.cpSync(publicSource, path.join(destination, "public"), { recursive: true });
console.log("Prepared desktop runtime at " + target);
