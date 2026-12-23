const test = require("node:test");
const assert = require("node:assert/strict");
const { History, Watcher } = require("../src/history");
const text = (data) => ({ kind: "text", data });

test("copies move to the front and preserve pins", () => {
  const h = new History();
  h.add(text("a"));
  h.items[0].pin = true;
  h.add(text("b"));
  h.add(text("a"));
  assert.deepEqual(
    h.items.map((x) => x.data),
    ["a", "b"],
  );
  h.clear();
  assert.equal(h.items[0].data, "a");
  h.remove(h.items[0].id);
  assert.equal(h.items.length, 0);
});
test("oldest unpinned item is evicted first", () => {
  const h = new History(2);
  h.add(text("a"));
  h.items[0].pin = true;
  h.add(text("b"));
  h.add(text("c"));
  assert.deepEqual(
    h.items.map((x) => x.data),
    ["c", "a"],
  );
  h.items[0].pin = true;
  assert.equal(h.add(text("d")), false);
  assert.equal(h.items.length, 2);
});
test("byte budget counts Unicode and rejects oversize entries atomically", () => {
  const h = new History(80, 4);
  h.add(text("🧲"));
  assert.equal(h.add(text("12345")), false);
  assert.equal(h.items[0].data, "🧲");
  h.add(text("x"));
  assert.equal(h.items.length, 1);
});
test("type separates identical bytes; previews omit binary originals", () => {
  const h = new History();
  h.add({ kind: "image", data: Buffer.from("x") });
  h.add(text("x"));
  assert.equal(h.items.length, 2);
  assert.equal("data" in h.view()[1], false);
  assert.equal(h.add(text("   ")), false);
});
test("start, pause, and resume exclude prior or paused clipboard changes", () => {
  let n = 1,
    reads = 0;
  const seen = [];
  const w = new Watcher(
    {
      count: () => n,
      read: () => {
        reads++;
        return text(String(n));
      },
    },
    (v) => seen.push(v.data),
  );
  w.start(true);
  w.tick();
  n++;
  w.tick();
  w.tick();
  w.start(false);
  n++;
  w.tick();
  w.start(true);
  w.tick();
  n++;
  w.tick();
  assert.deepEqual(seen, ["2", "4"]);
  assert.equal(reads, 2);
});
test("skips self copies and retries after concurrent changes", () => {
  let n = 0,
    changed = false;
  const seen = [];
  const w = new Watcher(
    {
      count: () => n,
      write: () => ++n,
      read: () => {
        if (!changed) {
          changed = true;
          n++;
          return text("stale");
        }
        return text("latest");
      },
    },
    (v) => seen.push(v.data),
  );
  w.start(true);
  w.copy(text("own"));
  w.tick();
  assert.equal(changed, false);
  n++;
  w.tick();
  w.tick();
  assert.deepEqual(seen, ["latest"]);
});
test("pin shortcuts survive copying again and pins float above new items", () => {
  const h = new History();
  h.add(text("pinned"));
  h.items[0].pin = "b";
  h.add(text("new"));
  assert.equal(h.view()[0].label, "pinned");
  h.add(text("pinned"));
  assert.equal(h.items[0].pin, "b");
});
test("skip next does not read the skipped item", () => {
  let count = 0,
    reads = 0;
  const w = new Watcher(
    {
      count: () => count,
      read: () => {
        reads++;
        return text("ok");
      },
    },
    () => {},
  );
  w.start(true);
  w.skip = true;
  count++;
  w.tick();
  assert.equal(reads, 0);
  count++;
  w.tick();
  assert.equal(reads, 1);
});
const findClips = require("../src/search");
test("smart search prioritizes literal matches and accepts skipped letters", () => {
  const items = [{ label: "Command line" }, { label: "cmd" }];
  assert.deepEqual(
    findClips(items, "all", "cmd").map((x) => x.label),
    ["cmd", "Command line"],
  );
  assert.equal(findClips(items, "all", "cmd", "Contains").length, 1);
  assert.equal(findClips(items, "all", "line", "Prefix").length, 0);
});
test("filters and accent-insensitive search include custom pin names", () => {
  const items = [
    { kind: "image", alias: "Résumé", pin: "b", label: "40 × 40" },
    { kind: "text", label: "resume" },
  ];
  assert.equal(findClips(items, "pin", "resume")[0].kind, "image");
  assert.equal(findClips(items, "text", "resume").length, 1);
  assert.equal(findClips(items, "files", "").length, 0);
});
test("sort by frequency leaves pins above more frequent entries", () => {
  const h = new History();
  for (const t of ["a", "a", "b", "c"]) h.add(text(t));
  assert.equal(h.view("Most copied")[0].label, "a");
  h.items[1].pin = "b";
  assert.deepEqual(
    h.view("Most copied").map((x) => x.label),
    ["b", "a", "c"],
  );
});
