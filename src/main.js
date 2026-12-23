const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  nativeImage,
  ipcMain,
  session,
  dialog,
  screen,
} = require("electron");
const path = require("node:path");
const { History, Watcher } = require("./history");
const testing = process.argv.includes("--self-test");
let target, config, mac;
const { systemPreferences } = require("electron");
let win,
  tray,
  watch,
  registered = false,
  started = false,
  quitting = false;
const history = new History();
if (testing)
  app.setPath(
    "userData",
    require("node:fs").mkdtempSync(
      path.join(app.getPath("temp"), "clasp-test-"),
    ),
  );
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", () => show());
app.on("activate", () => show());
app.on("before-quit", () => {
  quitting = true;
});
app.on("will-quit", () => globalShortcut.unregisterAll());

function update(message = "", reset = false) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("state", {
    items: history.view(config.options.sort),
    active: watch.active,
    started,
    registered: registered || testing,
    persist: config.options.persist,
    searchMode: config.options.searchMode,
    limit: history.limit,
    shortcut: config.options.shortcut,
    auto: config.options.paste,
    message,
    reset,
  });
  tray.setToolTip(
    "Clasp · " + (watch.active ? "Recording clipboard" : "Paused"),
  );
}
function show(anchor = false) {
  if (!win || !watch) return;
  if (testing) return update("", true);
  if (!win.isFocused()) target = mac.front();
  const area = screen.getDisplayNearestPoint(
    screen.getCursorScreenPoint(),
  ).workArea;
  const b = tray.getBounds();
  const [w, h] = win.getSize();
  const x = anchor ? b.x + b.width / 2 : area.x + area.width / 2;
  win.setPosition(
    Math.round(Math.max(area.x, Math.min(x - w / 2, area.x + area.width - w))),
    Math.round(area.y + (anchor ? 6 : Math.max(0, (area.height - h) * 0.35))),
  );
  if (app.isHidden()) app.show();
  win.show();
  win.focus();
  update("", true);
}
function toggle() {
  win.isVisible() && win.isFocused() ? win.hide() : show();
}
function capture(clip) {
  if (!clip) return update("Skipped one copy");
  if (!config.options.captureKinds.includes(clip.kind)) return;
  if (clip.kind === "image") {
    const image = nativeImage.createFromBuffer(clip.data);
    if (image.isEmpty()) return update("Unsupported image");
    const { width, height } = image.getSize();
    if (width * height > 32000000) return update("Image too large");
    clip = {
      kind: "image",
      data: image.toPNG(),
      label: width + " × " + height,
      thumb: image
        .resize(width > height ? { width: 240 } : { height: 160 })
        .toDataURL(),
    };
  }
  if (history.add(clip)) {
    persist();
    update();
  } else if (clip.data.length) update("Skipped clip · check space or pins");
}
let saveTimer;
function persist() {
  if (testing || !config.options.persist) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      config.save(history);
    } catch {
      update("Could not save history");
    }
  }, 350);
}
function settings() {
  const opts = config.options;
  const change = (k, v) => {
    opts[k] = v;
    config.saveSettings();
    update();
  };
  const menu = Menu.buildFromTemplate([
    {
      label: "Skip next copy",
      enabled: watch.active,
      click: () => {
        watch.skip = true;
        update("Skipping next copy");
      },
    },
    {
      label: "Paste on selection",
      type: "checkbox",
      checked: opts.paste,
      click: () => change("paste", !opts.paste),
    },
    {
      label: "Remember history on this Mac",
      type: "checkbox",
      checked: opts.persist,
      click: () => {
        try {
          if (opts.persist) {
            config.forget();
            change("persist", false);
          } else {
            opts.persist = true;
            config.save(history);
            config.saveSettings();
            update("Encrypted history on");
          }
        } catch {
          opts.persist = false;
          update("Local storage unavailable");
        }
      },
    },
    {
      label: "Capture types",
      submenu: [
        ["text", "Text"],
        ["image", "Images"],
        ["files", "Files"],
      ].map(([kind, label]) => ({
        label,
        type: "checkbox",
        checked: opts.captureKinds.includes(kind),
        click: () =>
          change(
            "captureKinds",
            opts.captureKinds.includes(kind)
              ? opts.captureKinds.filter((k) => k !== kind)
              : [...opts.captureKinds, kind],
          ),
      })),
    },
    {
      label: "Start history when Clasp opens",
      type: "checkbox",
      checked: opts.autoStart,
      click: () => change("autoStart", !opts.autoStart),
    },
    {
      label: "Search",
      submenu: ["Smart", "Contains", "Prefix"].map((mode) => ({
        label: mode,
        type: "radio",
        checked: opts.searchMode === mode,
        click: () => change("searchMode", mode),
      })),
    },
    {
      label: "Sort recent items",
      submenu: ["Last copied", "First copied", "Most copied"].map((mode) => ({
        label: mode,
        type: "radio",
        checked: opts.sort === mode,
        click: () => change("sort", mode),
      })),
    },
    {
      label: "History limit",
      submenu: [30, 80, 200, 500].map((n) => ({
        label: String(n),
        type: "radio",
        checked: n === opts.limit,
        click: () => {
          if (history.items.filter((x) => x.pin).length > n)
            return update("Unpin items first");
          history.limit = n;
          while (history.items.length > n)
            history.items.splice(
              history.items.findLastIndex((x) => !x.pin),
              1,
            );
          change("limit", n);
          persist();
        },
      })),
    },
    {
      label: "Shortcut",
      submenu: ["Command+Shift+V", "Command+Shift+C", "Control+Option+V"].map(
        (key) => ({
          label: key,
          type: "radio",
          checked: key === opts.shortcut,
          click: () => {
            if (key === opts.shortcut && registered) return;
            if (!globalShortcut.register(key, toggle))
              return update("Shortcut unavailable");
            if (registered) globalShortcut.unregister(opts.shortcut);
            registered = true;
            change("shortcut", key);
          },
        }),
      ),
    },
    {
      label: "Ignored apps",
      submenu: [
        {
          label: "Ignore " + (target?.id || "previous app"),
          enabled:
            !!target?.id &&
            target.pid !== process.pid &&
            !opts.ignore.includes(target.id),
          click: () => change("ignore", [...opts.ignore, target.id]),
        },
        ...opts.ignore.map((id) => ({
          label: "Allow " + id,
          click: () =>
            change(
              "ignore",
              opts.ignore.filter((v) => v !== id),
            ),
        })),
      ],
    },
    {
      label: "Launch at login",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { label: "Quit Clasp", click: () => app.quit() },
  ]);
  menu.popup({ window: win });
}
function action(name, id) {
  if (name === "options") return settings();
  if (name === "clearAll") {
    history.items = [];
  }

  if (name === "rename" && typeof id?.alias === "string") {
    const pinned = history.items.find((x) => x.id === id.id && x.pin);
    if (pinned) pinned.alias = id.alias.trim().slice(0, 80);
  }
  const item = history.items.find((x) => x.id === id);
  if (name === "quit") return app.quit();
  if (name === "hide") return win.hide();
  if (name === "toggle") {
    watch.start(!watch.active);
    started = true;
  }
  if (name === "pin" && item) {
    const letters = "bdefghijklmnorstuwy";
    item.pin = item.pin
      ? false
      : [...letters].find((c) => !history.items.some((x) => x.pin === c)) ||
        true;
    if (!item.pin) delete item.alias;
  }
  if (name === "delete") history.remove(id);
  if (name === "clear") history.clear();
  if (["copy", "paste", "plain"].includes(name) && item) {
    const direct = !testing && (name !== "copy" || config.options.paste);
    const recipient = target?.pid;
    watch.copy(name === "plain" ? { ...item, rich: undefined } : item);
    const stamp = watch.seen;
    if (direct && !systemPreferences.isTrustedAccessibilityClient(false)) {
      return update("Copied · allow Accessibility for paste");
    }
    if (direct)
      setTimeout(() => {
        if (watch.board.count() !== stamp || !mac.paste(recipient)) {
          show();
          update("Paste cancelled · check destination");
        }
      }, 180);
    if (watch.active) history.add(item);
    if (!testing) {
      win.hide();
      app.hide();
    }
  }
  persist();
  update();
}
app
  .whenReady()
  .then(async () => {
    app.dock.hide();
    const board = require("./pasteboard")(testing);
    mac = require("./mac");
    config = require("./settings");
    if (!testing) config.load(history);
    else if (typeof mac.front().pid !== "number")
      throw Error("AppKit unavailable");
    if (!testing && process.argv.includes("--preferences")) {
      const result = require("./preferences")(process.argv, config, history, app, require("electron").safeStorage);
      console.log(JSON.stringify(result));
      app.quit();
      return;
    }
    watch = new Watcher(board, capture);
    if (!testing) {
      const read = board.read;
      board.read = () =>
        config.options.ignore.includes(mac.front().id) ? undefined : read();
      app.on("before-quit", () => {
        clearTimeout(saveTimer);
        try {
          config.save(history);
        } catch {}
      });
    }
    const privateSession = session.fromPartition("clasp-memory");
    privateSession.setPermissionRequestHandler((_, __, reply) => reply(false));
    privateSession.webRequest.onBeforeRequest(
      { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] },
      (_, cb) => cb({ cancel: true }),
    );
    win = new BrowserWindow({
      width: 472,
      height: 544,
      frame: false,
      show: false,
      resizable: false,
      alwaysOnTop: true,
      fullscreenable: false,
      backgroundColor: "#202023",
      title: "Clasp",
      webPreferences: {
        session: privateSession,
        preload: path.join(__dirname, "preload.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
        spellcheck: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide();
      }
    });
    win.on("blur", () => {
      if (!testing && started) win.hide();
    });
    const icon = nativeImage.createFromPath(
      path.join(__dirname, "trayTemplate.png"),
    );
    icon.setTemplateImage(true);
    tray = new Tray(icon.resize({ width: 18, height: 18 }));
    tray.on("click", (e) => {
      if (e.altKey && e.shiftKey) {
        watch.skip = true;
        update("Skipping next copy");
        return;
      }
      if (e.altKey) return action("toggle");
      win.isVisible() && win.isFocused() ? win.hide() : show(true);
    });
    tray.on("right-click", () =>
      tray.popUpContextMenu(
        Menu.buildFromTemplate([
          { label: "Show Clasp", click: () => show(true) },
          {
            label: watch.active ? "Pause capture" : "Start capture",
            click: () => action("toggle"),
          },
          { type: "separator" },
          { label: "Quit Clasp", click: () => app.quit() },
        ]),
      ),
    );
    ipcMain.on("act", (event, name, id) => {
      if (event.sender !== win.webContents) return;
      try {
        action(name, id);
      } catch {
        update("Clipboard unavailable · try again");
      }
    });
    if (!testing)
      registered = globalShortcut.register(config.options.shortcut, toggle);
    await win.loadFile(path.join(__dirname, "index.html"));
    if (testing) {
      try {
        await require("../test/smoke")({
          board,
          win,
          watch,
          history,
          show,
          nativeImage,
          update,
        });
        console.log("PASS Clasp self-test");
      } catch (e) {
        console.error(e);
        process.exitCode = 1;
      } finally {
        board.dispose();
        app.exit(process.exitCode || 0);
      }
      return;
    }
    if (config.options.autoStart) {
      watch.start(true);
      started = true;
      update();
    } else show();
    setInterval(() => {
      try {
        watch.tick();
      } catch {
        watch.active = false;
        update("Capture paused · clipboard unavailable");
      }
    }, 350);
  })
  .catch((e) => {
    console.error(e);
    if (!testing)
      dialog.showErrorBox("Clasp", "Could not start. Check the local build.");
    app.exit(1);
  });
