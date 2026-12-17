import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from palette import AMBER, BONE, INK, MINT, NIGHT, ORCHID, SKY, SLATE, dither  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
PREVIEW_DIR = ROOT / ".verification" / "assets"

GRID = 64
CENTER = (32.0, 33.0)


class Grid:
    def __init__(self, size=GRID):
        self.size = size
        self.pixels = [[None] * size for _ in range(size)]

    def put(self, x, y, color):
        if 0 <= x < self.size and 0 <= y < self.size:
            self.pixels[y][x] = color

    def get(self, x, y):
        if 0 <= x < self.size and 0 <= y < self.size:
            return self.pixels[y][x]
        return None

    def cells(self):
        for y, row in enumerate(self.pixels):
            for x, color in enumerate(row):
                if color is not None:
                    yield x, y, color

    def stamp(self, other):
        for x, y, color in other.cells():
            self.put(x, y, color)

    def to_image(self, scale, background=None):
        image = Image.new("RGBA", (self.size, self.size), (0, 0, 0, 0))
        for x, y, color in self.cells():
            image.putpixel((x, y), color + (255,))
        image = image.resize((self.size * scale, self.size * scale), Image.NEAREST)
        if background is None:
            return image
        opaque = Image.new("RGB", image.size, background)
        opaque.paste(image, (0, 0), image)
        return opaque


def inside_polygon(px, py, polygon):
    sign = 0
    for (x1, y1), (x2, y2) in zip(polygon, polygon[1:] + polygon[:1]):
        side = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)
        if abs(side) < 1e-9:
            continue
        current = 1 if side > 0 else -1
        if sign and current != sign:
            return False
        sign = current
    return True


def fill_polygon(grid, polygon, color):
    for y in range(grid.size):
        for x in range(grid.size):
            if inside_polygon(x + 0.5, y + 0.5, polygon):
                grid.put(x, y, checker(x, y, color))


def checker(x, y, color):
    if isinstance(color[0], tuple):
        return color[(x + y) % 2]
    return color


