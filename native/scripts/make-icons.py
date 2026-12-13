#!/usr/bin/env python3
"""Genera iconos, foreground adaptativo y splash para el APK a partir de icon-512.png.

Solo usa la librería estándar (PNG RGBA de 8 bits, sin entrelazado).
"""
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NATIVE = Path(__file__).resolve().parents[1]
SRC = ROOT / "icon-512.png"
RES = NATIVE / "android" / "app" / "src" / "main" / "res"

BG = (10, 10, 10, 255)  # #0a0a0a


def png_read(path):
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("no es PNG")
    pos = 8
    width = height = None
    color_type = bit_depth = interlace = None
    idat = []
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
        elif kind == b"IEND":
            break
    if bit_depth != 8 or color_type != 6 or interlace != 0:
        raise ValueError("se esperaba PNG RGBA 8-bit sin entrelazado")
    raw = zlib.decompress(b"".join(idat))
    stride = width * 4
    rows = []
    prev = bytearray(stride)
    off = 0
    for _ in range(height):
        filt = raw[off]
        off += 1
        line = bytearray(raw[off:off + stride])
        off += stride
        for i in range(stride):
            a = line[i - 4] if i >= 4 else 0
            b = prev[i]
            c = prev[i - 4] if i >= 4 else 0
            if filt == 1:
                line[i] = (line[i] + a) & 0xFF
            elif filt == 2:
                line[i] = (line[i] + b) & 0xFF
            elif filt == 3:
                line[i] = (line[i] + ((a + b) >> 1)) & 0xFF
            elif filt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        rows.append([tuple(line[i:i + 4]) for i in range(0, stride, 4)])
        prev = line
    return width, height, rows


def png_write(path, width, height, rows):
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))

    def chunk(kind, body):
        return (struct.pack(">I", len(body)) + kind + body +
                struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF))

    out = bytearray(b"\x89PNG\r\n\x1a\n")
    out += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    out += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    out += chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(out))


def sample(rows, sw, sh, x, y):
    x = min(max(x, 0), sw - 1)
    y = min(max(y, 0), sh - 1)
    return rows[y][x]


def resize(rows, sw, sh, tw, th):
    out = []
    for ty in range(th):
        sy = (ty + 0.5) * sh / th - 0.5
        y0 = int(sy)
        fy = sy - y0
        y1 = min(y0 + 1, sh - 1)
        line = []
        for tx in range(tw):
            sx = (tx + 0.5) * sw / tw - 0.5
            x0 = int(sx)
            fx = sx - x0
            x1 = min(x0 + 1, sw - 1)
            p00 = sample(rows, sw, sh, x0, y0)
            p10 = sample(rows, sw, sh, x1, y0)
            p01 = sample(rows, sw, sh, x0, y1)
            p11 = sample(rows, sw, sh, x1, y1)
            # interpolación con alfa premultiplicado
            def mix(a, b, f):
                return tuple(a[i] * (1 - f) + b[i] * f for i in range(4))
            top = mix(p00, p10, fx)
            bot = mix(p01, p11, fx)
            px = mix(top, bot, fy)
            a = px[3]
            if a <= 1e-6:
                line.append((0, 0, 0, 0))
            else:
                line.append(tuple(min(255, max(0, int(round(px[i] / a * 255)))) if i < 3 else
                                  min(255, max(0, int(round(a)))) for i in range(4)))
        out.append(line)
    return out


def round_mask(rows, size):
    out = []
    cx = cy = (size - 1) / 2.0
    radius = size / 2.0 - 0.5
    for y in range(size):
        line = []
        for x in range(size):
            r, g, b, a = rows[y][x]
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            edge = radius - d
            if edge <= -1:
                f = 0.0
            elif edge >= 1:
                f = 1.0
            else:
                f = (edge + 1) / 2
            line.append((r, g, b, int(round(a * f))))
        out.append(line)
    return out


