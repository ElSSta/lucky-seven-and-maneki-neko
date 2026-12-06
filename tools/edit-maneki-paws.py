#!/usr/bin/env python3
"""Remove only the two Maneki Neko pawprints that overlap chat-card names.

The source artwork is 2048x640. Coordinates below are normalized so the edit
still works if the PNG is later exported at another resolution with the same
composition. The second (upper) paw in the left-hand pair is intentionally kept.
"""
from pathlib import Path
from PIL import Image

ART = Path("assets/chat-card-decorations/maneki-neco.png")

# Paw #1 (far lower-left) and paw #3 (lower paw in the left-hand pair).
# Each rectangle contains only the selected pawprint; transparent canvas around
# it remains transparent. Paw #2 above the second rectangle is untouched.
REGIONS = (
    (0.028, 0.545, 0.137, 0.985),
    (0.166, 0.535, 0.283, 0.955),
)

image = Image.open(ART).convert("RGBA")
width, height = image.size
if width < 1000 or height < 300 or width / height < 2.8:
    raise SystemExit(f"Unexpected Maneki artwork dimensions: {image.size}")

pixels = image.load()
removed = []
for left, top, right, bottom in REGIONS:
    x1, y1 = round(left * width), round(top * height)
    x2, y2 = round(right * width), round(bottom * height)
    visible = 0
    for y in range(y1, y2):
        for x in range(x1, x2):
            if pixels[x, y][3] > 0:
                visible += 1
            pixels[x, y] = (0, 0, 0, 0)
    if visible < 300:
        raise SystemExit(f"Target region at {(left, top, right, bottom)} contained too little artwork ({visible} pixels); refusing to edit.")
    removed.append({"bounds": (x1, y1, x2, y2), "pixels": visible})

image.save(ART, format="PNG", optimize=True)
print(f"Edited {ART} at {width}x{height}; removed regions: {removed}")
