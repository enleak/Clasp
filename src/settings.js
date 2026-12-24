const { app, safeStorage } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const directory = app.getPath("userData");
const prefs = path.join(directory, "settings.json");
const vault = path.join(directory, "history.bin");
const options = {
  persist: false,
  autoStart: false,
  captureKinds: ["image", "files", "text"],
  searchMode: "Smart",
  sort: "Last copied",
  limit: 80,
  shortcut: "Command+Shift+V",
  paste: false,
  ignore: [],
  plainApps: [],
  excludePasswords: true,
  shield: true,
  recognition: true,
  expiryHours: 0,
  developer: false,
  queueKey: "Command+Shift+J",
  pauseKey: "",
  checkUpdates: false,
};
function saveSettings() {
  fs.writeFileSync(prefs + ".new", JSON.stringify(options), { mode: 0o600 });
  fs.renameSync(prefs + ".new", prefs);
}
function load(history) {
  if (!fs.existsSync(prefs)) return;
  Object.assign(options, JSON.parse(fs.readFileSync(prefs, "utf8")));
  history.limit = options.limit;
  if (options.persist && fs.existsSync(vault)) {
    const items = JSON.parse(safeStorage.decryptString(fs.readFileSync(vault)));
    for (const item of items.reverse()) {
      if (item.kind === "image") item.data = Buffer.from(item.data, "base64");
      if (history.add(item)) history.items[0].time = item.time;
    }
  }
}
function save(history) {
  if (!options.persist) return;
  if (!safeStorage.isEncryptionAvailable())
    throw Error("Encryption unavailable");
  const items = history.items.map((x) =>
    x.kind === "image" ? { ...x, data: x.data.toString("base64") } : x,
  );
  const tmp = vault + ".new";
  fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(items)), {
    mode: 0o600,
  });
  fs.renameSync(tmp, vault);
}
function forget() {
  for (const file of [vault, vault + ".new"]) fs.rmSync(file, { force: true });
}
module.exports = {
  options,
  saveSettings,
  load,
  save,
  forget,
  hasVault: () => fs.existsSync(vault),
};