def outline(grid, mask, color):
    for y in range(grid.size):
        for x in range(grid.size):
            if mask.get(x, y) is not None:
                continue
            around = [mask.get(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            if any(c is not None for c in around):
                grid.put(x, y, color)


GEM_TOP = 17
GEM_GIRDLE = 26
GEM_APEX = (32, 50)
TABLE_XS = (23, 29, 35, 41)
GIRDLE_XS = (14, 23, 32, 41, 50)
CROWN_COLORS = (MINT, BONE, SKY, MINT, ORCHID, SKY, SLATE)
PAVILION_COLORS = (SKY, ORCHID, SLATE, (SLATE, NIGHT))


def crown_facets():
    table = [(x, GEM_TOP) for x in TABLE_XS]
    girdle = [(x, GEM_GIRDLE) for x in GIRDLE_XS]
    facets = []
    for i in range(len(table)):
        facets.append([girdle[i], table[i], girdle[i + 1]])
        if i + 1 < len(table):
            facets.append([table[i], girdle[i + 1], table[i + 1]])
    return facets


def pavilion_facets():
    girdle = [(x, GEM_GIRDLE) for x in GIRDLE_XS]
    return [[girdle[i], girdle[i + 1], GEM_APEX] for i in range(len(girdle) - 1)]


def draw_gem(grid):
    gem = Grid()
    for facet, color in zip(crown_facets(), CROWN_COLORS):
        fill_polygon(gem, facet, color)
    for facet, color in zip(pavilion_facets(), PAVILION_COLORS):
        fill_polygon(gem, facet, color)
    outline(grid, gem, INK)
    grid.stamp(gem)


ORBIT_RADII = (27.5, 8.5)
ORBIT_ROLL = math.radians(-13)
ORBIT_SEGMENTS = 20


def orbit_point(angle):
    x = ORBIT_RADII[0] * math.cos(angle)
    y = ORBIT_RADII[1] * math.sin(angle)
    rx = x * math.cos(ORBIT_ROLL) - y * math.sin(ORBIT_ROLL)
    ry = x * math.sin(ORBIT_ROLL) + y * math.cos(ORBIT_ROLL)
    return CENTER[0] + rx, CENTER[1] + ry


def orbit_samples(front):
    segment = 2 * math.pi / ORBIT_SEGMENTS
    for i in range(1440):
        angle = 2 * math.pi * i / 1440
        if (angle % segment) > segment * 0.8:
            continue
        if (math.sin(angle) > 0) == front:
            x, y = orbit_point(angle)
            yield int(x), int(y)


def draw_orbit(grid, front):
    body = MINT if front else SLATE
    points = set(orbit_samples(front))
    for x, y in points:
        for dy in range(3):
            grid.put(x, y + dy, body)
    if front:
        for x, y in points:
            grid.put(x, y + 3, INK)
        for x, y in points:
            if (x, y - 1) not in points:
                grid.put(x, y, BONE)


def draw_sparkle(grid, cx, cy, arm):
    for d in range(1, arm + 1):
        for x, y in ((cx + d, cy), (cx - d, cy), (cx, cy + d), (cx, cy - d)):
            grid.put(x, y, AMBER)
    grid.put(cx, cy, BONE)


SPLATS = ((10, 22, SKY), (53, 45, MINT), (13, 48, ORCHID))


def draw_splats(grid):
    for x, y, color in SPLATS:
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            grid.put(x + dx, y + dy, color)


def draw_reticle(grid, inset=8, arm=7, color=BONE):
    far = GRID - 1 - inset
    for corner_x, sx in ((inset, 1), (far, -1)):
        for corner_y, sy in ((inset, 1), (far, -1)):
            for d in range(arm):
                for t in range(2):
                    grid.put(corner_x + sx * d, corner_y + sy * t, color)
                    grid.put(corner_x + sx * t, corner_y + sy * d, color)


def background():
    grid = Grid()
    for y in range(GRID):
        for x in range(GRID):
            distance = math.hypot(x + 0.5 - CENTER[0], y + 0.5 - CENTER[1]) / (GRID * 0.62)
            grid.put(x, y, dither(x, y, 1.15 - distance * 1.3, INK, NIGHT))
    return grid


def emblem():
    grid = Grid()
    draw_splats(grid)
    draw_orbit(grid, front=False)
    draw_gem(grid)
    draw_orbit(grid, front=True)
    draw_sparkle(grid, 45, 15, 3)
    draw_sparkle(grid, 18, 11, 1)
    return grid


def icon_grid():
    grid = background()
    draw_reticle(grid)
    grid.stamp(emblem())
    return grid


def render_text(text, font_path, size):
    font = ImageFont.truetype(str(font_path), size)
    left, top, right, bottom = font.getbbox(text)
    image = Image.new("L", (right - left + 2, bottom - top + 2), 0)
    ImageDraw.Draw(image).text((1 - left, 1 - top), text, font=font, fill=255)
    return image.point(lambda v: 255 if v >= 128 else 0)


WORDMARK_SIZE = 23
WORDMARK_SCALE = 6
SPLASH_SIZE = 1024
SPLASH_SCALE = 12


def wordmark_image(scale):
    text = render_text("GOTCHA IRL", ASSETS / "fonts" / "PixelifySans-Bold.ttf", WORDMARK_SIZE)
    canvas = Image.new("RGBA", (text.width + 1, text.height + 1), (0, 0, 0, 0))
    canvas.paste(Image.new("RGBA", text.size, SLATE + (255,)), (1, 1), text)
    canvas.paste(Image.new("RGBA", text.size, BONE + (255,)), (0, 0), text)
    return canvas.resize((canvas.width * scale, canvas.height * scale), Image.NEAREST)


def splash_wordmark():
    mark = emblem().to_image(SPLASH_SCALE)
    mark = mark.crop(mark.getbbox())
    word = wordmark_image(WORDMARK_SCALE)
    gap = 4 * SPLASH_SCALE
    height = mark.height + gap + word.height
    canvas = Image.new("RGBA", (SPLASH_SIZE, SPLASH_SIZE), (0, 0, 0, 0))
    top = (SPLASH_SIZE - height) // 2
    canvas.paste(mark, ((SPLASH_SIZE - mark.width) // 2, top))
    canvas.paste(word, ((SPLASH_SIZE - word.width) // 2, top + mark.height + gap), word)
    return canvas


def main():
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    scale = 1024 // GRID

    icon = icon_grid().to_image(scale, background=INK)
    icon.save(ASSETS / "icon.png", optimize=True)
    icon.resize((180, 180), Image.LANCZOS).save(PREVIEW_DIR / "icon-180.png")
    icon.resize((60, 60), Image.LANCZOS).save(PREVIEW_DIR / "icon-60.png")
    icon.resize((48, 48), Image.LANCZOS).save(ASSETS / "favicon.png", optimize=True)

    emblem().to_image(scale).save(ASSETS / "splash-icon.png", optimize=True)
    splash_wordmark().save(ASSETS / "splash-wordmark.png", optimize=True)


if __name__ == "__main__":
    main()
