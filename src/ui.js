const $ = (s) => document.querySelector(s);
const act = window.clasp.act;
const input = $("input"),
  list = $("#list");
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
      : Math.floor(seconds / 3600) + "h ago";
}
function render() {
  const { items, started, active, message, registered } = state;
  $("#welcome").hidden = started;
  $("#hide").hidden = started;
  $(".search").hidden = !started;
  $("section").hidden = !started;
  $("footer").hidden = !started;
  $("#pause").hidden = !started;
  $("#pause").textContent = active ? "Pause" : "Resume";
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
      ? "Image · " + x.label + " px"
      : x.label.trim().replace(/\s+/g, " ");
    line.append(element("div", "title", x.alias || title.slice(0, 300)));
    row.append(tile, line, element("div", "meta", age(x.time)));
    const key =
      typeof x.pin === "string" ? x.pin.toUpperCase() : String(++number);
    row.title = x.label.slice(0, 2000);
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
    row.append(element("span", "short", key.length === 1 ? "⌘" + key : ""));
    list.append(row);
  }
}
$("#pause").onclick = $("#start").onclick = () => {
  act("toggle");
  setTimeout(() => input.focus(), 60);
};
const overlay = $("#preview");
function preview(x) {
  if (!x || !overlay.hidden) {
    overlay.hidden = true;
    input.focus();
    return;
  }
  overlay.replaceChildren();
  const close = element("button", "", "Close");
  close.onclick = () => preview();
  overlay.append(close);
  if (x.pin) {
    const name = element("input", "alias");
    name.setAttribute("aria-label", "Pin name");
    name.placeholder = "Name this pin";
    name.maxLength = 80;
    name.value = x.alias || "";
    name.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        act("rename", { id: x.id, alias: name.value });
        preview();
      }
      if (e.key !== "Escape") e.stopPropagation();
    };
    name.onchange = () => act("rename", { id: x.id, alias: name.value });
    overlay.append(name);
  }
  if (x.thumb) {
    const img = element("img", "");
    img.src = x.thumb;
    overlay.append(img);
  }
  overlay.append(element("div", "", x.label));
  overlay.hidden = false;
}
function choose(e, id) {
  act(e.altKey ? (e.shiftKey ? "plain" : "paste") : "copy", id);
}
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
document.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (!overlay.hidden) {
    if (e.key === "Escape" || e.code === "Space") preview();
    e.preventDefault();
    return;
  }
  if (e.key === "Escape") {
    if (input.value) {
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
    render();
    $(".selected").scrollIntoView({ block: "nearest" });
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const i = visible.findIndex((x) => x.id === selected);
    selected =
      visible[
        (i + (e.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length
      ].id;
    render();
    $(".selected").scrollIntoView({ block: "nearest" });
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
    overlay.hidden = true;
    filter = "all";
    input.value = "";
    selected = null;
    resetClear();
    list.scrollTop = 0;
  }
  const focus = next.reset || (!state?.started && next.started);
  state = next;
  render();
  if (focus && next.started) input.focus();
});
