const assert = require("node:assert/strict");
module.exports = async function ({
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
}) {
  const ui = (script) => win.webContents.executeJavaScript(script);
  const wait = () => new Promise((resolve) => setTimeout(resolve, 200));
  show();
  await wait();
  if (process.env.CLASP_WELCOME)
    require("node:fs").writeFileSync(
      process.env.CLASP_WELCOME,
      (await win.webContents.capturePage()).toPNG(),
    );
  await ui("document.querySelector('#start').click()");
  await wait();
  assert.equal(watch.active, true);
  const files = {
    kind: "files",
    data: JSON.stringify([
      "file:///tmp/Clasp%20A.txt",
      "file:///tmp/ClaspB.txt",
    ]),
  };
  assert.ok(board.write(files));
  assert.deepEqual(board.read().data, files.data);
  const rich = {
    kind: "text",
    data: "Sample",
    rich: Buffer.from("{\\rtf1 Sample}").toString("base64"),
  };
  assert.ok(board.write(rich));
  assert.equal(board.read().rich, rich.rich);
  const text = "Example <b>α</b> 🪴";
  board.write({ kind: "text", data: text });
  watch.tick();
  assert.equal(history.items[0].data, text);
  board.write({ kind: "text", data: "synthetic hidden item" });
  board.conceal();
  watch.tick();
  assert.equal(history.items.length, 1);
  const data = nativeImage
    .createFromPath(require("path").join(__dirname, "../src/logo.png"))
    .toPNG();
  assert.ok(board.write({ kind: "image", data }));
  watch.tick();
  await wait();
  assert.equal(history.items[0].kind, "image");
  assert.equal(await ui("document.querySelectorAll('.row').length"), 2);
  assert.equal(
    await ui("document.querySelector('.tile').naturalWidth > 0"),
    true,
  );
  assert.equal(await ui("document.querySelector('.title b')"), null);
  await ui("document.querySelector('.row button').click()");
  await wait();
  assert.equal(history.items[0].pin, "b");
  assert.equal(
    await ui(
      "document.body.scrollWidth <= innerWidth && document.body.scrollHeight <= innerHeight",
    ),
    true,
  );
  await ui(
    "document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' '}))",
  );
  assert.equal(await ui("document.querySelector('#preview').hidden"), false);
  await ui(
    "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))",
  );
  assert.equal(await ui("document.querySelector('#preview').hidden"), true);
  await ui(
    "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',metaKey:true}));const alias=document.querySelector('.alias');alias.value='Clasp icon';alias.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))",
  );
  await wait();
  assert.equal(history.items[0].alias, "Clasp icon");
  if (process.env.CLASP_TEST_PREVIEW) {
    history.clear();
    update("", true);

    for (const sample of [
      "git status --short",
      "Notes from the design review",
      "SF Pro Display",
      "https://developer.apple.com",
      "Clasp 1.0",
      "Check the keyboard shortcuts",
      "https://example.org/notes",
      "Wednesday · Design review at 2 PM",
    ]) {
      board.write({ kind: "text", data: sample });
      watch.tick();
    }
    update("", true);
    await wait();
    require("node:fs").writeFileSync(
      process.env.CLASP_TEST_PREVIEW,
      (await win.webContents.capturePage()).toPNG(),
    );
    history.clear();
    history.add({ kind: "text", data: text });
    update("", true);
    await wait();
  }
  await ui(
    "const query=document.querySelector('input');query.value='EXAMPLE';query.dispatchEvent(new Event('input'))",
  );
  assert.equal(await ui("document.querySelectorAll('.row').length"), 1);
  await ui(
    "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))",
  );
  await wait();
  assert.equal(board.read().data, text);
  show();
  await wait();
  await ui(
    "document.querySelector('[data-filter=image]').click(); document.querySelector('.row').click()",
  );
  await wait();
  assert.deepEqual(board.read().data, history.items[0].data);
  show();
  await wait();
  await ui(
    "document.querySelector('#pause').click();document.querySelector('#clear').click();document.querySelector('#clear').click()",
  );
  await wait();
  assert.equal(history.items.length, 1);
  assert.equal(watch.active, false);
  assert.ok(action("options").items.some((x) => x.label === "Privacy"));
  const finder = "com.apple.finder";
  const bundle = mac.pathFor(finder);
  assert.ok(bundle.endsWith("Finder.app"));
  iconFor({ id: finder, path: bundle });
  await wait();
  assert.ok(icons.get(finder)?.startsWith("data:image/"));
  action("clearAll");
  action("toggle");
  show();
  capture({ kind: "text", data: "123456" });
  assert.equal(history.items.length, 0);
  capture({
    kind: "text",
    data: "alpha",
    source: { id: finder, name: "Finder" },
  });
  capture({ kind: "text", data: "beta" });
  await wait();
  assert.equal(await ui("document.querySelectorAll('.source').length"), 1);
  await ui(
    "document.querySelector('.row .more').click(); const tool=document.querySelector('#preview select');tool.value='upper';tool.dispatchEvent(new Event('change'))",
  );
  await wait();
  assert.equal(await ui("document.querySelector('.edit').value"), "BETA");
  if (process.env.CLASP_PANEL)
    require("node:fs").writeFileSync(
      process.env.CLASP_PANEL,
      (await win.webContents.capturePage()).toPNG(),
    );
  await ui("document.querySelector('.saveEdit').click()");
  await wait();
  assert.equal(history.items[0].data, "BETA");
  const ids = history.items.map((x) => x.id);
  action("collection", { ids: [ids[1]], name: "Notes" });
  await wait();
  await ui(
    "document.querySelector('#filters').click();document.querySelector('.filterChoice').click()",
  );
  assert.equal(await ui("document.querySelectorAll('.row').length"), 1);
  show();
  await wait();
  await ui(
    "for(const i of [1,0])document.querySelectorAll('.row')[i].dispatchEvent(new MouseEvent('click',{metaKey:true}));document.querySelector('.join').click();document.querySelector('#preview .primary').click()",
  );
  await wait();
  assert.equal(board.read().data, "alpha\nBETA");
  action("queue", ids);
  for (const value of ["BETA", "alpha"]) {
    action("next");
    assert.equal(board.read().data, value);
  }
  assert.equal(flow.queue.length, 0);
  action("pauseFor", 5);
  assert.ok(!watch.active && flow.resumeAt > Date.now());
  action("private");
  capture({ kind: "text", data: "temporary" });
  assert.equal(flow.current.items.length, 1);
  assert.equal(history.items.length, 2);
  action("private");
  assert.equal(flow.current, history);
  assert.ok(!watch.active);
  flow.resumeIfDue(watch, flow.resumeAt);
  assert.ok(watch.active);
  action("key", { key: "pauseKey", value: "Option+Shift+U" });
  assert.equal(config.options.pauseKey, "Option+Shift+U");
  action("recent", 1);
  assert.equal(history.items.length, 0);
  if (process.env.CLASP_FIXTURE) {
    capture({
      kind: "image",
      data: require("node:fs").readFileSync(process.env.CLASP_FIXTURE),
    });
    assert.equal(history.items[0]?.kind, "image");
    assert.ok(config.options.recognition);
    for (let i = 0; i < 125 && !history.items[0]?.ocr; i++) await wait();
    assert.match(history.items[0].ocr, /Notebook 742/);
    assert.ok(history.items[0].codes.includes("https://example.org/clasp"));
    await wait();
    await ui("document.querySelector('.row .more').click()");
    if (process.env.CLASP_SCAN)
      require("node:fs").writeFileSync(
        process.env.CLASP_SCAN,
        (await win.webContents.capturePage()).toPNG(),
      );
    await ui(
      "Array.from(document.querySelectorAll('#preview button')).find(b=>b.textContent==='Copy QR').click()",
    );
    await wait();
    assert.equal(board.read().data, "https://example.org/clasp");
  }
};
