// Direct paste only on explicit request and only into the original foreground app.
const ffi = require("koffi");
const objc = ffi.load("/usr/lib/libobjc.A.dylib");
const cls = objc.func("void *objc_getClass(const char *)");
const sel = objc.func("void *sel_registerName(const char *)");
const get = objc.func("objc_msgSend", "void *", ["void *", "void *"]);
const integer = objc.func("objc_msgSend", "int", ["void *", "void *"]);
const str = objc.func("objc_msgSend", "str", ["void *", "void *"]);
const cg = ffi.load(
  "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics",
);
const makeKey = cg.func(
  "void *CGEventCreateKeyboardEvent(void *, uint16_t, bool)",
);
const flags = cg.func("void CGEventSetFlags(void *, uint64_t)");
const post = cg.func("void CGEventPostToPid(int, void *)");
const release = ffi
  .load("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
  .func("void CFRelease(void *)");
function front() {
  const workspace = get(cls("NSWorkspace"), sel("sharedWorkspace"));
  const app = get(workspace, sel("frontmostApplication"));
  const id = get(app, sel("bundleIdentifier"));
  return {
    pid: integer(app, sel("processIdentifier")),
    id: id ? str(id, sel("UTF8String")) : "",
  };
}
function paste(target) {
  if (!target || target === process.pid || front().pid !== target) return false;
  for (const down of [true, false]) {
    const event = makeKey(null, 9, down);
    if (!event) return false;
    flags(event, 1 << 20);
    post(target, event);
    release(event);
  }
  return true;
}
module.exports = { front, paste };
