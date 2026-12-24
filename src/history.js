const { createHash } = require("node:crypto");

class History {
  constructor(limit = 80, budget = 64 * 1024 * 1024) {
    this.limit = limit;
    this.budget = budget;
    this.items = [];
  }
  add(clip) {
    if (!clip?.data?.length || (clip.kind === "text" && !clip.data.trim()))
      return false;
    const id = createHash("sha256")
      .update(clip.kind)
      .update(clip.data)
      .digest("hex");
    const old = this.items.find((x) => x.id === id);
    const size = Buffer.byteLength(clip.data) + (clip.rich?.length || 0);
    const rest = this.items.filter((x) => x.id !== id);
    let total = size + rest.reduce((s, x) => s + x.size, 0);
    while (rest.length >= this.limit || total > this.budget) {
      const i = rest.findLastIndex((x) => !x.pin);
      if (i < 0) return false;
      total -= rest.splice(i, 1)[0].size;
    }
    this.items = [
      {
        ...clip,
        id,
        alias: old?.alias ?? clip.alias,
        collection: old?.collection ?? clip.collection,
        source: clip.source ?? old?.source,
        ocr: clip.ocr ?? old?.ocr,
        codes: clip.codes ?? old?.codes,
        size,
        first: old?.first ?? clip.first ?? Date.now(),
        copies: old ? old.copies + 1 : clip.copies || 1,
        time: Date.now(),
        pin: old?.pin || clip.pin || false,
      },
      ...rest,
    ];
    return true;
  }
  edit(id, data) {
    const item = this.items.find((x) => x.id === id);
    if (
      !item ||
      item.kind !== "text" ||
      typeof data !== "string" ||
      !data.trim() ||
      data.includes("\0") ||
      data.length > 262144
    )
      return false;
    if (
      this.items.some(
        (x) => x.id !== id && x.kind === "text" && x.data === data,
      )
    )
      return false;
    const prior = this.items;
    this.remove(id);
    if (!this.add({ ...item, data, rich: undefined })) {
      this.items = prior;
      return false;
    }
    return true;
  }
  prune(now, hours, recent = false) {
    if (!hours) return 0;
    const before = this.items.length;
    const cutoff = now - hours * 3600000;
    this.items = this.items.filter(
      (x) => x.pin || (recent ? x.time < cutoff : x.time > cutoff),
    );
    return before - this.items.length;
  }
  remove(id) {
    this.items = this.items.filter((x) => x.id !== id);
  }
  clear() {
    this.items = this.items.filter((x) => x.pin);
  }
  view(sort = "Last copied") {
    return [...this.items]
      .sort(
        (a, b) =>
          Number(!!b.pin) - Number(!!a.pin) ||
          (sort === "Most copied"
            ? b.copies - a.copies
            : sort === "First copied"
              ? b.first - a.first
              : 0),
      )
      .map(
        ({
          id,
          kind,
          time,
          pin,
          thumb,
          label,
          data,
          alias,
          collection,
          source,
          ocr,
          codes,
          copies,
        }) => ({
          id,
          kind,
          time,
          pin,
          thumb,
          collection,
          source,
          ocr,
          codes,
          copies,
          alias,
          label: kind === "text" ? data : label,
        }),
      );
  }
}
class Watcher {
  constructor(board, accept) {
    this.board = board;
    this.accept = accept;
    this.active = false;
  }
  start(active) {
    this.seen = this.board.count();
    this.active = active;
  }
  tick() {
    if (!this.active) return;
    const n = this.board.count();
    if (n === this.seen) return;
    if (this.skip) {
      this.skip = false;
      this.seen = n;
      this.accept(null);
      return;
    }
    const clip = this.board.read();
    if (n !== this.board.count()) return;
    this.seen = n;
    if (clip) this.accept(clip);
  }
  copy(clip) {
    if (!this.board.write(clip)) throw Error("Copy failed");
    this.seen = this.board.count();
  }
}
module.exports = { History, Watcher };
