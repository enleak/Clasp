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
const { Watcher } = require("./history");
const testing = process.argv.includes("--self-test");
let target, config, mac;
const { systemPreferences } = require("electron");
let win,
  tray,
  watch,
  registered = false,
  started = false,
  quitting = false;
const { Session } = require("./session");
const {
  excluded,
  sensitive,
  plainFor,
  validKey,
  joinText,
} = require("./policy");
const { transform } = require("./tools");
const { recognize } = require("./vision");
const flow = new Session();
let history = flow.current;
const icons = new Map();
let nextScan = [],
  scanning = false,
  queueRegistered = false;
function iconFor(source) {
  if (!source?.id || !source.path || icons.has(source.id)) return;
  if (icons.size >= 100) icons.delete(icons.keys().next().value);
  icons.set(source.id, null);
  app
    .getFileIcon(source.path, { size: "small" })
    .then((icon) => {
      icons.set(source.id, icon.resize({ width: 18, height: 18 }).toDataURL());
      if (win?.isVisible()) update();
    })
    .catch(() => icons.delete(source.id));
}
async function scanNext() {
  if (scanning) return;
  scanning = true;
  try {
    while (nextScan.length) {
      const { id, manual, owner } = nextScan.shift();
      if (owner !== history) continue;
      const current = owner.items.find((x) => x.id === id);
      if (!current || current.kind !== "image") continue;
      try {
        let result;
        try {
          result = await recognize(current.data);
        } catch (error) {
          if (
            owner !== history ||
            !owner.items.includes(current) ||
            (!manual && !config.options.recognition)
          )
            continue;
          if (testing)
            console.warn("Retrying image recognition", error.message);
          result = await recognize(current.data);
        }
        const item = owner.items.find((x) => x.id === id);
        if (
          !item ||
          owner !== history ||
          (!manual && !config.options.recognition)
        )
          continue;
        const hidden =
          config.options.shield &&
          [result.ocr, ...result.codes].some(sensitive);
        Object.assign(item, hidden ? { ocr: "", codes: [] } : result);
        persist();
        update(
          hidden
            ? "Sensitive recognition result skipped"
            : manual && !result.ocr && !result.codes.length
              ? "No text or QR detected"
              : "",
        );
      } catch (error) {
        if (testing) console.error(error.message);
        if (owner === history) update("Image recognition unavailable");
      }
    }
  } finally {
    scanning = false;
  }
}
function scan(id, manual = false) {
  if (!nextScan.some((x) => x.id === id && x.owner === history))
    nextScan.push({ id, owner: history, manual });
  scanNext();
}
function prune() {
  const hours = config.options.expiryHours;
  const count = flow.saved.prune(Date.now(), hours);
  const privateCount = flow.private && history.prune(Date.now(), hours);
  if (count) persist();
  if (count || privateCount) update();
}
function replaceKey(key, value) {
  if (!["shortcut", "pauseKey", "queueKey"].includes(key)) return;
  const opts = config.options;
  if (value === opts[key]) return;
  if (
    (!value && key === "shortcut") ||
    (value &&
      (!validKey(value) ||
        ["shortcut", "pauseKey", "queueKey"].some(
          (other) => opts[other] === value,
        )))
  )
    return update("Choose a different shortcut");
  const handler =
    key === "shortcut"
      ? toggle
      : key === "queueKey"
        ? pasteNext
        : () => action("toggle");
  const needs = key !== "queueKey" || flow.queue.length;
  if (!testing && value) {
    if (!globalShortcut.register(value, handler))
      return update("Shortcut unavailable");
    if (!needs) globalShortcut.unregister(value);
  }
  if (!testing && opts[key] && globalShortcut.isRegistered(opts[key]))
    globalShortcut.unregister(opts[key]);
  if (key === "shortcut") registered = true;
  if (key === "queueKey") queueRegistered = !!(value && needs);
  opts[key] = value;
  config.saveSettings();
  update("Shortcut saved");
}
function syncQueue() {
  flow.reconcile();
  if (testing) return;
  if (!flow.queue.length && queueRegistered) {
    globalShortcut.unregister(config.options.queueKey);
    queueRegistered = false;
  }
  if (flow.queue.length && !queueRegistered && config.options.queueKey)
    queueRegistered = globalShortcut.register(
      config.options.queueKey,
      pasteNext,
    );
}
let pendingPaste = false,
  previousCapture;
