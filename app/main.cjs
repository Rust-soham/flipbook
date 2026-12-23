// Flipbook as a desktop app: a window on the local server, which it starts if needed. The server is left running
// when the window closes, because agents draw on the same board.
const { app, BrowserWindow, Menu, dialog, shell, session } = require("electron");
const { spawn, spawnSync } = require("node:child_process"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const ROOT = path.join(__dirname, ".."),
  URL_ = process.env.FLIPBOOK_URL || "http://localhost:3220",
  ORIGIN = new URL(URL_).origin,
  STATE = path.join(app.getPath("userData"), "window.json");
const up = async () => {
  try {
    return (await fetch(`${URL_}/api/agent/board`, { signal: AbortSignal.timeout(2500) })).ok;
  } catch {
    return false;
  }
};
/** The real Node, not Electron's: agent scripts run under Node's permission sandbox. A desktop launcher has no nvm on its PATH. */
const node = () => {
  const nvm = path.join(os.homedir(), ".nvm/versions/node"),
    n = (v) => v.slice(1).split(".").map(Number),
    inNvm = fs.existsSync(nvm)
      ? fs
          .readdirSync(nvm)
          .filter((v) => /^v\d/.test(v))
          .sort((a, b) => n(b)[0] - n(a)[0] || n(b)[1] - n(a)[1])
          .map((v) => path.join(nvm, v, "bin/node"))
      : [];
  return [...inNvm, ...(process.env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, "node"))].find(
    (f) => fs.existsSync(f),
  );
};
const start = async () => {
  if (await up()) return;
  const bin = node();
  if (!bin) throw new Error("Node.js was not found on this computer.");
  const own = [
    "--user",
    "-q",
    "--collect",
    "--unit=flipbook",
    `--working-directory=${ROOT}`,
    bin,
    "src/server/main.ts",
  ];
  const run = `/run/user/${process.getuid?.()}`,
    env = { ...process.env, XDG_RUNTIME_DIR: run, DBUS_SESSION_BUS_ADDRESS: `unix:path=${run}/bus` }; // a Windows shortcut does not set these
  if (spawnSync("systemd-run", own, { env }).status !== 0)
    spawn(bin, ["src/server/main.ts"], { cwd: ROOT, detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 80; i++) {
    if (await up()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`The board did not start. Try "npm start" in ${ROOT} to see why.`);
};
const web = (u) => {
  if (/^https?:\/\//.test(u)) shell.openExternal(u);
};
let win;
const open = async () => {
  let b = { width: 1440, height: 900 };
  try {
    b = { ...b, ...JSON.parse(fs.readFileSync(STATE, "utf8")) };
  } catch {
    /* first run */
  }
  win = new BrowserWindow({
    ...b,
    minWidth: 900,
    minHeight: 600,
    title: "Flipbook",
    backgroundColor: "#14161c",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (b.max) win.maximize();
  win.on("close", () => {
    try {
      fs.writeFileSync(STATE, JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() }));
    } catch {
      /* not worth stopping for */
    }
  });
  win.on("closed", () => (win = null));
  // Our page stays in this window. Everything else opens in the browser. Embeds are frames, so they are not affected.
  win.webContents.setWindowOpenHandler(({ url }) => {
    web(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (new URL(url).origin !== ORIGIN) {
      e.preventDefault();
      web(url);
    }
  });
  win.webContents.on("render-process-gone", () => win?.reload());
  for (;;) {
    try {
      await start();
      if (win) await win.loadURL(URL_);
      return;
    } catch (e) {
      if (!win) return;
      const { response } = await dialog.showMessageBox(win, {
        type: "error",
        message: "Flipbook could not open",
        detail: e.message,
        buttons: ["Try again", "Quit"],
        cancelId: 1,
      });
      if (response === 1) return app.quit();
    }
  }
};
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!win) return open();
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    const ok = (wc, permission, from) =>
      from && new URL(from).origin === ORIGIN
        ? ["media", "fullscreen", "clipboard-read", "clipboard-sanitized-write", "pointerLock"].includes(
            permission,
          )
        : permission === "fullscreen";
    session.defaultSession.setPermissionRequestHandler((wc, p, done, d) => done(ok(wc, p, d.requestingUrl)));
    session.defaultSession.setPermissionCheckHandler((wc, p, from) => ok(wc, p, from));
    // No zoom shortcuts here: Ctrl and plus, minus or 0 belong to the drawing.
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: "Flipbook",
          submenu: [
            { label: "Open in browser", click: () => web(URL_) },
            { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => win?.reload() },
            { role: "togglefullscreen", accelerator: "F11" },
            { role: "toggleDevTools" },
            { type: "separator" },
            { role: "quit" },
          ],
        },
        { role: "editMenu" },
      ]),
    );
    open();
  });
}
