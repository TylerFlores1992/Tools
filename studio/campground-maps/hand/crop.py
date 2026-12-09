# python3 -I crop.py <in.png> <half> <x0 y0 x1 y1 (m)> <out.png> [scale=2]
import sys
from PIL import Image
im = Image.open(sys.argv[1]); half = float(sys.argv[2]); x0, y0, x1, y1 = map(float, sys.argv[3:7])
k = im.size[0] / (2 * half); sc = float(sys.argv[8]) if len(sys.argv) > 8 else 2
c = im.crop((int((x0 + half) * k), int((y0 + half) * k), int((x1 + half) * k), int((y1 + half) * k)))
c.resize((int(c.size[0] * sc), int(c.size[1] * sc)), Image.LANCZOS).save(sys.argv[7])
