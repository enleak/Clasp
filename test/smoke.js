const assert = require("node:assert/strict");
module.exports = async function ({
  board,
  win,
  watch,
  history,
  show,
  nativeImage,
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
};
