from pathlib import Path
from PIL import Image

INK = (0x16, 0x13, 0x1F)
NIGHT = (0x2A, 0x24, 0x40)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
SCALE = 3
LEVELS = {"dither-25": 4, "dither-50": 8, "dither-75": 12}


def tile(threshold: int, low, high) -> Image.Image:
    image = Image.new("RGB", (4 * SCALE, 4 * SCALE))
    for y in range(4):
        for x in range(4):
            color = high if BAYER[y][x] < threshold else low
            for dy in range(SCALE):
                for dx in range(SCALE):
                    image.putpixel((x * SCALE + dx, y * SCALE + dy), color)
    return image


def main() -> None:
    out = Path(__file__).resolve().parent.parent / "assets" / "ui"
    out.mkdir(parents=True, exist_ok=True)
    for name, threshold in LEVELS.items():
        tile(threshold, INK, NIGHT).save(out / f"{name}@3x.png")


if __name__ == "__main__":
    main()
