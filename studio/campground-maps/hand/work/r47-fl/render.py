# Render a check crop: lidar intensity (or relief) + OSM lanes + OSM site points (ref) + LOO-fitted map label.
#   python3 -I render.py <cm> <analysis.json> <out.png> <x0> <y0> <x1> <y1> [scale px/m] [layer]
import json, sys
from PIL import Image, ImageDraw, ImageFont
cm, an, out = sys.argv[1:4]
x0, y0, x1, y1 = map(float, sys.argv[4:8])
sc = float(sys.argv[8]) if len(sys.argv) > 8 else 3
layer = sys.argv[9] if len(sys.argv) > 9 else "intensity"
d = json.load(open(an))
st = json.load(open(f"{cm}/hand/work/va-first-landing.staging.json"))
fr = st["frame"]["frame"]
im = Image.open(f"{cm}/.cache/pointcloud/ridb-usd-va-first-landing/{layer}.png").convert("RGB")
box = (int((x0 - fr["x"]) / 0.5), int((y0 - fr["y"]) / 0.5), int((x1 - fr["x"]) / 0.5), int((y1 - fr["y"]) / 0.5))
im = im.crop(box).resize((int((x1 - x0) * sc), int((y1 - y0) * sc)), Image.BILINEAR)
dr = ImageDraw.Draw(im)
P = lambda m: ((m[0] - x0) * sc, (m[1] - y0) * sc)
try: font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
except Exception: font = ImageFont.load_default()
for wy in d["ways"]:
    dr.line([P(p) for p in wy["m"]], fill=(0, 200, 255), width=1)
# 10 m grid ticks
import math
for gx in range(int(math.ceil(x0 / 50) * 50), int(x1), 50):
    dr.line([P((gx, y0)), P((gx, y0 + 3))], fill=(255, 0, 0), width=2); dr.text(P((gx + 1, y0 + 1)), str(gx), fill=(255, 0, 0), font=font)
for gy in range(int(math.ceil(y0 / 50) * 50), int(y1), 50):
    dr.line([P((x0, gy)), P((x0 + 3, gy))], fill=(255, 0, 0), width=2); dr.text(P((x0 + 1, gy + 1)), str(gy), fill=(255, 0, 0), font=font)
for c, s in d["sites"].items():
    if "m" not in s: continue
    p = P(s["m"])
    if "loo" in s:
        q = P(s["loo"])
        bad = s["looR"] > 25
        col = (255, 0, 255) if bad else (0, 160, 0)
        dr.line([p, q], fill=col, width=1)
        dr.line([(q[0] - 4, q[1] - 4), (q[0] + 4, q[1] + 4)], fill=col, width=2); dr.line([(q[0] - 4, q[1] + 4), (q[0] + 4, q[1] - 4)], fill=col, width=2)
    dr.ellipse([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4], fill=(255, 140, 0), outline=(0, 0, 0))
    dr.text((p[0] + 5, p[1] - 7), c, fill=(0, 0, 0), font=font, stroke_width=2, stroke_fill=(255, 255, 255))
for nm in d["named"]:
    p = P(nm["m"]); dr.rectangle([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4], outline=(255, 0, 0), width=2)
im.save(out)
print(im.size)
