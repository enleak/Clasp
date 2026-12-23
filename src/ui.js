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
  $("section").hidden = !started;
  $("#count").textContent = started ? items.length + " / " + state.limit : "";
  $("#pause").hidden = !started;
  $("#pause").textContent = active ? "Ⅱ  Pause" : "▶  Resume";
  $("#pause").classList.toggle("paused", !active);
  $("#message").textContent =
    message ||
    (!started
      ? "Local only"
      : active
        ? "↑ ↓  Navigate     ↵  Select   ⌥P  Pin"
        : "Paused · new copies ignored");
  $("#shortcut").textContent = registered
    ? state.shortcut
        .replace("Command", "⌘")
        .replace("Shift", "⇧")
        .replace("Control", "⌃")
        .replace("Option", "⌥")
        .replaceAll("+", " ")
    : "Menu bar only";
  if (!started) return;
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) => b.classList.toggle("active", b.dataset.filter === filter));
  const q = input.value.trim().toLowerCase();
  visible = items.filter(
    (x) =>
      (filter === "all" || x.kind === filter || (filter === "pin" && x.pin)) &&
      (x.label + " " + x.kind).toLowerCase().includes(q),
  );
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
            ? "Use ⌘P to keep an item."
            : active
              ? "Copy some text or take a screenshot with Shottr."
              : "Resume to collect new copies.",
      ),
    );
    list.append(empty);
  }
  for (const x of visible) {
    const row = element("div", "row" + (x.id === selected ? " selected" : ""));
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(x.id === selected));
    const tile = x.thumb
      ? element("img", "tile")
      : element("div", "tile", x.kind === "files" ? "↗" : "Aa");
    if (x.thumb) tile.src = x.thumb;
    const line = element("div", "line");
    line.append(
      element("div", "title", x.thumb ? "Image" : x.label.trim()),
      element(
        "div",
        "meta",
        (x.thumb ? x.label + " px" : x.kind === "files" ? "Files" : "Text") +
          "  ·  " +
          age(x.time),
      ),
    );
    row.append(tile, line);
    const key =
      typeof x.pin === "string"
        ? x.pin.toUpperCase()
        : String(visible.indexOf(x) + 1);
    if (key.length === 1) row.append(element("span", "short", "⌘" + key));
    row.title = x.label;
    row.onclick = (e) => choose(e, x.id);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      preview(x);
    };

    for (const [cmd, title, icon] of [
      ["pin", x.pin ? "Unpin" : "Pin", x.pin ? "★" : "☆"],
      ["delete", "Remove", "×"],
    ]) {
      const button = element(
        "button",
        x.pin && cmd === "pin" ? "saved" : "",
        icon,
      );
      button.title = title;
      button.setAttribute("aria-label", title);
      button.onclick = (e) => {
        e.stopPropagation();
        act(cmd, x.id);
      };
      row.append(button);
    }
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
$("#quit").onclick = () => act("quit");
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
  $("#clear").textContent = "Clear recent";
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
      render();
    } else act("hide");
    return;
  }
  if (!state?.started || !visible.length) return;
  const digit = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(-1)) : 0;
  const pinned =
    e.metaKey && e.code.startsWith("Key")
      ? state.items.find((x) => x.pin === e.code.slice(-1).toLowerCase())
      : null;
  if (e.altKey && e.metaKey && e.key === "Backspace")
    act(e.shiftKey ? "clearAll" : "clear");
  else if (e.altKey && e.code === "KeyP") act("pin", selected);
  else if (e.altKey && e.key === "Backspace") act("delete", selected);
  else if (digit && (e.metaKey || e.altKey) && visible[digit - 1])
    choose(e, visible[digit - 1].id);
  else if (pinned) choose(e, pinned.id);
  else if (e.code === "Space" && !input.value)
    preview(visible.find((x) => x.id === selected));
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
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
