import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(projectRoot, "web");
const requireWeb = createRequire(path.join(webDir, "package.json"));
const nextManifestPath = requireWeb.resolve("next/package.json");
const nextPackage = requireWeb(nextManifestPath);
const nextEntry = path.resolve(path.dirname(nextManifestPath), nextPackage.bin.next);
const buildDirName = ".next-desktop";

const result = spawnSync(process.execPath, [nextEntry, "build", "--webpack"], {
  cwd: webDir,
  env: {
    ...process.env,
    BUILD_DIST: buildDirName,
    CAREER_OPS_DESKTOP_BUILD: "1",
    NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: "inherit",
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const buildDir = path.join(webDir, buildDirName);
const standaloneDir = path.join(buildDir, "standalone");
if (!fs.existsSync(path.join(standaloneDir, "server.js"))) {
  throw new Error("Next.js did not create the desktop standalone server.");
}

const staticSource = path.join(buildDir, "static");
if (fs.existsSync(staticSource)) {
  const staticDestination = path.join(standaloneDir, ".next", "static");
  fs.rmSync(staticDestination, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(staticDestination), { recursive: true });
  fs.cpSync(staticSource, staticDestination, { recursive: true });
}

const publicSource = path.join(webDir, "public");
if (fs.existsSync(publicSource)) {
  const publicDestination = path.join(standaloneDir, "public");
  fs.rmSync(publicDestination, { recursive: true, force: true });
  fs.cpSync(publicSource, publicDestination, { recursive: true });
}

console.log("Desktop Next.js production server is ready in web/" + buildDirName + "/standalone.");
