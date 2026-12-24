"""Finder layout for the Clasp disk image, loaded by dmgbuild."""
import math
import struct
import zlib
from pathlib import Path

files = ["dist/Clasp.app"]
symlinks = {"Applications": "/Applications"}
icon = ".build/Clasp.icns"
window_rect = ((150, 150), (560, 280))
icon_size = 112
text_size = 14
icon_locations = {"Clasp.app": (140, 125), "Applications": (420, 125)}
background = ".build/install.png"


def chunk(tag, data):
    return (struct.pack(">I", len(data)) + tag + data
            + struct.pack(">I", zlib.crc32(tag + data)))


def draw(scale, destination):
    # Rounded rose arrow between the two icons. Finder supplies the labels.
    w, h = 560 * scale, 280 * scale
    raw = bytearray((w * 3 + 1) * h)
    for j in range(h):
        y = abs((j + 0.5) / scale - 125)
        row = j * (w * 3 + 1) + 1
        raw[row:row + w * 3] = bytes((255, 249, 251)) * w
        if y > 24:
            continue
        for i in range(241 * scale, 319 * scale):
            x = (i + 0.5) / scale - 280
            t = min(20, max(0, (32 - x + y) / 2))
            d = min(math.hypot(x - min(31, max(-32, x)), y),
                    math.hypot(x - 32 + t, y - t))
            alpha = min(1, max(0, (3 - d) * scale + 0.5))
            for k, delta in enumerate((22, 193, 130)):
                raw[row + i * 3 + k] -= round(delta * alpha)
    header = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    Path(destination).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
                                  + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


draw(1, background)
draw(2, ".build/install@2x.png")
