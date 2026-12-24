"""Generate the app icon (rounded red play button) for Windows.

Outputs:
  build/icon.ico  - multi-size icon for the EXE/installer
  assets/icon.png - 512px in-app logo
  assets/tray.png - 32px tray icon
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
S = 1024
SS = 4  # supersampling


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def make_icon(size=1024):
    canvas = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    w = size * SS
    margin = round(w * 0.055)
    radius = round(w * 0.235)
    box = (margin, margin, w - margin, w - margin)
    bw = box[2] - box[0]

    # Vertical gradient (YouTube-ish red).
    top = (255, 33, 64)
    bottom = (204, 0, 28)
    grad = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for y in range(bw):
        gd.line((0, y, bw, y), fill=lerp(top, bottom, y / max(1, bw - 1)) + (255,))

    mask = rounded_mask(bw, radius)
    icon = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    icon.paste(grad, (0, 0), mask)

    # Soft top highlight.
    hl = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    hd.rounded_rectangle((0, 0, bw, round(bw * 0.52)), radius=radius, fill=(255, 255, 255, 34))
    hl = hl.filter(ImageFilter.GaussianBlur(bw * 0.06))
    icon = Image.alpha_composite(icon, Image.composite(hl, Image.new("RGBA", (bw, bw), (0, 0, 0, 0)), mask))

    # Subtle inner border.
    border = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    bd = ImageDraw.Draw(border)
    bd.rounded_rectangle((0, 0, bw - 1, bw - 1), radius=radius, outline=(255, 255, 255, 30), width=max(2, bw // 220))
    icon = Image.alpha_composite(icon, border)

    # Play triangle with a soft shadow.
    tri_w = bw * 0.34
    tri_h = bw * 0.42
    cx = bw * 0.525
    cy = bw * 0.5
    pts = [
        (cx - tri_w * 0.42, cy - tri_h / 2),
        (cx - tri_w * 0.42, cy + tri_h / 2),
        (cx + tri_w * 0.58, cy),
    ]

    shadow = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.polygon([(x + bw * 0.012, y + bw * 0.022) for x, y in pts], fill=(0, 0, 0, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(bw * 0.022))
    icon = Image.alpha_composite(icon, shadow)

    fg = Image.new("RGBA", (bw, bw), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fg)
    fd.polygon(pts, fill=(255, 255, 255, 255))
    icon = Image.alpha_composite(icon, fg)

    canvas.alpha_composite(icon, (margin, margin))
    return canvas.resize((size, size), Image.LANCZOS)


def main():
    build = ROOT / "build"
    assets = ROOT / "assets"
    build.mkdir(exist_ok=True)
    assets.mkdir(exist_ok=True)

    master = make_icon(1024)
    master.save(assets / "icon.png")

    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    frames = [make_icon(s) for s in sizes]
    frames[-1].save(
        build / "icon.ico",
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=frames[:-1],
    )
    # Pillow's ICO writer uses the largest image; rebuild explicitly for crisp small sizes.
    ico_images = [make_icon(s) for s in sizes]
    ico_images[-1].save(build / "icon.ico", format="ICO", sizes=[(s, s) for s in sizes])

    make_icon(32).save(assets / "tray.png")
    make_icon(64).save(assets / "tray@2x.png")
    make_icon(256).save(assets / "icon-256.png")
    print("Icon written to", build / "icon.ico")


if __name__ == "__main__":
    main()
