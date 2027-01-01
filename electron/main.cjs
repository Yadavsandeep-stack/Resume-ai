const { app, BrowserWindow, dialog, Menu, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

app.setName("Resume Ai");
if (process.env.CAREER_OPS_DESKTOP_USER_DATA) {
  app.setPath("userData", path.resolve(process.env.CAREER_OPS_DESKTOP_USER_DATA));
}

let mainWindow = null;
let nextProcess = null;
let pdfProcess = null;
let quitting = false;
let quitComplete = false;
let serverUrl = null;
let serverLog = "";
let childStartError = null;

const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, "engine") : path.resolve(__dirname, "..");
const WEB_DIR = path.join(APP_ROOT, "web");
const USER_DATA_DIR = app.getPath("userData");
const DATA_ROOT_CONFIG = path.join(USER_DATA_DIR, "desktop-data-root.json");
const DESKTOP_BUILD_DIR = path.join(WEB_DIR, ".next-desktop");

function readStoredDataRoot() {
  try {
    const config = JSON.parse(fs.readFileSync(DATA_ROOT_CONFIG, "utf8"));
    return typeof config.dataRoot === "string" && config.dataRoot.trim()
      ? path.resolve(config.dataRoot)
      : null;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error("Resume Ai could not read its data-root settings: " + error.message);
  }
}

function runtimeEnvironment() {
  const env = {
    ...process.env,
    CAREER_OPS_CODE_ROOT: APP_ROOT,
    NEXT_TELEMETRY_DISABLED: "1",
  };

  if (app.isPackaged) {
    if (!env.CAREER_OPS_ROOT?.trim() && !env.CAREER_OPS_DATA_DIR?.trim()) {
      env.CAREER_OPS_ROOT = readStoredDataRoot() || USER_DATA_DIR;
    }
    env.PLAYWRIGHT_BROWSERS_PATH = path.join(process.resourcesPath, "playwright-browsers");
  }

  return env;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = require("node:net").createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

function appendLog(data) {
  serverLog = (serverLog + data.toString()).slice(-12000);
  process.stdout.write(data);
}

function launchChild(command, args, options, label) {
  const child = spawn(command, args, options);
  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);
  child.once("error", (error) => {
    childStartError = error;
    appendLog(label + " could not start: " + error.message + "\n");
  });
  return child;
}

function probe(url) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(Boolean(response.statusCode && response.statusCode < 500));
    });
    request.setTimeout(1500, () => request.destroy());
    request.once("error", () => resolve(false));
  });
}

async function waitForServer(child, url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (childStartError) {
      throw new Error("The Resume Ai server could not start: " + childStartError.message + "\n\n" + serverLog);
    }
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("The Resume Ai production server exited before becoming ready.\n\n" + serverLog);
    }
    if (await probe(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Resume Ai did not become ready within " + Math.round(timeoutMs / 1000) + " seconds.\n\n" + serverLog);
}

function loadNextCommand(port) {
  const env = runtimeEnvironment();
  env.PORT = String(port);
  env.HOSTNAME = "127.0.0.1";

  if (app.isPackaged) {
    const entry = path.join(DESKTOP_BUILD_DIR, "standalone", "server.js");
    if (!fs.existsSync(entry)) {
      throw new Error("The packaged Next.js server is missing. Run npm run desktop:build before packaging.");
    }
    const standaloneDir = path.dirname(entry);
    nextProcess = launchChild(process.execPath, [entry], {
      cwd: standaloneDir,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    }, "Next.js server");
  } else {
    const manifestPath = require.resolve("next/package.json", { paths: [WEB_DIR] });
    const nextPackage = require(manifestPath);
    const entry = path.resolve(path.dirname(manifestPath), nextPackage.bin.next);
    nextProcess = launchChild(process.execPath, [
      entry,
      "dev",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ], {
      cwd: WEB_DIR,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    }, "Next.js development server");
  }

  serverUrl = "http://127.0.0.1:" + port;
}

function startPdfServer() {
  const entry = path.join(APP_ROOT, "generate-pdf.mjs");
  if (!fs.existsSync(entry)) return;
  const env = runtimeEnvironment();
  env.CAREER_OPS_PDF_SHARED = "1";
  env.CAREER_OPS_PDF_SERVER_PROCESS = "1";
  pdfProcess = launchChild(process.execPath, [entry, "--pdf-server"], {
    cwd: APP_ROOT,
    env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  }, "PDF server");
}

function buildMenu() {
  const template = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openExternalUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      shell.openExternal(parsed.href);
    }
  } catch {
    // Ignore malformed or non-web URLs from the renderer.
  }
}

