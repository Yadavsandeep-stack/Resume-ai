import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { getCareerOpsRoot } from "../path-resolver.mjs";
import migration from "./data-migration.cjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSupportRoot =
  process.env.CAREER_OPS_DESKTOP_USER_DATA?.trim() ||
  path.join(os.homedir(), "Library", "Application Support", "Resume Ai");
const dataRootConfig = path.join(appSupportRoot, "desktop-data-root.json");

function writeDataRootConfig(dataRoot) {
  fs.mkdirSync(appSupportRoot, { recursive: true });
  const content = JSON.stringify({ dataRoot: path.resolve(dataRoot) }, null, 2) + "\n";
  try {
    fs.writeFileSync(dataRootConfig, content, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const existing = JSON.parse(fs.readFileSync(dataRootConfig, "utf8"));
    if (path.resolve(existing.dataRoot) !== path.resolve(dataRoot)) {
      throw new Error("Resume Ai desktop data-root settings already point to another folder.");
    }
  }
}

if (process.platform !== "darwin" && !process.env.CAREER_OPS_DESKTOP_USER_DATA) {
  throw new Error("The Resume Ai desktop data migration is for macOS.");
}

if (fs.existsSync(dataRootConfig)) {
  const existing = JSON.parse(fs.readFileSync(dataRootConfig, "utf8"));
  if (typeof existing.dataRoot !== "string" || !existing.dataRoot.trim()) {
    throw new Error("Resume Ai desktop data-root settings are invalid.");
  }
  console.log("Keeping the existing Resume Ai desktop data root.");
} else {
  const explicit = process.env.CAREER_OPS_ROOT?.trim() || process.env.CAREER_OPS_DATA_DIR?.trim();
  if (explicit) {
    writeDataRootConfig(path.resolve(projectRoot, explicit));
    console.log("Keeping the configured Resume Ai data root.");
  } else {
    const resolvedRoot = getCareerOpsRoot();
    if (path.resolve(resolvedRoot) === projectRoot) {
      const result = migration.migrateUserData(projectRoot, appSupportRoot);
      writeDataRootConfig(appSupportRoot);
      console.log(
        "Copied " + result.copied + " Resume Ai user file(s) to Application Support; " +
        result.unchanged + " already matched. The checkout data was left untouched.",
      );
    } else {
      writeDataRootConfig(resolvedRoot);
      console.log("Keeping the data root selected by .career-ops-data.");
    }
  }
}
