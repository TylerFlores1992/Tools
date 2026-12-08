# python3 -I check.py <naip.png> <half> <sites.json> x0 y0 x1 y1 <out.png> [scale=3]
import sys, json
from PIL import Image, ImageDraw, ImageFont
im = Image.open(sys.argv[1]).convert("RGB"); half = float(sys.argv[2]); sites = json.load(open(sys.argv[3]))
x0, y0, x1, y1 = map(float, sys.argv[4:8]); out = sys.argv[8]; sc = float(sys.argv[9]) if len(sys.argv) > 9 else 3
k = im.size[0] / (2 * half)
c = im.crop((int((x0 + half) * k), int((y0 + half) * k), int((x1 + half) * k), int((y1 + half) * k)))
K = k * sc
c = c.resize((int(c.size[0] * sc), int(c.size[1] * sc)), Image.LANCZOS)
d = ImageDraw.Draw(c); f = ImageFont.load_default(size=18)
for s in sites:
    X, Y = (s["m"][0] - x0) * K, (s["m"][1] - y0) * K
    if not (0 <= X < c.size[0] and 0 <= Y < c.size[1]): continue
    d.ellipse((X - 5, Y - 5, X + 5, Y + 5), outline=(255, 0, 255), width=3)
    d.text((X + 7, Y - 10), s["code"], font=f, fill=(255, 255, 0), stroke_width=3, stroke_fill=(0, 0, 0))
c.save(out)
