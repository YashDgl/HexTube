"""Generate the HexTube logo assets (PNG + multi-size ICO) with Pillow."""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
BUILD = os.path.join(ROOT, "build")
os.makedirs(ASSETS, exist_ok=True)
os.makedirs(BUILD, exist_ok=True)

S = 4  # supersampling factor


def hex_points(cx, cy, rx, ry):
    # Wide flat-top hexagon
    return [
        (cx - rx * 0.5, cy - ry),
        (cx + rx * 0.5, cy - ry),
        (cx + rx, cy),
        (cx + rx * 0.5, cy + ry),
        (cx - rx * 0.5, cy + ry),
        (cx - rx, cy),
    ]


def make(size):
    n = size * S
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))

    # Diagonal gradient fill clipped to hexagon
    grad = Image.new("RGBA", (n, n))
    px = grad.load()
    c1 = (255, 42, 85)     # vibrant crimson
    c2 = (168, 46, 255)    # electric violet
    c3 = (0, 194, 255)     # cyan accent
    for y in range(n):
        ty = y / max(1, n - 1)
        for x in range(n):
            t = (x / max(1, n - 1)) * 0.55 + ty * 0.45
            if t < 0.5:
                k = t * 2
                r = int(c1[0] + (c2[0] - c1[0]) * k)
                g = int(c1[1] + (c2[1] - c1[1]) * k)
                b = int(c1[2] + (c2[2] - c1[2]) * k)
            else:
                k = (t - 0.5) * 2
                r = int(c2[0] + (c3[0] - c2[0]) * k)
                g = int(c2[1] + (c3[1] - c2[1]) * k)
                b = int(c2[2] + (c3[2] - c2[2]) * k)
            px[x, y] = (r, g, b, 255)

    mask = Image.new("L", (n, n), 0)
    md = ImageDraw.Draw(mask)
    pad = int(n * 0.05)
    md.polygon(hex_points(n / 2, n / 2, (n / 2) - pad, (n / 2) - pad), fill=255)
    # Slightly soften silhouette edges for anti-aliasing
    mask = mask.filter(ImageFilter.GaussianBlur(radius=max(1, S * 0.35)))
    img.paste(grad, (0, 0), mask)

    draw = ImageDraw.Draw(img, "RGBA")
    pts = hex_points(n / 2, n / 2, (n / 2) - pad, (n / 2) - pad)
    draw.line(pts + [pts[0]], fill=(255, 255, 255, 70), width=max(1, int(n * 0.012)), joint="curve")

    # Subtle top gloss
    gloss = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gloss)
    gd.ellipse((n * 0.15, -n * 0.25, n * 0.85, n * 0.55), fill=(255, 255, 255, 38))
    gloss = gloss.filter(ImageFilter.GaussianBlur(radius=n * 0.06))
    gloss.putalpha(Image.composite(gloss.getchannel("A"), Image.new("L", (n, n), 0), mask))
    img = Image.alpha_composite(img, gloss)
    draw = ImageDraw.Draw(img, "RGBA")

    # Play triangle with soft drop shadow
    cx, cy = n / 2, n / 2
    tri = [
        (cx - n * 0.145, cy - n * 0.215),
        (cx - n * 0.145, cy + n * 0.215),
        (cx + n * 0.235, cy),
    ]
    shadow = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.polygon([(x, y + n * 0.02) for (x, y) in tri], fill=(0, 0, 0, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=n * 0.025))
    shadow.putalpha(Image.composite(shadow.getchannel("A"), Image.new("L", (n, n), 0), mask))
    img = Image.alpha_composite(img, shadow)
    draw = ImageDraw.Draw(img, "RGBA")
    draw.polygon(tri, fill=(255, 255, 255, 250))

    return img.resize((size, size), Image.Resampling.LANCZOS)


sizes = [16, 24, 32, 48, 64, 128, 256, 512]
imgs = {s: make(s) for s in sizes}
imgs[512].save(os.path.join(ASSETS, "icon.png"))
imgs[256].save(os.path.join(ASSETS, "icon-256.png"))
imgs[32].save(os.path.join(ASSETS, "tray.png"))
imgs[64].save(os.path.join(ASSETS, "tray@2x.png"))
imgs[256].save(
    os.path.join(BUILD, "icon.ico"),
    format="ICO",
    sizes=[(s, s) for s in [16, 24, 32, 48, 64, 128, 256]],
)
print("HexTube logo assets written")