function createWindow() {
  if (mainWindow) {
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: "Resume Ai",
    backgroundColor: "#f6f4ef",
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalUrl(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url !== serverUrl && !url.startsWith(serverUrl + "/")) {
      event.preventDefault();
      openExternalUrl(url);
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.webContents.once("did-finish-load", () => {
    console.log("Resume Ai window loaded: " + serverUrl);
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadURL(serverUrl).catch((error) => {
    dialog.showErrorBox("Resume Ai could not open", error.message);
    app.quit();
  });
}

function saveDataRoot(dataRoot) {
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_ROOT_CONFIG, JSON.stringify({ dataRoot }, null, 2) + "\n", {
    flag: "wx", mode: 0o600,
  });
}

function migrateLegacyDesktopData() {
  if (process.env.CAREER_OPS_DESKTOP_USER_DATA) return false;
  const legacyDir = path.join(app.getPath("appData"), "Career Ops");
  if (legacyDir === USER_DATA_DIR || !fs.existsSync(legacyDir)) return false;

  const legacyConfig = path.join(legacyDir, "desktop-data-root.json");
  let legacyRoot = legacyDir;
  if (fs.existsSync(legacyConfig)) {
    const config = JSON.parse(fs.readFileSync(legacyConfig, "utf8"));
    if (typeof config.dataRoot !== "string" || !config.dataRoot.trim()) {
      throw new Error("The previous desktop data-root settings are invalid.");
    }
    legacyRoot = path.resolve(config.dataRoot);
  }

  if (legacyRoot !== legacyDir) {
    if (!fs.existsSync(legacyRoot)) throw new Error("The previous data folder is missing: " + legacyRoot);
    saveDataRoot(legacyRoot);
    return true;
  }

  const { migrateUserData } = require("./data-migration.cjs");
  const result = migrateUserData(legacyDir, USER_DATA_DIR);
  if (!result.copied && !result.unchanged && !fs.existsSync(legacyConfig)) return false;
  saveDataRoot(USER_DATA_DIR);
  return true;
}

async function initializeDesktopData() {
  if (!app.isPackaged || process.env.CAREER_OPS_ROOT?.trim() ||
      process.env.CAREER_OPS_DATA_DIR?.trim() || fs.existsSync(DATA_ROOT_CONFIG)) return true;

  if (migrateLegacyDesktopData()) return true;

  const choice = await dialog.showMessageBox({
    type: "question",
    title: "Set up Resume Ai",
    message: "Import data from an existing Resume Ai checkout?",
    detail: "Your files will be copied into " + USER_DATA_DIR + ". Existing files will never be replaced.",
    buttons: ["Import existing data", "Start fresh", "Cancel"],
    defaultId: 0,
    cancelId: 2,
  });
  if (choice.response === 2) return false;
  if (choice.response === 0) {
    const selected = await dialog.showOpenDialog({
      title: "Select your Resume Ai checkout or data folder",
      properties: ["openDirectory"],
    });
    if (selected.canceled) return false;
    let source = selected.filePaths[0];
    const marker = path.join(source, ".career-ops-data");
    if (fs.existsSync(marker)) {
      const value = fs.readFileSync(marker, "utf8").trim();
      if (value) source = path.resolve(source, value);
    }
    const { migrateUserData } = require("./data-migration.cjs");
    migrateUserData(source, USER_DATA_DIR);
  }
  saveDataRoot(USER_DATA_DIR);
  return true;
}

async function startApplication() {
  if (!(await initializeDesktopData())) { app.quit(); return; }
  const port = await freePort();
  loadNextCommand(port);
  startPdfServer();
  await waitForServer(nextProcess, serverUrl, 120000);
  buildMenu();
  createWindow();

  nextProcess.once("exit", (code, signal) => {
    if (!quitting) {
      const reason = signal ? "signal " + signal : "exit code " + code;
      dialog.showErrorBox("Resume Ai stopped", "The local web server ended with " + reason + ".");
      app.quit();
    }
  });
}

function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }, 4000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

app.on("before-quit", (event) => {
  if (quitComplete) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  Promise.all([stopChild(nextProcess), stopChild(pdfProcess)]).finally(() => {
    quitComplete = true;
    app.quit();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverUrl) createWindow();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => startApplication()).catch((error) => {
    dialog.showErrorBox("Resume Ai could not start", error.message);
    app.quit();
  });
}
