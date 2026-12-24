const $ = (s) => document.querySelector(s);
const act = window.clasp.act;
const input = $("input"),
  list = $("#list");
const marked = new Set();
let state,
  filter = "all",
  selected,
  visible = [],
  confirmUntil = 0;
function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function symbol(type) {
  const paths = {
    text: "M3 5h14M3 10h14M3 15h9",
    link: "M8 12l4-4M7 8l-2 2a3.54 3.54 0 0 0 5 5l2-2M13 12l2-2a3.54 3.54 0 0 0-5-5L8 7",
    file: "M5 2.5h6l4.5 4.5v10H5z M11 3v4h4",
    pin: "M8 3h7v3l-2 1v4l2 2H6l2-2V7L6 6V3z M10.5 13v5",
    delete: "M5 5l10 10M15 5L5 15",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[type]);
  svg.append(path);
  return svg;
}
function age(time) {
  const seconds = Math.floor((Date.now() - time) / 1000);
  return seconds < 60
    ? "Just now"
    : seconds < 3600
      ? Math.floor(seconds / 60) + "m ago"
      : seconds < 86400
        ? Math.floor(seconds / 3600) + "h ago"
        : Math.floor(seconds / 86400) + "d ago";
}
function render() {
  const { items, started, active, message, registered } = state;
  $("#welcome").hidden = started;
  $("#hide").hidden = started;
  $(".search").hidden = !started;
  $("section").hidden = !started;
  $("footer").hidden = !started;
  $("#pause").hidden = !started;
  $("#pause").textContent = state.resumeAt
    ? "Until " +
      new Date(state.resumeAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : active
      ? "Pause"
      : "Resume";
  $("#mode").hidden = !state.private;
  $("#mode").onclick = () => act("private");
  $("#pause").classList.toggle("paused", !active);
  $("#message").textContent =
    message ||
    (!active
      ? "Paused"
      : state.auto
        ? "↵  Paste     ⌥⇧↵  Plain text"
        : "↵  Copy     ⌥↵  Paste     ⌥P  Pin");
  if (!started) {
    const keys = $("#keys");
    keys.replaceChildren();
    const names = { Command: "⌘", Shift: "⇧", Control: "⌃", Option: "⌥" };
    if (registered)
      for (const key of state.shortcut.split("+"))
        keys.append(element("kbd", "", names[key] || key));
    else keys.textContent = "Open Clasp from the menu bar.";
    $("#privacy").textContent =
      message ||
      (state.persist
        ? "History is saved on this Mac."
        : "History clears when you quit.") +
        " Pause before copying passwords or other sensitive information.";
    return;
  }
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) => b.classList.toggle("active", b.dataset.filter === filter));
  const q = input.value.trim().toLowerCase();
  visible = findClips(items, filter, q, state.searchMode);
  for (const id of marked)
    if (!items.some((x) => x.id === id)) marked.delete(id);
  actionBar();
  $("#count").textContent =
    visible.length + (visible.length === 1 ? " item" : " items");
  if (!visible.some((x) => x.id === selected)) selected = visible[0]?.id;
  list.replaceChildren();
  if (!visible.length) {
    const empty = element("div", "empty");
    empty.append(
      element(
        "strong",
        "",
        q
          ? "No matches"
          : filter === "pin"
            ? "No pins yet"
            : "Nothing here yet",
      ),
      element(
        "div",
        "",
        q
          ? "Try a different search."
          : filter === "pin"
            ? "Use ⌥P to keep an item."
            : active
              ? "Copy some text or take a screenshot with Shottr."
              : "Resume to collect new copies.",
      ),
    );
    list.append(empty);
  }
  let group = "",
    number = 0;
  for (const x of visible) {
    const next = x.pin ? "Pinned" : q ? "Results" : "Recent";
    if (group !== next) {
      group = next;
      list.append(element("div", "heading", group));
    }
    const row = element("div", "row" + (x.id === selected ? " selected" : ""));
    row.dataset.id = x.id;
    if (marked.has(x.id)) row.classList.add("marked");
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(x.id === selected));
    const tile = element(x.thumb ? "img" : "div", "tile");
    if (x.thumb) tile.src = x.thumb;
    else
      tile.append(
        symbol(
          x.kind === "files"
            ? "file"
            : /^https?:\/\//.test(x.label)
              ? "link"
              : "text",
        ),
      );
    const line = element("div", "line");
    const title = x.thumb
      ? x.ocr?.trim().slice(0, 200).replace(/\s+/g, " ") ||
        x.codes?.[0] ||
        "Image · " + x.label + " px"
      : x.label.trim().slice(0, 600).replace(/\s+/g, " ");
    line.append(element("div", "title", x.alias || title.slice(0, 300)));
    const source = state.icons[x.source?.id];
    if (source) {
      const icon = element("img", "source");
      icon.src = source;
      icon.title = x.source.name;
      if (x.thumb) line.append(icon);
      else tile.replaceChildren(icon);
    }
    row.append(tile, line, element("div", "meta", age(x.time)));
    const key =
      typeof x.pin === "string" ? x.pin.toUpperCase() : String(++number);
    row.title =
      [x.source?.name, x.collection, x.label.slice(0, 500)]
        .filter(Boolean)
        .join(" · ") + "\n⌘Click to select multiple clips";
    if (marked.has(x.id)) tile.replaceWith(element("div", "tile saved", "✓"));
    row.onclick = (e) => choose(e, x.id);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      preview(x);
    };

    for (const [cmd, title] of [
      ["pin", x.pin ? "Unpin" : "Pin"],
      ["delete", "Remove"],
    ]) {
      const button = element(
        "button",
        x.pin && cmd === "pin" ? "saved" : "",
        "",
      );
      button.append(symbol(cmd));
      button.title = title;
      button.setAttribute("aria-label", title);
      button.onclick = (e) => {
        e.stopPropagation();
        selected = x.id;
        act(cmd, x.id);
        input.focus();
      };
      row.append(button);
    }
    const more = button(
      "•••",
      (e) => {
        e.stopPropagation();
        preview(x);
      },
      "more",
    );
    more.title = "Preview and actions";
    row.append(more);
    row.append(element("span", "short", key.length === 1 ? "⌘" + key : ""));
    list.append(row);
  }
}
$("#pause").onclick = $("#start").onclick = () => {
  act("toggle");
  setTimeout(() => input.focus(), 60);
};
const overlay = $("#preview");
let openItem, previewVersion;
function button(label, fn, cls = "") {
  const b = element("button", cls, label);
  b.onclick = fn;
  return b;
}
function dismiss() {
  overlay.hidden = true;
  overlay.replaceChildren();
  openItem = null;
  input.focus();
}
function panel(title) {
  overlay.replaceChildren();
  const bar = element("div", "bar");
  bar.append(
    element("strong", "", title),
    element("span", "fill"),
    button("Done", dismiss, "done"),
  );
  overlay.append(bar);
  overlay.hidden = false;
  overlay.scrollTop = 0;
  openItem = null;
  return overlay;
}
function lines(title, choices, parent) {
  const group = element("optgroup", "");
  group.label = title;
  for (const [value, label] of Object.entries(choices))
    group.append(new Option(label, value));
  parent.append(group);
}
function editor(initial, x) {
  const tools = element("div", "bar");
  const transform = element("select", "");
  transform.setAttribute("aria-label", "Transform text");
  transform.add(new Option("Transform…", ""));
  lines(
    "Text",
    {
      trim: "Trim spaces",
      lines: "Single line",
      upper: "UPPERCASE",
      lower: "lowercase",
      title: "Title Case",
      clean: "Remove tracking parameters",
      markdown: "Markdown link",
    },
    transform,
  );
  if (state.developer)
    lines(
      "Developer",
      {
        json: "Validate & format JSON",
        base64: "Encode Base64",
        unbase64: "Decode Base64",
        encode: "URL encode",
        decode: "URL decode",
        timestamp: "Unix time → UTC",
        indicators: "Extract IPs, domains & URLs",
        defang: "Defang indicators",
      },
      transform,
    );
  const area = element("textarea", "edit");
  area.value = initial;
  area.maxLength = 262144;
  area.setAttribute("aria-label", "Edit plain text");
  area.spellcheck = false;
  const note = element(
    "div",
    "hint",
    "Edits are plain text. Copy leaves the original intact.",
  );
  tools.append(
    transform,
    button("Reset", () => {
      area.value = initial;
      note.textContent = "Original restored";
    }),
  );
  transform.onchange = async () => {
    const op = transform.value,
      original = area.value;
    transform.value = "";
    if (!op) return;
    const result = await window.clasp.transform(op, original);
    if (area.value !== original) return;
    if (result === null) {
      note.textContent = "Check input for this transform. No changes made.";
      return;
    }
    area.value = result;
    note.textContent = op === "json" ? "Valid JSON" : "Preview updated";
  };
  const bar = element("div", "bar");
  if (x.kind === "text")
    bar.append(
      button(
        "Save edit",
        () => {
          if (!area.value.trim()) return;
          act("edit", { id: x.id, data: area.value });
          dismiss();
        },
        "saveEdit",
      ),
    );
  const send = (paste) => {
    if (area.value.trim()) {
      act("output", { data: area.value, paste });
      dismiss();
    }
  };
  bar.append(
    element("span", "fill"),
    button("Paste", () => send(true)),
    button("Copy", () => send(false), "primary"),
  );
  overlay.append(tools, area, note, bar);
  return area;
}
function preview(x) {
  if (!x) return dismiss();
  panel(x.kind === "image" ? "Image" : x.kind === "files" ? "Files" : "Text");
  openItem = x.id;
  previewVersion = x.ocr;
  if (x.pin) {
    const name = element("input", "alias");
    name.setAttribute("aria-label", "Pin name");
    name.placeholder = "Name this pin";
    name.maxLength = 80;
    name.value = x.alias || "";
    name.onkeydown = (e) => {
      if (e.key === "Enter") {
        act("rename", { id: x.id, alias: name.value });
        dismiss();
      }
    };
    name.onchange = () => act("rename", { id: x.id, alias: name.value });
    overlay.append(name);
  }
  const meta = [
    x.source?.name,
    age(x.time),
    x.collection,
    x.copies > 1 ? x.copies + " copies" : null,
  ].filter(Boolean);
  overlay.append(element("div", "hint", meta.join("  ·  ")));
  if (x.thumb) {
    const image = element("img", "");
    image.src = x.thumb;
    overlay.append(image);
    if (x.ocr === undefined || (!x.ocr && !x.codes?.length))
      overlay.append(
        button("Read text & QR codes", () => act("recognize", x.id), "read"),
      );
    if (x.ocr || x.codes?.length) {
      const field = editor(x.ocr || x.codes.join("\n"), x);
      if (x.codes?.length) {
        const bar = element("div", "bar");
        bar.append(
          button("QR content", () => {
            field.value = x.codes.join("\n");
          }),
          button("Copy QR", () => {
            act("output", { data: x.codes.join("\n") });
            dismiss();
          }),
        );
        image.after(bar);
      }
    }
  } else if (x.kind === "text") editor(x.label, x);
  else overlay.append(element("p", "files", x.label));
  const actions = element("div", "bar actions");
  actions.append(
    button(
      x.collection || "Add to collection",
      () => collection([x.id]),
      "collect",
    ),
    button("Queue", () => {
      act("queue", [x.id]);
      dismiss();
    }),
    button("Select", () => {
      marked.add(x.id);
      dismiss();
      render();
    }),
  );
  overlay.append(actions);
  overlay.querySelector("button").focus({ preventScroll: true });
}
function collections() {
  return [
    ...new Set(state.items.map((x) => x.collection).filter(Boolean)),
  ].sort();
}
function collection(ids) {
  panel("Collection");
  const box = element("input", "alias");
  box.placeholder = "New collection";
  box.maxLength = 40;
  const apply = (name) => {
    name = name.replaceAll('"', "’");
    act("collection", { ids, name });
    marked.clear();
    dismiss();
  };
  box.onkeydown = (e) => {
    if (e.key === "Enter" && box.value.trim()) apply(box.value);
  };
  const bar = element("div", "bar");
  bar.append(
    box,
    button(
      "Save",
      () => {
        if (box.value.trim()) apply(box.value);
      },
      "primary",
    ),
  );
  overlay.append(
    bar,
    element(
      "p",
      "hint",
      "Collections group clips. Pin a clip to prevent expiration.",
    ),
  );
  for (const name of collections())
    overlay.append(button(name, () => apply(name), "choice"));
  overlay.append(button("Remove from collection", () => apply(""), "choice"));
  box.focus();
}
function filters() {
  panel("Filter clipboard");
  const apply = (q) => {
    dismiss();
    filter = "all";
    input.value = q;
    input.oninput();
  };
  const quote = (name) => '"' + name.replaceAll('"', "") + '"';
  for (const [title, values] of [
    ["Collections", collections().map((n) => [n, "in:" + quote(n)])],
    [
      "Quick filters",
      [
        ["Links", "type:link"],
        ["QR codes", "is:qr"],
        ["Past hour", "last:1h"],
        ["Past day", "last:1d"],
      ],
    ],
    [
      "Source apps",
      [...new Set(state.items.map((x) => x.source?.name).filter(Boolean))]
        .sort()
        .map((n) => [n, "app:" + quote(n)]),
    ],
  ]) {
    if (!values.length) continue;
    overlay.append(element("div", "heading", title));
    for (const [label, q] of values)
      overlay.append(button(label, () => apply(q + " "), "filterChoice"));
  }
  overlay.append(
    element(
      "p",
      "hint",
      "Combine filters with a search term, e.g. app:Safari last:2h report",
    ),
  );
  overlay.querySelector("button").focus();
}
function joinSelected() {
  const ids = [...marked];
  panel("Combine in selection order");
  const sep = element("select", "");
  for (const [label, v] of [
    ["New line", "\n"],
    ["Space", " "],
    ["Comma", ", "],
    ["Custom", "custom"],
  ])
    sep.add(new Option(label, v));
  const field = element("input", "alias");
  field.hidden = true;
  field.placeholder = "Separator";
  field.maxLength = 100;
  const text = element("textarea", "edit");
  text.readOnly = true;
  const delimiter = () => (sep.value === "custom" ? field.value : sep.value);
  function refresh() {
    field.hidden = sep.value !== "custom";
    text.value = ids
      .map((id) => state.items.find((x) => x.id === id)?.label)
      .join(delimiter())
      .slice(0, 262145);
    copy.disabled = text.value.length > 262144;
    copy.textContent = copy.disabled ? "Too large" : "Copy combined";
  }
  const copy = button(
    "Copy combined",
    () => {
      act("join", { ids, separator: delimiter() });
      marked.clear();
      dismiss();
    },
    "primary",
  );
  sep.onchange = field.oninput = refresh;
  overlay.append(sep, field, text, copy);
  refresh();
  sep.focus();
}
function shortcuts() {
  panel("Keyboard shortcuts");
  overlay.append(
    element(
      "p",
      "hint",
      "Click a shortcut and press a new combination. Include ⌘, ⌥ or ⌃ with a letter or number.",
    ),
  );
  for (const [key, title] of [
    ["shortcut", "Open Clasp"],
    ["queueKey", "Paste next in queue"],
    ["pauseKey", "Pause or resume"],
  ]) {
    const bar = element("div", "bar key");
    const b = button(
      state[key] || "Set shortcut",
      () => {
        b.focus();
        b.textContent = "Press keys…";
      },
      "keycap",
    );
    b.onkeydown = (e) => {
      if (e.key === "Escape" || e.key === "Tab") return;
      e.preventDefault();
      e.stopPropagation();
      if (!/^(Key[A-Z]|Digit\d)$/.test(e.code)) return;
      const value = [
        e.metaKey && "Command",
        e.ctrlKey && "Control",
        e.altKey && "Option",
        e.shiftKey && "Shift",
        e.code.replace(/^(Key|Digit)/, ""),
      ]
        .filter(Boolean)
        .join("+");
      act("key", { key, value });
      dismiss();
    };
    bar.append(element("span", "", title), element("span", "fill"), b);
    if (key !== "shortcut")
      bar.append(
        button("Clear", () => {
          act("key", { key, value: "" });
          dismiss();
        }),
      );
    overlay.append(bar);
  }
  overlay.querySelector("button").focus();
}
function actionBar() {
  const bar = $("#batch");
  bar.replaceChildren();
  bar.hidden = !marked.size && !state.queue.length;
  $("footer").hidden = !!marked.size;
  if (marked.size) {
    const ids = [...marked];
    bar.append(
      element("strong", "", String(ids.length)),
      button(
        "Queue",
        () => {
          act("queue", ids);
          marked.clear();
        },
        "queue",
      ),
    );
    if (
      ids.every((id) => state.items.find((x) => x.id === id)?.kind === "text")
    )
      bar.append(button("Join", joinSelected, "join"));
    bar.append(
      button("Collect", () => collection(ids)),
      button("Delete", (e) => {
        if (e.currentTarget.textContent !== "Confirm?") {
          e.currentTarget.textContent = "Confirm?";
          return;
        }
        marked.clear();
        act("deleteMany", ids);
      }),
      button("Cancel", () => {
        marked.clear();
        render();
      }),
    );
  } else if (state.queue.length) {
    bar.append(
      element("strong", "", state.queue.length + " queued"),
      element("span", "fill"),
      button("Next " + (state.queueKey || ""), () => act("next"), "next"),
      button("Stop", () => act("cancelQueue")),
    );
  }
}
function choose(e, id) {
  if (
    (e.metaKey && e.type === "click") ||
    (e.shiftKey && !e.altKey && e.type === "click") ||
    (marked.size && e.type === "click")
  ) {
    if (e.shiftKey && selected) {
      const a = visible.findIndex((x) => x.id === selected),
        b = visible.findIndex((x) => x.id === id);
      for (const x of visible.slice(Math.min(a, b), Math.max(a, b) + 1))
        marked.add(x.id);
    } else if (marked.has(id)) marked.delete(id);
    else marked.add(id);
    selected = id;
    render();
    input.focus();
    return;
  }
  act(e.altKey ? (e.shiftKey ? "plain" : "paste") : "copy", id);
}
window.clasp.panel((name) => {
  if (name === "keys") shortcuts();
});
$("#filters").onclick = filters;
$("#options").onclick = () => act("options");
$("#hide").onclick = () => act("hide");
let all = false;
$("#clear").onclick = (e) => {
  if (Date.now() < confirmUntil) {
    act(all ? "clearAll" : "clear");
    resetClear();
    return;
  }
  all = e.altKey;
  confirmUntil = Date.now() + 3500;
  $("#clear").textContent = all ? "Clear pins too?" : "Clear unpinned?";
  $("#clear").classList.add("danger");
  setTimeout(resetClear, 3500);
};
function resetClear() {
  confirmUntil = 0;
  $("#clear").textContent = "Clear Recent";
  $("#clear").classList.remove("danger");
}
document.querySelectorAll("[data-filter]").forEach(
  (b) =>
    (b.onclick = () => {
      filter = b.dataset.filter;
      selected = null;
      render();
      input.focus();
    }),
);
input.oninput = () => {
  selected = null;
  render();
};
function moveSelection(extend) {
  if (extend) {
    marked.add(selected);
    render();
  } else {
    const prev = $(".row.selected");
    prev?.classList.remove("selected");
    prev?.setAttribute("aria-selected", "false");
    const next = list.querySelector('[data-id="' + selected + '"]');
    next.classList.add("selected");
    next.setAttribute("aria-selected", "true");
  }
  $(".row.selected").scrollIntoView({ block: "nearest" });
}
document.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (!overlay.hidden) {
    if (e.key === "Escape") {
      dismiss();
      e.preventDefault();
    }
    return;
  }
  if (e.key === "Escape") {
    if (marked.size) {
      marked.clear();
      render();
    } else if (input.value) {
      input.value = "";
      selected = null;
      render();
    } else act("hide");
    return;
  }
  if (e.metaKey && e.code === "Comma") {
    e.preventDefault();
    act("options");
    return;
  }
  if (!state?.started) return;
  if (e.ctrlKey && e.key === "Tab") {
    const tabs = Array.from(document.querySelectorAll("[data-filter]"));
    tabs[
      (tabs.findIndex((t) => t.classList.contains("active")) +
        (e.shiftKey ? -1 : 1) +
        tabs.length) %
        tabs.length
    ].click();
    e.preventDefault();
    return;
  }
  if (!visible.length) return;
  if (e.metaKey && e.shiftKey && e.code === "KeyE") {
    e.preventDefault();
    preview(visible.find((x) => x.id === selected));
    $(".edit")?.focus();
    return;
  }
  if (e.shiftKey && e.code === "Space") {
    e.preventDefault();
    if (marked.has(selected)) marked.delete(selected);
    else marked.add(selected);
    render();
    return;
  }
  if (e.shiftKey && ["ArrowDown", "ArrowUp"].includes(e.key))
    marked.add(selected);
  if (e.metaKey && e.key === "Enter") {
    e.preventDefault();
    preview(visible.find((x) => x.id === selected));
    return;
  }
  const numbered = visible.filter((x) => typeof x.pin !== "string");
  const digit = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(-1)) : 0;
  const pinned =
    e.metaKey && e.code.startsWith("Key")
      ? state.items.find((x) => x.pin === e.code.slice(-1).toLowerCase())
      : null;
  if (e.altKey && e.metaKey && e.key === "Backspace")
    act(e.shiftKey ? "clearAll" : "clear");
  else if (e.altKey && e.code === "KeyP") act("pin", selected);
  else if (e.altKey && e.key === "Backspace") act("delete", selected);
  else if (digit && (e.metaKey || e.altKey) && numbered[digit - 1])
    choose(e, numbered[digit - 1].id);
  else if (pinned) choose(e, pinned.id);
  else if (e.code === "Space" && !input.value)
    preview(visible.find((x) => x.id === selected));
  else if (e.key === "Home" || e.key === "End") {
    selected = visible[e.key === "Home" ? 0 : visible.length - 1].id;
    moveSelection(e.shiftKey);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const i = visible.findIndex((x) => x.id === selected);
    selected =
      visible[
        (i + (e.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length
      ].id;
    moveSelection(e.shiftKey);
  } else if (e.key === "Enter" && e.target.tagName !== "BUTTON")
    choose(e, selected);
  else if (e.metaKey && e.key.toLowerCase() === "p") act("pin", selected);
  else if (e.metaKey && e.key === "Backspace" && !input.value)
    act("delete", selected);
  else return;
  e.preventDefault();
});
window.clasp.listen((next) => {
  if (next.reset || (!state?.started && next.started)) {
    dismiss();
    marked.clear();
    filter = "all";
    input.value = "";
    selected = null;
    resetClear();
    list.scrollTop = 0;
  }
  const focus = next.reset || (!state?.started && next.started);
  state = next;
  render();
  if (openItem) {
    const current = next.items.find((x) => x.id === openItem);
    if (!current) dismiss();
    else if (current.ocr !== previewVersion) preview(current);
  }
  if (focus && next.started) input.focus();
});
