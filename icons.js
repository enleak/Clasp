// Draw two interlocking paper outlines. No asset downloads.
const fs = require("node:fs"),
  z = require("node:zlib");
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function chunk(name, bytes) {
  const body = Buffer.concat([Buffer.from(name), bytes]);
  return Buffer.concat([u32(bytes.length), body, u32(z.crc32(body))]);
}
function box(x, y, cx, cy, w, h, r) {
  const a = Math.max(0, Math.abs(x - cx) - w / 2 + r),
    b = Math.max(0, Math.abs(y - cy) - h / 2 + r);
  return a * a + b * b <= r * r;
}
function draw(n, tray = false) {
  const bytes = Buffer.alloc((4 * n + 1) * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * 100) / n,
        y = ((j + 0.5) * 100) / n;
      const a = box(x, y, 42, 41, 36, 44, 10) && !box(x, y, 42, 41, 22, 30, 4);
      const b = box(x, y, 58, 59, 36, 44, 10) && !box(x, y, 58, 59, 22, 30, 4);
      const color = tray
        ? [0, 0, 0, a || b ? 255 : 0]
        : b
          ? [109, 9, 64, 255]
          : a
            ? [248, 255, 254, 255]
            : [
                255,
                174 - Math.round(y * 0.96),
                215 - Math.round(y / 4),
                box(x, y, 50, 50, 94, 94, 22) ? 255 : 0,
              ];
      bytes.set(color, j * (4 * n + 1) + 1 + i * 4);
    }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([u32(n), u32(n), Buffer.from([8, 6, 0, 0, 0])]),
    ),
    chunk("IDAT", z.deflateSync(bytes)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
fs.writeFileSync("src/trayTemplate.png", draw(72, true));
fs.writeFileSync("src/logo.png", draw(256));
const big = draw(1024);
fs.writeFileSync(
  ".build/Clasp.icns",
  Buffer.concat([
    Buffer.from("icns"),
    u32(big.length + 16),
    Buffer.from("ic10"),
    u32(big.length + 8),
    big,
  ]),
);