def canvas(size, bg, icon=None, scale=0.62):
    rows = [[bg for _ in range(size)] for _ in range(size)]
    if icon is None:
        return rows
    iw, ih, irows = icon
    target = max(1, int(round(size * scale)))
    small = resize(irows, iw, ih, target, target)
    ox = (size - target) // 2
    oy = (size - target) // 2
    for y in range(target):
        for x in range(target):
            r, g, b, a = small[y][x]
            if a == 0:
                continue
            br, bgc, bb, ba = rows[oy + y][ox + x]
            af = a / 255.0
            rows[oy + y][ox + x] = (
                int(round(r * af + br * (1 - af))),
                int(round(g * af + bgc * (1 - af))),
                int(round(b * af + bb * (1 - af))),
                255,
            )
    return rows


def main():
    sw, sh, rows = png_read(SRC)
    icon = (sw, sh, rows)

    densities = {
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    fg_sizes = {
        "mdpi": 108,
        "hdpi": 162,
        "xhdpi": 216,
        "xxhdpi": 324,
        "xxxhdpi": 432,
    }

    for name, size in densities.items():
        base = resize(rows, sw, sh, size, size)
        png_write(RES / f"mipmap-{name}" / "ic_launcher.png", size, size, base)
        png_write(RES / f"mipmap-{name}" / "ic_launcher_round.png", size, size, round_mask(base, size))
        fg = canvas(fg_sizes[name], (0, 0, 0, 0), icon, scale=0.62)
        png_write(RES / f"mipmap-{name}" / "ic_launcher_foreground.png", fg_sizes[name], fg_sizes[name], fg)

    # Splash por densidad y orientación.
    splash = {
        "mdpi": (320, 480),
        "hdpi": (480, 800),
        "xhdpi": (720, 1280),
        "xxhdpi": (960, 1600),
        "xxxhdpi": (1280, 1920),
    }
    for name, (w, h) in splash.items():
        for orient, (ow, oh) in {"port": (w, h), "land": (h, w)}.items():
            size = max(ow, oh)
            bg_rows = [[BG for _ in range(ow)] for _ in range(oh)]
            target = int(round(min(ow, oh) * 0.34))
            small = resize(rows, sw, sh, target, target)
            ox = (ow - target) // 2
            oy = (oh - target) // 2
            for y in range(target):
                for x in range(target):
                    r, g, b, a = small[y][x]
                    if a == 0:
                        continue
                    br, bgc, bb, _ = bg_rows[oy + y][ox + x]
                    af = a / 255.0
                    bg_rows[oy + y][ox + x] = (
                        int(round(r * af + br * (1 - af))),
                        int(round(g * af + bgc * (1 - af))),
                        int(round(b * af + bb * (1 - af))),
                        255,
                    )
            png_write(RES / f"drawable-{orient}-{name}" / "splash.png", ow, oh, bg_rows)

    # Splash base (algunos dispositivos usan drawable/splash).
    base_size = 1024
    bg_rows = canvas(base_size, BG, icon, scale=0.28)
    png_write(RES / "drawable" / "splash.png", base_size, base_size, bg_rows)

    # Icono de notificación (vector blanco).
    drawable = RES / "drawable" / "ic_stat_codeagenda.xml"
    drawable.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        '    android:width="24dp" android:height="24dp"\n'
        '    android:viewportWidth="24" android:viewportHeight="24">\n'
        '    <path android:fillColor="#FFFFFFFF"\n'
        '        android:pathData="M9.4,16.6L4.8,12l4.6,-4.6L8,6l-6,6 6,6 1.4,-1.4zM14.6,16.6l4.6,-4.6 -4.6,-4.6L16,6l6,6 -6,6 -1.4,-1.4z"/>\n'
        '</vector>\n',
        encoding="utf-8",
    )

    (RES / "values" / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        '    <color name="ic_launcher_background">#0A0A0A</color>\n'
        '</resources>\n',
        encoding="utf-8",
    )

    print("iconos y splash generados")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("error:", exc, file=sys.stderr)
        raise
