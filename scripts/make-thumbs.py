import sys
from pathlib import Path
from PIL import Image

SIZE = 480


def crop_square(image: Image.Image) -> Image.Image:
    width, height = image.size
    side = int(width * 0.92)
    top = int(height * 0.5 - side / 2 + height * 0.03)
    left = (width - side) // 2
    return image.crop((left, top, left + side, top + side))


def main(source_dir: str, out_dir: str) -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for full in sorted(Path(source_dir).glob("*-full.png")):
        slug = full.name.removesuffix("-full.png")
        square = crop_square(Image.open(full).convert("RGB"))
        square.resize((SIZE, SIZE), Image.LANCZOS).save(out / f"{slug}.png", optimize=True)
        print(slug)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
