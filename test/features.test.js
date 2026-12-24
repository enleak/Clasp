const test = require("node:test"),
  assert = require("node:assert/strict");
const { Session } = require("../src/session");
const { History, Watcher } = require("../src/history");
const { transform: t } = require("../src/tools");
const find = require("../src/search");
const {
  excluded,
  sensitive,
  plainFor,
  validKey,
  joinText,
} = require("../src/policy");
const update = require("../src/updates");
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  os = require("node:os"),
  path = require("node:path");
const clip = (data) => ({ kind: "text", data });
function tmp(ctx) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "clasp-unit-"));
  ctx.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}
test("edit preserves pins and collections and drops obsolete formatting", () => {
  const h = new History();
  h.add(clip("other"));
  h.add({
    ...clip("original"),
    pin: "d",
    alias: "test",
    collection: "work",
    rich: "rtf",
  });
  const id = h.items[0].id;
  for (const invalid of ["other", " ", "\0", "x".repeat(262145)])
    assert.equal(h.edit(id, invalid), false);
  assert.ok(h.edit(id, "new"));
  const x = h.items[0];
  assert.deepEqual(
    [x.pin, x.alias, x.collection, x.rich, x.data],
    ["d", "test", "work", undefined, "new"],
  );
  h.add(clip("new"));
  assert.equal(h.items.length, 2);
  assert.equal(h.items[0].collection, "work");
});
test("queue order, join, stale selections and private isolation", () => {
  const s = new Session();
  for (const x of ["A", "B", "C"]) s.current.add(clip(x));
  const [a, b, c] = s.current.items.map((x) => x.id).reverse();
  assert.equal(joinText(s.select([a, c, b]), " + "), "A + C + B");
  assert.throws(() => joinText([{ kind: "files" }], ", "));
  assert.throws(() => joinText([clip("x".repeat(262144)), clip("y")], ""));
  s.startQueue([b, a, c, a]);
  s.current.remove(a);
  s.reconcile();
  assert.deepEqual(s.queue, [b, c]);
  assert.throws(() => s.select([a]));
  const temp = s.switchHistory();
  temp.add(clip("private"));
  assert.deepEqual(s.queue, []);
  assert.equal(s.saved.items.length, 2);
  s.switchHistory();
  assert.equal(temp.items.length, 0);
  assert.equal(s.current, s.saved);
});
test("timed pauses discard intervening copies", () => {
  let count = 0;
  const s = new Session(),
    w = new Watcher({ count: () => count, read: () => clip("new") }, (x) =>
      s.current.add(x),
    );
  for (const n of [5, 15, 30]) {
    s.pause(w, n, 1);
    count++;
    assert.ok(!s.resumeIfDue(w, n * 60000));
    assert.ok(s.resumeIfDue(w, n * 60000 + 1));
    w.tick();
  }
  assert.equal(s.current.items.length, 0);
  count++;
  w.tick();
  assert.equal(s.current.items.length, 1);
});
test("expiration and clearing recent items both spare pins", () => {
  const h = new History();
  const now = Date.now();
  for (const n of [0, 1, 2, 3]) {
    h.add(clip(String(n)));
    h.items[0].time = now - 3600000 * n;
    h.items[0].pin = n === 3 || n === 1;
  }
  assert.equal(h.prune(now, 1), 1);
  assert.equal(h.prune(now, 1, true), 1);
  assert.ok(h.items.every((x) => x.pin));
});
test("app exclusions, secret heuristics, shortcuts and destination formatting", () => {
  const o = {
    ignore: ["excluded"],
    excludePasswords: true,
    plainApps: ["plain"],
  };
  for (const id of [
    "excluded",
    "com.apple.Passwords",
    "com.1password.1password",
    "com.bitwarden.desktop",
  ])
    assert.ok(excluded(id, o));
  assert.ok(!excluded("com.apple.finder", o));
  for (const x of [
    "123456",
    "Verification code: 123-456",
    "password=example",
    "Bearer abcdefghijklmn",
  ])
    assert.ok(sensitive(x));
  for (const x of ["Report 2026", "https://example.org", "not a password"])
    assert.ok(!sensitive(x));
  for (const x of ["Command+V", "Shift+U", "Option+Option+P", "X"])
    assert.ok(!validKey(x));
  assert.ok(validKey("Option+Shift+J"));
  const x = { ...clip("abc"), rich: "rtf" };
  assert.equal(plainFor(x, "paste", "plain", o).rich, undefined);
  assert.equal(plainFor(x, "paste", "other", o).rich, "rtf");
  assert.equal(plainFor(x, "plain", "other", o).rich, undefined);
});
test("compound filtering, OCR, QR, collection and source with 500 items", () => {
  const h = new History(500);
  for (let i = 0; i < 499; i++) h.add(clip("word " + i));
  h.add({
    kind: "image",
    data: Buffer.from("fixture"),
    label: "image",
    source: { name: "Test App" },
    ocr: "Résumé",
    codes: ["qrcode"],
    collection: "Project One",
    pin: true,
  });
  const items = h.view();
  assert.equal(items.length, 500);
  for (const q of [
    'type:image app:"test app" in:"project one" last:1h is:pinned is:qr resume',
    "qrcode",
    "word 32 last:2d type:text",
  ])
    assert.ok(find(items, "all", q).length);
  assert.equal(find(items, "all", "type:link").length, 0);
});
test("text and link actions", () => {
  for (const [op, x, out] of [
    ["upper", "a", "A"],
    ["lower", "A", "a"],
    ["title", "café au lait", "Café Au Lait"],
    ["trim", " a  \nb ", "a\nb"],
    ["lines", " a\n b ", "a b"],
    [
      "clean",
      "https://example.org/?utm_source=ad&x=1&fbclid=2#part",
      "https://example.org/?x=1#part",
    ],
    [
      "markdown",
      "https://example.org/a",
      "[example.org](https://example.org/a)",
    ],
  ])
    assert.equal(t(op, x), out);
  assert.throws(() => t("clean", "file:///tmp"));
});
test("developer transforms validate before changing output", () => {
  const text = "π 😁 + ?&";
  assert.equal(t("unbase64", t("base64", text)), text);
  assert.equal(t("decode", t("encode", text)), text);
  assert.equal(t("json", '{"a":1}'), '{\n  "a": 1\n}');
  assert.equal(t("timestamp", "1700000000"), t("timestamp", "1700000000000"));
  assert.equal(
    t(
      "indicators",
      "192.0.2.4 example.org https://example.com/a 192.0.2.4 ::1",
    ),
    "192.0.2.4\nexample.org\nhttps://example.com/a\n::1",
  );
  assert.equal(t("defang", "https://example.com"), "hxxps://example[.]com");
  for (const [op, x] of [
    ["json", "{"],
    ["json", "9007199254740993"],
    ["unbase64", "%%%"],
    ["unbase64", "/w=="],
    ["decode", "%"],
    ["timestamp", "bad"],
  ])
    assert.throws(() => t(op, x));
});
test("release authenticity, version binding and rollback", (ctx) => {
  const folder = tmp(ctx),
    file = path.join(folder, "asset"),
    backup = file + "-backup";
  fs.writeFileSync(file, "sample");
  const pair = crypto.generateKeyPairSync("ed25519");
  const sig = crypto.sign(null, update.payload("0.3.0", file), pair.privateKey);
  update.verifyFile("0.3.0", file, sig, pair.publicKey);
  assert.throws(() => update.verifyFile("0.4.0", file, sig, pair.publicKey));
  assert.throws(() => update.verifyFile("0.3.0", file, sig));
  fs.appendFileSync(file, "changed");
  assert.throws(() => update.verifyFile("0.3.0", file, sig, pair.publicKey));
  assert.throws(() => update.replace(file + "-missing", file, backup));
  assert.equal(fs.readFileSync(file, "utf8"), "samplechanged");
  assert.ok(update.newer("0.10.0", "0.9.0"));
  for (const v of ["0.3.0", "0.2.0", "0.4.0-rc", "../1.0.0"])
    assert.ok(!update.newer(v, "0.3.0"));
});
test("upgrade legacy vault settings, save only normal history, restore metadata", (ctx) => {
  const dir = tmp(ctx);
  const settings = path.join(dir, "settings.json"),
    vault = path.join(dir, "history.bin");
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value, "utf16le"),
    decryptString: (value) => value.toString("utf16le"),
  };
  fs.writeFileSync(
    settings,
    JSON.stringify({ persist: true, autoStart: true, limit: 500 }),
  );
  fs.writeFileSync(
    vault,
    storage.encryptString(
      JSON.stringify([
        { ...clip("existing"), pin: "b", alias: "Pin", time: 42 },
      ]),
    ),
  );
  const modules = require("node:module"),
    original = modules._load;
  modules._load = function (name, ...args) {
    if (name === "electron")
      return { app: { getPath: () => dir }, safeStorage: storage };
    return original.call(this, name, ...args);
  };
  let config;
  try {
    config = require("../src/settings");
  } finally {
    modules._load = original;
  }
  const s = new Session();
  config.load(s.saved);
  assert.equal(s.saved.limit, 500);
  assert.ok(config.options.autoStart && config.options.shield);
  assert.equal(config.options.checkUpdates, false);
  s.saved.add({
    kind: "image",
    data: Buffer.from("image"),
    codes: ["qr"],
    ocr: "word",
    source: { id: "example" },
    collection: "Sample",
  });
  s.switchHistory().add(clip("private clip"));
  config.save(s.saved);
  config.saveSettings();
  const h = new History();
  config.load(h);
  assert.equal(h.items.length, 2);
  assert.equal(h.items[0].ocr, "word");
  assert.equal(h.items[0].collection, "Sample");
  assert.deepEqual(h.items[0].data, Buffer.from("image"));
  assert.equal(h.items[1].alias, "Pin");
  assert.equal(h.items[1].time, 42);
  assert.ok(
    !storage.decryptString(fs.readFileSync(vault)).includes("private clip"),
  );
  config.forget();
  assert.equal(config.hasVault(), false);
});
