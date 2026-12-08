# python3 -I inset.py <name> <page> <dpi> <x0 y0 x1 y1 in preview px (40 dpi)> <out.png> [width=1400] [rotate=0]
# Renders (if needed) the page at dpi, crops the box, prints the crop's origin in full-res px and its scale.
import sys, os, subprocess
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
D = "/tmp/claude-0/s/225731735485/scratchpad/hand/dl/"
name, page, dpi = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
x0, y0, x1, y1 = [float(v) * dpi / 40 for v in sys.argv[4:8]]
out = sys.argv[8]; W = int(sys.argv[9]) if len(sys.argv) > 9 else 1400; rot = int(sys.argv[10]) if len(sys.argv) > 10 else 0
big = f"{D}{name}big-{page}.png"
if not os.path.exists(big):
    subprocess.run(["pdftoppm", "-r", str(dpi), "-f", str(page), "-l", str(page), "-png", f"{D}{name}.pdf", f"{D}{name}big"], check=True)
    for f in os.listdir(D):
        if f.startswith(f"{name}big-") and f != f"{name}big-{page}.png" and f.endswith(f"-{page}.png"): os.rename(D + f, big)
im = Image.open(big)
c = im.crop((int(x0), int(y0), int(x1), int(y1)))
if rot: c = c.rotate(rot, expand=True)
k = W / c.size[0]
c.resize((W, int(c.size[1] * k))).save(out)
print(f"origin {int(x0)} {int(y0)} full-res px per display px {1 / k:.4f} (rot {rot})")
