import random
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from palette import BONE, INK, NIGHT, dither  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "assets" / "ui"


def bayer_tile():
    tile = Image.new("RGB", (4, 4))
    for y in range(4):
        for x in range(4):
            tile.putpixel((x, y), dither(x, y, 0.25, INK, NIGHT))
    return tile


def scanline_tile():
    tile = Image.new("RGBA", (1, 4), (0, 0, 0, 0))
    tile.putpixel((0, 3), INK + (72,))
    return tile


def noise_tile(size=64, density=0.09, seed=1997):
    rng = random.Random(seed)
    tile = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    for y in range(size):
        for x in range(size):
            if rng.random() < density:
                color = BONE if rng.random() < 0.5 else INK
                tile.putpixel((x, y), color + (rng.choice((10, 16, 22)),))
    return tile


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    bayer_tile().save(OUT / "dither-bayer4.png", optimize=True)
    scanline_tile().save(OUT / "scanlines.png", optimize=True)
    noise_tile().save(OUT / "noise.png", optimize=True)


if __name__ == "__main__":
    main()
