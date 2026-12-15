"""Rasterize the original geometric crest into PWA icon sizes. Requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw
base = Path(__file__).resolve().parents[1] / "public" / "assets"
for dst in (192, 512):
    n = dst * 2
    p = lambda x: round(x * n / 96)
    im = Image.new("RGB", (n, n), "#102c34")
    d = ImageDraw.Draw(im)
    d.ellipse((p(19), p(19), p(77), p(77)), outline="#648578", width=p(.7))
    d.polygon([(p(x), p(y)) for x, y in [(48,15),(59,43),(81,48),(59,54),(48,81),(38,54),(15,48),(38,43)]], fill="#66e0bf")
    d.polygon([(p(x), p(y)) for x, y in [(48,31),(54,48),(48,66),(42,48)]], fill="#102c34")
    d.ellipse((p(44),p(44),p(52),p(52)),fill="#eee2bc")
    im.resize((dst,dst),Image.Resampling.LANCZOS).save(base / f"icon-{dst}.png", optimize=True)
