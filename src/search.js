// A contiguous match ranks above a subsequence. Break ties in history order.
function findClips(items, filter, query, mode = "Smart") {
  const fold = (value) =>
    value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = fold(query.trim());
  const matches = [];
  for (const item of items) {
    if (!(
      filter === "all" ||
      item.kind === filter ||
      (filter === "pin" && item.pin)
    ))
      continue;
    if (!q) {
      matches.push({ item, score: 0 });
      continue;
    }
    const text = fold(item.label);
    if (
      item.alias &&
      (mode === "Prefix"
        ? fold(item.alias).startsWith(q)
        : fold(item.alias).includes(q))
    ) {
      matches.push({ item, score: 0 });
      continue;
    }
    const index = text.indexOf(q);
    if (index >= 0 && (mode !== "Prefix" || index === 0)) {
      matches.push({ item, score: index === 0 ? 0 : 1 });
      continue;
    }
    if (mode !== "Smart") continue;
    let pos = 0,
      start = -1,
      found = true;
    for (const ch of q) {
      const next = text.indexOf(ch, pos);
      if (next < 0) {
        found = false;
        break;
      }
      if (start === -1) start = next;
      pos = next + ch.length;
    }
    if (found) matches.push({ item, score: 2 + pos - start - q.length });
  }
  return matches
    .sort(
      (a, b) =>
        Number(!!b.item.pin) - Number(!!a.item.pin) || a.score - b.score,
    )
    .map((m) => m.item);
}
if (typeof module !== "undefined") module.exports = findClips;
