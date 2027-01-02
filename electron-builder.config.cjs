const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const projectRoot = __dirname;
const executable = chromium.executablePath();
const pathParts = path.resolve(executable).split(path.sep);
const chromiumIndex = pathParts.findIndex((part) => /^chromium-\d+$/.test(part));
if (chromiumIndex < 0) {
  throw new Error("Could not identify the Playwright Chromium revision. Run npx playwright install chromium.");
}
const browserRoot = pathParts.slice(0, chromiumIndex).join(path.sep) || path.parse(executable).root;
const chromiumDir = pathParts[chromiumIndex];
const headlessDir = chromiumDir.replace(/^chromium-/, "chromium_headless_shell-");
if (!fs.existsSync(path.join(browserRoot, chromiumDir)) || !fs.existsSync(path.join(browserRoot, headlessDir))) {
  throw new Error("Playwright Chromium is not installed. Run npx playwright install chromium.");
}

module.exports = {
  appId: "org.careerops.desktop",
  npmRebuild: false,
  productName: "Resume Ai",
  artifactName: "Resume-Ai-${version}-${os}-${arch}.${ext}",
  directories: {
    output: process.env.CAREER_OPS_DESKTOP_OUTPUT
      ? path.resolve(process.env.CAREER_OPS_DESKTOP_OUTPUT)
      : path.join(projectRoot, "release"),
  },
  files: ["electron/main.cjs", "electron/data-migration.cjs"],
  // electron-builder omits node_modules from the extraResources directory copy.
  // Core scripts run outside app.asar and need their production dependencies.
  afterPack: async ({ packager, appOutDir }) => {
    const resources = packager.getResourcesDir(appOutDir);
    fs.cpSync(path.join(projectRoot, ".desktop-runtime", "engine", "node_modules"),
      path.join(resources, "engine", "node_modules"), { recursive: true, verbatimSymlinks: true });
  },
  extraResources: [
    { from: ".desktop-runtime/engine", to: "engine" },
    {
      from: browserRoot,
      to: "playwright-browsers",
      filter: [chromiumDir + "/**", headlessDir + "/**"],
    },
  ],
  mac: {
    category: "public.app-category.productivity",
    icon: "electron/assets/icon.icns",
    target: ["dmg"],
  },
  win: {
    icon: "electron/assets/icon.ico",
    target: ["nsis"],
  },
  linux: {
    icon: "docs/logo.png",
    category: "Utility",
    target: ["AppImage", "deb", "pacman"],
  },
  pacman: {
    compression: "zstd",
    artifactName: "Resume-Ai-${version}-arch-${arch}.pkg.tar.zst",
  },
  dmg: {
    title: "Resume Ai",
  },
};
