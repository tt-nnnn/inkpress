"""生成 Inkpress 演示用抽象图像（Pillow + numpy，零外部素材）。"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "seed"
OUT.mkdir(parents=True, exist_ok=True)

CREAM = (245, 237, 221)
INK = (28, 25, 21)
VERMILION = (180, 71, 46)
MOSS = (77, 106, 74)
INDIGO = (47, 72, 88)
GOLD = (201, 168, 106)
CLAY = (201, 123, 90)


def gradient(w, h, stops):
    ys = np.linspace(0.0, 1.0, h)
    arr = np.zeros((h, 3), dtype=np.float64)
    positions = [p for p, _ in stops]
    for c in range(3):
        values = [color[c] for _, color in stops]
        arr[:, c] = np.interp(ys, positions, values)
    arr = np.repeat(arr[:, None, :], w, axis=1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def radial(size, center, radius, color, alpha=255, falloff=1.0):
    w, h = size
    y, x = np.ogrid[:h, :w]
    dist = np.sqrt((x - center[0]) ** 2 + (y - center[1]) ** 2) / radius
    mask = np.clip(1.0 - dist**falloff, 0.0, 1.0) ** 1.6
    layer = np.zeros((h, w, 4), dtype=np.uint8)
    layer[..., 0] = color[0]
    layer[..., 1] = color[1]
    layer[..., 2] = color[2]
    layer[..., 3] = (mask * alpha).astype(np.uint8)
    return Image.fromarray(layer, "RGBA")


def grain(img, amount=5.0, seed=7):
    rng = np.random.default_rng(seed)
    arr = np.asarray(img.convert("RGB")).astype(np.float32)
    noise = rng.normal(0, amount, (arr.shape[0], arr.shape[1], 1))
    arr = np.clip(arr + noise, 0, 255)
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def vignette(img, strength=0.22):
    w, h = img.size
    y, x = np.ogrid[:h, :w]
    r = np.sqrt(((x - w / 2) / (w * 0.62)) ** 2 + ((y - h / 2) / (h * 0.62)) ** 2)
    mask = np.clip(1.0 - strength * np.clip(r - 0.35, 0, 1) / 0.65, 0, 1)
    arr = np.asarray(img).astype(np.float32) * mask[..., None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def soft_layer(size):
    return Image.new("RGBA", size, (0, 0, 0, 0))


def composite(base, layer, blur=0):
    if blur:
        layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return Image.alpha_composite(base.convert("RGBA"), layer)


def wave(y0, amp, freq, phase, w, steps=140):
    points = []
    for i in range(steps + 1):
        x = w * i / steps
        y = y0 + amp * np.sin(freq * x / w * 2 * np.pi + phase)
        points.append((x, y))
    return points


def leaf(size, color, angle):
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.ellipse([0, 0, w - 1, h - 1], fill=color)
    return layer.rotate(angle, expand=True, resample=Image.BICUBIC)


# ---------------------------------------------------------------------------
# 01 日落台地
# ---------------------------------------------------------------------------
def terrace():
    w, h = 1600, 1100
    base = gradient(w, h, [
        (0.0, (242, 228, 204)),
        (0.42, (233, 186, 148)),
        (0.68, (206, 126, 92)),
        (1.0, (150, 74, 58)),
    ]).convert("RGBA")
    base = Image.alpha_composite(base, radial((w, h), (1100, 300), 420, (255, 240, 210), 230))
    base = Image.alpha_composite(base, radial((w, h), (1100, 300), 900, (255, 214, 170), 70))

    sun = soft_layer((w, h))
    d = ImageDraw.Draw(sun)
    d.ellipse([1100 - 118, 300 - 118, 1100 + 118, 300 + 118], fill=(250, 235, 206, 235))
    base = composite(base, sun)

    hills = soft_layer((w, h))
    d = ImageDraw.Draw(hills)
    points = wave(640, 42, 1.4, 0.6, w) + [(w, h), (0, h)]
    d.polygon(points, fill=(150, 96, 78, 190))
    points = wave(760, 52, 1.1, 2.1, w) + [(w, h), (0, h)]
    d.polygon(points, fill=(107, 63, 54, 215))
    points = wave(910, 38, 0.8, 4.0, w) + [(w, h), (0, h)]
    d.polygon(points, fill=(62, 40, 35, 235))
    base = composite(base, hills, blur=1.2)

    lines = soft_layer((w, h))
    d = ImageDraw.Draw(lines)
    for i in range(4):
        y = 700 + i * 62
        d.line(wave(y, 26, 1.2, 1.2 + i, w), fill=(247, 221, 190, 55), width=2)
    for i in range(3):
        y = 940 + i * 52
        d.line(wave(y, 18, 0.9, 3.0 + i, w), fill=(214, 165, 128, 35), width=2)
    base = composite(base, lines, blur=1.6)

    return grain(vignette(base.convert("RGB")), 4.2, seed=11)


# ---------------------------------------------------------------------------
# 02 拱与影
# ---------------------------------------------------------------------------
def arches():
    w, h = 1200, 1600
    base = gradient(w, h, [
        (0.0, (242, 233, 216)),
        (1.0, (226, 211, 186)),
    ]).convert("RGBA")

    shadow = soft_layer((w, h))
    sd = ImageDraw.Draw(shadow)
    arch_defs = [
        (110, 470, 300, 760, VERMILION),
        (450, 330, 300, 900, INDIGO),
        (790, 560, 300, 690, GOLD),
    ]
    for x, y, aw, ah, _ in arch_defs:
        sd.pieslice([x + 18, y + 24, x + aw + 18, y + aw + 24], 180, 360, fill=(30, 24, 18, 55))
        sd.rectangle([x + 18, y + aw / 2 + 24, x + aw + 18, y + ah + 24], fill=(30, 24, 18, 55))
    base = composite(base, shadow, blur=26)

    layer = soft_layer((w, h))
    d = ImageDraw.Draw(layer)
    for x, y, aw, ah, color in arch_defs:
        d.pieslice([x, y, x + aw, y + aw], 180, 360, fill=(*color, 235))
        d.rectangle([x, y + aw / 2, x + aw, y + ah], fill=(*color, 235))
    # 细线
    d.line([(90, 1240), (1110, 1240)], fill=(28, 25, 21, 90), width=2)
    d.line([(90, 1288), (520, 1288)], fill=(28, 25, 21, 50), width=2)
    d.ellipse([960, 1200, 1110, 1350], outline=(28, 25, 21, 55), width=2)
    base = composite(base, layer, blur=0.6)
    return grain(vignette(base.convert("RGB"), 0.18), 3.4, seed=23)


# ---------------------------------------------------------------------------
# 03 植物研究
# ---------------------------------------------------------------------------
def botanical():
    w = h = 1400
    base = gradient(w, h, [
        (0.0, (30, 48, 38)),
        (0.55, (43, 66, 51)),
        (1.0, (24, 38, 30)),
    ]).convert("RGBA")
    base = Image.alpha_composite(base, radial((w, h), (1080, 260), 520, (201, 168, 106), 90))
    base = Image.alpha_composite(base, radial((w, h), (1080, 260), 210, (226, 198, 143), 60))

    stems = soft_layer((w, h))
    d = ImageDraw.Draw(stems)
    rng = np.random.default_rng(5)
    colors = [(217, 201, 168, 200), (127, 146, 112, 210), (180, 71, 46, 175), (201, 168, 106, 160)]
    for i in range(7):
        x0 = 180 + i * 175 + rng.integers(-30, 30)
        ctrl = (x0 + rng.integers(-180, 180), 420 + rng.integers(-80, 80))
        end = (x0 + rng.integers(-140, 140), 200 + rng.integers(-40, 100))
        pts = []
        for t in np.linspace(0, 1, 60):
            px = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * ctrl[0] + t**2 * end[0]
            py = (1 - t) ** 2 * 1320 + 2 * (1 - t) * t * ctrl[1] + t**2 * end[1]
            pts.append((px, py))
        color = colors[i % len(colors)]
        d.line(pts, fill=color, width=3)
        for j in range(2, 7):
            idx = min(len(pts) - 1, int(len(pts) * j / 7))
            px, py = pts[idx]
            angle = rng.integers(-70, 70)
            leaf_img = leaf((190, 74), (*color[:3], 205), angle)
            stems.alpha_composite(leaf_img, (int(px - leaf_img.width / 2), int(py - leaf_img.height / 2)))
            leaf_img2 = leaf((150, 58), (*color[:3], 160), angle + 180)
            stems.alpha_composite(leaf_img2, (int(px - leaf_img2.width / 2), int(py - leaf_img2.height / 2)))
    base = composite(base, stems, blur=0.8)
    return grain(vignette(base.convert("RGB"), 0.28), 4.8, seed=41)


# ---------------------------------------------------------------------------
# 04 朱砂与留白
# ---------------------------------------------------------------------------
def red_moon():
    w, h = 1600, 900
    base = gradient(w, h, [
        (0.0, (247, 240, 226)),
        (1.0, (236, 224, 204)),
    ]).convert("RGBA")

    mottle = soft_layer((w, h))
    rng = np.random.default_rng(3)
    noise = rng.normal(0, 40, (h // 4, w // 4)).astype(np.float32)
    noise = np.clip(128 + noise, 0, 255).repeat(4, axis=0).repeat(4, axis=1)[:h, :w]
    mottle = Image.fromarray(np.dstack([noise] * 3 + [np.full_like(noise, 26)]).astype(np.uint8), "RGBA")
    base = composite(base, mottle, blur=18)

    circle = soft_layer((w, h))
    d = ImageDraw.Draw(circle)
    d.ellipse([920, 120, 1560, 760], fill=(*VERMILION, 238))
    base = composite(base, circle, blur=1.2)

    texture = soft_layer((w, h))
    td = ImageDraw.Draw(texture)
    for i in range(40):
        y = 150 + i * 15
        td.line([(930, y), (1550, y)], fill=(120, 40, 24, 22), width=2)
    base = composite(base, texture, blur=4)

    lines = soft_layer((w, h))
    d = ImageDraw.Draw(lines)
    d.line([(150, 300), (150, 610)], fill=(*INK, 170), width=2)
    d.line([(150, 300), (640, 300)], fill=(*INK, 170), width=2)
    d.line([(150, 610), (700, 610)], fill=(*INK, 90), width=2)
    d.rectangle([150, 676, 236, 762], fill=(*INK, 210))
    d.ellipse([1210, 700, 1330, 820], outline=(247, 240, 226, 160), width=3)
    base = composite(base, lines)
    return grain(vignette(base.convert("RGB"), 0.2), 4.0, seed=57)


# ---------------------------------------------------------------------------
# 05 潮汐
# ---------------------------------------------------------------------------
def tide():
    w, h = 1200, 1500
    base = gradient(w, h, [
        (0.0, (16, 31, 44)),
        (0.45, (28, 52, 69)),
        (1.0, (12, 24, 35)),
    ]).convert("RGBA")
    base = Image.alpha_composite(base, radial((w, h), (900, 260), 320, (226, 231, 216), 120))
    base = Image.alpha_composite(base, radial((w, h), (900, 260), 640, (201, 214, 200), 40))

    moon = soft_layer((w, h))
    d = ImageDraw.Draw(moon)
    d.ellipse([830, 190, 970, 330], fill=(240, 236, 214, 235))
    base = composite(base, moon)

    waves = soft_layer((w, h))
    d = ImageDraw.Draw(waves)
    colors = [
        (26, 49, 66, 200),
        (33, 62, 81, 210),
        (42, 78, 99, 215),
        (51, 94, 115, 220),
        (65, 112, 132, 225),
        (36, 70, 90, 235),
    ]
    for i, color in enumerate(colors):
        y0 = 760 + i * 118
        points = wave(y0, 26 + i * 3, 1.1 + i * 0.07, i * 1.2, w) + [(w, h), (0, h)]
        d.polygon(points, fill=color)
    for i in range(7):
        y = 800 + i * 96
        d.line(wave(y, 18, 1.3, i, w), fill=(188, 214, 218, 34), width=2)
    base = composite(base, waves, blur=1.4)
    return grain(vignette(base.convert("RGB"), 0.3), 4.4, seed=71)


# ---------------------------------------------------------------------------
# 06 网格练习
# ---------------------------------------------------------------------------
def grid_study():
    w, h = 1500, 1000
    base = gradient(w, h, [
        (0.0, (246, 238, 224)),
        (1.0, (235, 224, 204)),
    ]).convert("RGBA")
    layer = soft_layer((w, h))
    d = ImageDraw.Draw(layer)
    for x in range(0, w, 100):
        d.line([(x, 0), (x, h)], fill=(28, 25, 21, 22), width=1)
    for y in range(0, h, 100):
        d.line([(0, y), (w, y)], fill=(28, 25, 21, 22), width=1)

    d.rectangle([120, 130, 520, 470], fill=(*VERMILION, 225))
    d.rectangle([560, 130, 760, 330], fill=(*INDIGO, 225))
    d.ellipse([840, 90, 1180, 430], fill=(*MOSS, 210))
    d.rectangle([1220, 520, 1420, 720], fill=(*GOLD, 230))
    d.rectangle([120, 610, 420, 860], outline=(*INK, 150), width=2)
    d.line([(460, 560), (1180, 900)], fill=(*INK, 170), width=2)
    d.line([(120, 560), (120, 860)], fill=(*INK, 120), width=2)
    d.ellipse([980, 640, 1120, 780], outline=(*INK, 110), width=2)
    base = composite(base, layer)
    return grain(vignette(base.convert("RGB"), 0.16), 3.2, seed=89)


def main():
    items = [
        ("sunset-terrace.png", terrace()),
        ("arches-in-shadow.png", arches()),
        ("botanical-study.png", botanical()),
        ("cinnabar-field.png", red_moon()),
        ("night-tide.png", tide()),
        ("grid-study.png", grid_study()),
    ]
    for name, image in items:
        path = OUT / name
        image.save(path, "PNG", optimize=True)
        print(f"{path.name}: {image.size[0]}x{image.size[1]} {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
