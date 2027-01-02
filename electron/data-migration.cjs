const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const USER_PATHS = [
  "cv.md",
  "applications.md",
  "pipeline.md",
  ".career-ops-web",
  "config/ui-appearance.json",
  "article-digest.md",
  "portals.yml",
  "voice-dna.md",
  "config/profile.yml",
  "config/cv-facts.json",
  "modes/_profile.md",
  "modes/_custom.md",
  "modes/_brief.md",
  "writing-samples",
  "data",
  "documents",
  "jds",
  "reports",
  "output",
  "interview-prep",
  "batch/tracker-additions",
];

function isPlaceholder(name) {
  return name === ".gitkeep" || name === ".DS_Store";
}

function collectUserFiles(sourceRoot) {
  const files = [];

  function visit(absolutePath, relativePath) {
    const stat = fs.lstatSync(absolutePath);
    if (stat.isSymbolicLink()) {
      throw new Error("Resume Ai data migration does not follow symbolic links: " + relativePath);
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(absolutePath).sort()) {
        if (!isPlaceholder(entry)) {
          visit(path.join(absolutePath, entry), path.join(relativePath, entry));
        }
      }
      return;
    }
    if (!stat.isFile()) {
      throw new Error("Resume Ai data migration found an unsupported file: " + relativePath);
    }
    files.push(relativePath);
  }

  const rootDocuments = fs.readdirSync(sourceRoot).filter((name) => /\.(pdf|docx)$/i.test(name));
  for (const relativePath of [...USER_PATHS, ...rootDocuments]) {
    const absolutePath = path.join(sourceRoot, relativePath);
    if (fs.existsSync(absolutePath)) visit(absolutePath, relativePath);
  }
  return files.sort();
}

function hashFile(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function migrateUserData(sourceRoot, destinationRoot) {
  const files = collectUserFiles(sourceRoot);
  const conflicts = [];
  const pending = [];

  for (const relativePath of files) {
    const sourcePath = path.join(sourceRoot, relativePath);
    const destinationPath = path.join(destinationRoot, relativePath);
    let ancestor = destinationRoot;
    const parentParts = path.dirname(relativePath).split(path.sep).filter(Boolean);
    let blockedParent = false;
    if (fs.existsSync(ancestor)) {
      const rootStat = fs.lstatSync(ancestor);
      blockedParent = rootStat.isSymbolicLink() || !rootStat.isDirectory();
    }
    for (const part of parentParts) {
      ancestor = path.join(ancestor, part);
      if (fs.existsSync(ancestor)) {
        const parentStat = fs.lstatSync(ancestor);
        if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) blockedParent = true;
      }
    }
    if (blockedParent) {
      conflicts.push(relativePath);
      continue;
    }
    if (!fs.existsSync(destinationPath)) {
      pending.push(relativePath);
      continue;
    }
    const destinationStat = fs.lstatSync(destinationPath);
    if (!destinationStat.isFile() || destinationStat.isSymbolicLink()) {
      conflicts.push(relativePath);
      continue;
    }
    if (hashFile(sourcePath) !== hashFile(destinationPath)) {
      conflicts.push(relativePath);
    }
  }

  if (conflicts.length) {
    throw new Error(
      "Existing Resume Ai data differs in Application Support. No files were copied. " +
      "Resolve these paths before retrying: " + conflicts.join(", "),
    );
  }

  for (const relativePath of pending) {
    const sourcePath = path.join(sourceRoot, relativePath);
    const destinationPath = path.join(destinationRoot, relativePath);
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    try {
      fs.copyFileSync(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== "EEXIST" || hashFile(sourcePath) !== hashFile(destinationPath)) {
        throw error;
      }
    }
  }

  return { copied: pending.length, unchanged: files.length - pending.length };
}

module.exports = { migrateUserData };
