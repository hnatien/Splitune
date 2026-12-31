"""Turns the renders of instruments.py and records.py into the files the site serves. Needs Pillow and numpy.

    python scripts/art/webp.py <png dir> <out dir>
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

# The page picks one by the picture's width and the screen's density (marketing/instrument-picture.tsx, plan-cards.tsx).
WIDTHS = (480, 800, 1200)


def blur(layer, radius):
    """A box blur, along each axis in turn."""
    for axis in (0, 1):
        ends = [(radius + 1, radius) if a == axis else (0, 0) for a in (0, 1)]
        total = np.cumsum(np.pad(layer.astype(float), ends, mode="edge"), axis=axis)
        size = total.shape[axis]
        after = np.take(total, range(2 * radius + 1, size), axis)
        layer = (after - np.take(total, range(size - 2 * radius - 1), axis)) / (2 * radius + 1)
    return layer


src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for path in sorted(src.glob("*.png")):
    px = np.array(Image.open(path).convert("RGBA")).astype(float)
    h = px.shape[0]
    # The shadow fades out towards the top, so no edge shows where the picture begins on its plate. A
    # close one fills its plate and has no such edge.
    reach = 1 if path.stem.endswith("-close") else h * 0.08
    fade = np.clip(np.arange(h) / reach, 0, 1)[:, None]
    shadow = px[..., :3].max(axis=2) < 6
    # Its last grain is smoothed away among its own pixels: the alpha is stored without loss, since a
    # lossy one turns a soft shadow into steps, and grain is most of what that would weigh.
    soft = px[..., 3]
    for _ in range(3):
        soft = blur(soft * shadow, 4) / np.maximum(blur(shadow, 4), 1e-6)
    px[..., 3] = np.where(shadow, soft * fade, px[..., 3])
    px[..., :3][shadow] = 0
    image = Image.fromarray(px.round().astype("uint8"), "RGBA")
    for width in WIDTHS:
        small = image.resize((width, round(width * image.height / image.width)), Image.LANCZOS)
        small.save(out / f"{path.stem}-{width}.webp", quality=80, method=6)
