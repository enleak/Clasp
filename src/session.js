const { History } = require("./history");

class Session {
  constructor() {
    this.saved = new History();
    this.current = this.saved;
    this.queue = [];
    this.resumeAt = 0;
  }
  get private() {
    return this.saved !== this.current;
  }
  switchHistory() {
    this.queue = [];
    if (this.private) {
      this.current.items = [];
      this.current = this.saved;
    } else this.current = new History(this.saved.limit);
    return this.current;
  }
  select(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500)
      throw Error("Invalid selection");
    const lookup = new Map(this.current.items.map((x) => [x.id, x]));
    const items = Array.from(new Set(ids), (id) => lookup.get(id));
    if (items.some((x) => !x)) throw Error("Stale selection");
    return items;
  }
  startQueue(ids) {
    this.queue = this.select(ids).map((x) => x.id);
  }
  reconcile() {
    const ids = new Set(this.current.items.map((x) => x.id));
    this.queue = this.queue.filter((id) => ids.has(id));
  }
  pause(watcher, minutes, now = Date.now()) {
    this.resumeAt = minutes ? now + minutes * 60000 : 0;
    watcher.start(false);
  }
  resumeIfDue(watcher, now = Date.now()) {
    if (!this.resumeAt || now < this.resumeAt) return false;
    watcher.start(true);
    this.resumeAt = 0;
    return true;
  }
}
module.exports = { Session };
