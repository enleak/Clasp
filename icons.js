// A single bent wire on a rose squircle. Draw in normalized coordinates.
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
function wire(x, y) {
  const vertical = (cx, top, bottom) =>
    Math.hypot(x - cx, y - Math.max(top, Math.min(bottom, y)));
  const arc = (cx, cy, r) => Math.abs(Math.hypot(x - cx, y - cy) - r);
  return Math.min(
    vertical(-17, -9, 11),
    vertical(17, -16, 11),
    vertical(-6, -16, 11),
    vertical(6, -10, 11),
    y >= 11 ? Math.min(arc(0, 11, 17), arc(0, 11, 6)) : 100,
    y <= -16 ? arc(5.5, -16, 11.5) : 100,
  );
}
function draw(n, tray = false) {
  const bytes = Buffer.alloc((4 * n + 1) * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * 100) / n,
        y = ((j + 0.5) * 100) / n;
      const scale = tray ? 0.67 : 1;
      const u = (x - 50) / scale,
        v = (y - 50) / scale;
      const d = wire(u * 0.8 + v * 0.6, -u * 0.6 + v * 0.8);
      const edge = Math.pow(
        Math.pow(Math.abs(u), 4.6) + Math.pow(Math.abs(v), 4.6),
        1 / 4.6,
      );
      const blend = (t) => Math.max(0, Math.min(1, (t * n) / 100 + 0.5));
      const mark = blend((tray ? 3.9 : 3.05) - d);
      const base = [255 - 0.24 * y, 112 - 0.81 * y, 163 - 0.51 * y];
      const color = tray
        ? [0, 0, 0, Math.round(255 * mark)]
        : [
            ...base.map((c) => Math.round(c + (255 - c) * mark)),
            Math.round(255 * blend(45 - edge)),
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
