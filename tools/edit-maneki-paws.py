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
REGIONS = (
    (0.028, 0.545, 0.137, 0.985),
    (0.166, 0.535, 0.300, 0.955),
)

image = Image.open(ART).convert("RGBA")
width, height = image.size
if width < 1000 or height < 300 or width / height < 2.8:
    raise SystemExit(f"Unexpected Maneki artwork dimensions: {image.size}")

pixels = image.load()
for left, top, right, bottom in REGIONS:
    x1, y1 = round(left * width), round(top * height)
    x2, y2 = round(right * width), round(bottom * height)
    # Keep a neutral RGB value beneath zero alpha. It does not show in Foundry,
    # but avoids dark blocks in image viewers that mishandle transparent RGB.
    for y in range(y1, y2):
        for x in range(x1, x2):
            pixels[x, y] = (255, 255, 255, 0)

image.save(ART, format="PNG", optimize=True)
print(f"Cleared pawprints #1 and #3 from {ART} at {width}x{height}; all other artwork remains in place.")