function pasteNext() {
  if (pendingPaste || !flow.queue.length) return;
  const dest = win.isFocused() ? target : mac.front();
  const item = history.items.find((x) => x.id === flow.queue[0]);
  if (!item) return update("Queue changed");
  deliver(item, "paste", dest, true);
}
function deliver(item, mode, dest = target, queued = false) {
  if (pendingPaste) return;
  const direct =
    !testing &&
    (mode === "paste" ||
      mode === "plain" ||
      (mode === "copy" && config.options.paste));
  const payload = plainFor(item, mode, dest?.id, config.options);
  if (
    direct &&
    (!dest?.pid ||
      dest.pid === process.pid ||
      !systemPreferences.isTrustedAccessibilityClient(false))
  ) {
    if (!queued) watch.copy(payload);
    show();
    return update(
      queued
        ? "Queue paused · allow Accessibility"
        : "Copied · allow Accessibility for paste",
    );
  }
  if (!direct || !queued) watch.copy(payload);
  const stamp = watch.seen;
  const owner = history;
  if (direct) {
    pendingPaste = true;
    setTimeout(() => {
      pendingPaste = false;
      try {
        if (
          owner !== history ||
          mac.front().pid !== dest.pid ||
          (queued ? flow.queue[0] !== item.id : watch.board.count() !== stamp)
        )
          throw Error();
        if (queued) watch.copy(payload);
        if (!mac.paste(dest.pid)) throw Error();
        if (queued) {
          flow.queue.shift();
          update();
        }
      } catch {
        show();
        update("Paste cancelled · check destination");
      }
    }, 180);
  } else if (queued) flow.queue.shift();
  if (!queued && watch.active && item.id) history.add(item);
  if (!testing) {
    win.hide();
    app.hide();
  }
  persist();
  update();
}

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
  syncQueue();
  tray.setToolTip(
    "Clasp · " +
      (flow.private ? "Private · " : "") +
      (watch.active ? "Recording" : "Paused") +
      (flow.queue.length ? " · " + flow.queue.length + " queued" : ""),
  );
  if (!testing && !win.isVisible() && !reset) return;
  win.webContents.send("state", {
    icons: Object.fromEntries(
      [...icons].filter(([id]) =>
        history.items.some((x) => x.source?.id === id),
      ),
    ),
    queue: flow.queue,
    queueKey: config.options.queueKey,
    pauseKey: config.options.pauseKey,
    resumeAt: flow.resumeAt,
    private: flow.private,
    developer: config.options.developer,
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
  if (clip?.kind === "text" && config.options.shield && sensitive(clip.data))
    return update("Sensitive copy skipped");
  if (!clip) return update("Skipped one copy");
  if (!config.options.captureKinds.includes(clip.kind)) return;
  if (clip.kind === "image") {
    const image = nativeImage.createFromBuffer(clip.data);
    if (image.isEmpty()) return update("Unsupported image");
    const { width, height } = image.getSize();
    if (width * height > 32000000) return update("Image too large");
    clip = {
      kind: "image",
      source: clip.source,
      data: image.toPNG(),
      label: width + " × " + height,
      thumb: image
        .resize(width > height ? { width: 240 } : { height: 160 })
        .toDataURL(),
    };
  }
  if (history.add(clip)) {
    if (clip.kind === "image" && config.options.recognition)
      scan(history.items[0].id);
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
      config.save(flow.saved);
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
  const toggleOption = (label, key, enabled = true) => ({
    label,
    enabled,
    type: "checkbox",
    checked: !!opts[key],
    click: () => change(key, !opts[key]),
  });
  const choices = (label, key, values) => ({
    label,
    submenu: values.map(([value, name]) => ({
      label: name,
      type: "radio",
      checked: opts[key] === value,
      click: () => {
        if (key === "limit") {
          if (flow.saved.items.filter((x) => x.pin).length > value)
            return update("Unpin items first");
          flow.saved.limit = value;
          while (flow.saved.items.length > value)
            flow.saved.items.splice(
              flow.saved.items.findLastIndex((x) => !x.pin),
              1,
            );
          persist();
        }
        change(key, value);
        if (key === "expiryHours") prune();
      },
    })),
  });
  const appRules = (label, key) => ({
    label,
    submenu: [
      {
        label: "Add " + (target?.name || "previous app"),
        enabled:
          !!target?.id &&
          target.pid !== process.pid &&
          !opts[key].includes(target.id),
        click: () => change(key, [...opts[key], target.id]),
      },
      ...opts[key].map((id) => ({
        label: "Remove " + id,
        click: () =>
          change(
            key,
            opts[key].filter((x) => x !== id),
          ),
      })),
    ],
  });
  const hours = [
    [0, "Never"],
    [1, "1 hour"],
    [24, "1 day"],
    [168, "7 days"],
    [720, "30 days"],
  ];
  const sep = { type: "separator" };
  const menu = Menu.buildFromTemplate([
    {
      label: "Keyboard shortcuts…",
      click: () => win.webContents.send("panel", "keys"),
    },
    toggleOption("Paste on selection", "paste"),
    appRules("Paste as plain text in", "plainApps"),
    {
      label: "Capture",
      submenu: [
        ...[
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
        sep,
        toggleOption("Read text and QR codes in new images", "recognition"),
        {
          label: "Scan existing images",
          enabled: history.items.some((x) => x.kind === "image"),
          click: () =>
            history.items
              .filter((x) => x.kind === "image")
              .forEach((x) => scan(x.id, true)),
        },
      ],
    },
    {
      label: "Search and history",
      submenu: [
        choices(
          "Match",
          "searchMode",
          ["Smart", "Contains", "Prefix"].map((v) => [v, v]),
        ),
        choices(
          "Sort",
          "sort",
          ["Last copied", "First copied", "Most copied"].map((v) => [v, v]),
        ),
        {
          ...choices(
            "History limit",
            "limit",
            [30, 80, 200, 500].map((v) => [v, String(v)]),
          ),
          enabled: !flow.private,
        },
        {
          label: "Remember history on this Mac",
          enabled: !flow.private,
          type: "checkbox",
          checked: opts.persist,
          click: () => {
            try {
              if (opts.persist) {
                config.forget();
                change("persist", false);
              } else {
                opts.persist = true;
                config.save(flow.saved);
                config.saveSettings();
                update("Encrypted history on");
              }
            } catch {
              opts.persist = false;
              update("Local storage unavailable");
            }
          },
        },
      ],
    },
    toggleOption("Show developer tools", "developer"),
    sep,
    {
      label: flow.private ? "End private session" : "Start private session",
      click: () => action("private"),
    },
    {
      label: "Skip next copy",
      enabled: watch.active,
      click: () => {
        watch.skip = true;
        update("Skipping next copy");
      },
    },
    {
      label: "Pause for",
      enabled: watch.active,
      submenu: [5, 15, 30].map((n) => ({
        label: n + " minutes",
        click: () => action("pauseFor", n),
      })),
    },
    {
      label: "Privacy",
      submenu: [
        toggleOption("Skip likely secrets and passcodes", "shield"),
        toggleOption("Exclude known password managers", "excludePasswords"),
        appRules("Ignored apps", "ignore"),
        {
          ...choices("Expire unpinned clips", "expiryHours", hours),
          enabled: !flow.private,
        },
        {
          label: "Clear unpinned from…",
          submenu: [
            [1, "Last hour"],
            [24, "Last day"],
          ].map(([n, label]) => ({
            label,
            click: () => {
              if (
                dialog.showMessageBoxSync(win, {
                  buttons: ["Cancel", "Clear"],
                  cancelId: 0,
                  defaultId: 0,
                  message:
                    "Clear unpinned clips from the " +
                    label.toLowerCase() +
                    "?",
                }) === 1
              )
                action("recent", n);
            },
          })),
        },
      ],
    },
    sep,
    {
      label: "Launch at login",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    toggleOption("Start history when Clasp opens", "autoStart"),
    {
      label: "Updates",
      submenu: [
        { label: "Check GitHub for updates…", click: () => checkRelease(true) },
        toggleOption("Check GitHub daily", "checkUpdates"),
        { label: "Clasp " + app.getVersion(), enabled: false },
      ],
    },
    { label: "Quit Clasp", click: () => app.quit() },
  ]);
  if (testing) return menu;
  menu.popup({ window: win });
}
function action(name, id) {
  const opts = config.options;
  if (name === "options") return settings();
  if (name === "hide") return win.hide();
  if (name === "quit") return app.quit();
  if (name === "key") return replaceKey(id.key, id.value);
  if (name === "toggle") {
    flow.resumeAt = 0;
    watch.start(!watch.active);
    started = true;
  }
  if (name === "pauseFor" && [5, 15, 30].includes(id)) flow.pause(watch, id);
  if (name === "private") {
    nextScan = [];
    if (!flow.private)
      previousCapture = {
        active: watch.active,
        resumeAt: flow.resumeAt,
        skip: watch.skip,
      };
    history = flow.switchHistory();
    watch.start(flow.private || previousCapture.active);
    watch.skip = flow.private ? false : previousCapture.skip;
    started = true;
    flow.resumeAt = flow.private ? 0 : previousCapture.resumeAt;
    return update(
      flow.private
        ? "Private · discarded when you leave"
        : "Private clips discarded",
      true,
    );
  }
  if (name === "next") return pasteNext();
  if (name === "cancelQueue") flow.queue = [];
  if (name === "queue") {
    flow.startQueue(id);
    syncQueue();
    if (
      !testing &&
      queueRegistered &&
      systemPreferences.isTrustedAccessibilityClient(false)
    ) {
      win.hide();
      app.hide();
    }
    return update(queueRegistered ? "Queue ready" : "Click Next to paste");
  }
  if (name === "join") {
    const data = joinText(flow.select(id.ids), id.separator);
    return deliver({ kind: "text", data }, "onlyCopy");
  }
  if (name === "deleteMany") {
    const items = new Set(flow.select(id));
    history.items = history.items.filter((x) => !items.has(x));
  }
  if (name === "collection" && typeof id.name === "string") {
    const collection = id.name.trim().slice(0, 40);
    for (const x of flow.select(id.ids)) x.collection = collection;
  }
  if (name === "recent" && [1, 24].includes(id))
    history.prune(Date.now(), id, true);
  if (name === "clearAll") history.items = [];
  if (name === "clear") history.clear();
  const item = history.items.find((x) => x.id === (id?.id || id));
  if (name === "rename" && item?.pin && typeof id.alias === "string")
    item.alias = id.alias.trim().slice(0, 80);
  if (name === "recognize" && item?.kind === "image") {
    scan(item.id, true);
    return update("Reading image…");
  }
  if (name === "edit") {
    if (opts.shield && sensitive(id.data))
      return update("Sensitive edit skipped");
    if (!history.edit(id.id, id.data))
      return update("Cannot save · check size or duplicate");
  }
  if (
    name === "output" &&
    typeof id.data === "string" &&
    id.data.length <= 262144 &&
    id.data.trim() &&
    !id.data.includes("\0")
  ) {
    return deliver(
      { kind: "text", data: id.data },
      id.paste ? "plain" : "onlyCopy",
    );
  }
  if (name === "pin" && item) {
    item.pin = item.pin
      ? false
      : [..."bdefghijklmnorstuwy"].find(
          (c) => !history.items.some((x) => x.pin === c),
        ) || true;
    if (!item.pin) delete item.alias;
  }
  if (name === "delete") history.remove(id);
  if (["copy", "paste", "plain", "rich"].includes(name) && item)
    return deliver(item, name);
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
      const result = require("./preferences")(
        process.argv,
        config,
        history,
        app,
        require("electron").safeStorage,
      );
      console.log(JSON.stringify(result));
      app.quit();
      return;
    }
    watch = new Watcher(board, capture);
    prune();
    ipcMain.handle("transform", (event, op, text) => {
      if (event.sender !== win?.webContents) return null;
      try {
        return transform(op, text);
      } catch {
        return null;
      }
    });
    if (!testing) {
      const read = board.read;
      board.read = () => {
        const front = mac.front();
        if (excluded(front.id, config.options)) return;
        const clip = read();
        if (!clip) return;
        if (front.pid !== process.pid && front.id) {
          iconFor(front);
          clip.source = { id: front.id, name: front.name || front.id };
        }
        return clip;
      };
      app.on("before-quit", () => {
        clearTimeout(saveTimer);
        try {
          config.save(flow.saved);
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
    if (!testing) {
      registered = globalShortcut.register(config.options.shortcut, toggle);
      if (config.options.pauseKey)
        globalShortcut.register(config.options.pauseKey, () =>
          action("toggle"),
        );
    }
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
          flow,
          action,
          config,
          capture,
          mac,
          iconFor,
          icons,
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
    for (const item of history.items) {
      const id = item.source?.id;
      if (id && !icons.has(id)) iconFor({ id, path: mac.pathFor(id) });
    }
    setInterval(prune, 60000);
    const daily = () => {
      if (config.options.checkUpdates && !flow.private) checkRelease(false);
    };
    setTimeout(daily, 10000);
    setInterval(daily, 86400000);
    if (config.options.autoStart) {
      watch.start(true);
      started = true;
      update();
    } else show();
    setInterval(() => {
      try {
        if (flow.resumeIfDue(watch)) update();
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

let checking = false;
async function checkRelease(manual) {
  if (testing || checking) return;
  const updater = require("./updates");
  checking = true;
  let installing = false;
  try {
    const version = await updater.latest();
    if (!updater.newer(version, app.getVersion())) {
      if (manual)
        await dialog.showMessageBox({
          message: "Clasp is up to date",
          detail: "Version " + app.getVersion(),
        });
      return;
    }
    const result = await dialog.showMessageBox({
      message: "Clasp " + version + " is available",
      detail:
        "Download the signed update from GitHub and restart Clasp? Unsaved clips and the paste queue will clear.",
      buttons: ["Update and Restart", "Later"],
      defaultId: 1,
      cancelId: 1,
    });
    if (result.response !== 0) return;
    installing = true;
    tray.setToolTip("Clasp · Downloading update");
    await updater.install(version, app.getVersion(), () => {
      if (config.options.persist) config.save(flow.saved);
    });
    app.relaunch();
    app.quit();
  } catch {
    if (manual || installing)
      dialog.showErrorBox(
        "Update unavailable",
        "Check your connection, or download Clasp from github.com/enleak/Clasp/releases. No unverified update was installed.",
      );
  } finally {
    checking = false;
    update();
  }
}
