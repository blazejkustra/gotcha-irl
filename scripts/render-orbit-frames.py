import math
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

WIDTH, HEIGHT = 1080, 1920
FPS = 30
SECONDS = 25
FOCAL = 1500.0
TARGET = (0.0, 0.45, 0.0)
ORBIT_RADIUS = 3.4
CAMERA_HEIGHT = 1.55
LIGHT = (0.45, 0.8, 0.35)
TABLE_RADIUS = 1.9
TABLE_Y = 0.0
FLOOR_Y = -0.8
WALL_RADIUS = 8.0


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def normalize(v):
    length = math.sqrt(dot(v, v)) or 1.0
    return (v[0] / length, v[1] / length, v[2] / length)


def mix(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


def scale(color, k):
    return tuple(max(0, min(255, int(c * k))) for c in color)


class Camera:
    def __init__(self, position, target):
        self.position = position
        self.forward = normalize(sub(target, position))
        self.right = normalize(cross(self.forward, (0.0, 1.0, 0.0)))
        self.up = cross(self.right, self.forward)

    def depth(self, point):
        return dot(sub(point, self.position), self.forward)

    def project(self, point):
        rel = sub(point, self.position)
        z = dot(rel, self.forward)
        if z <= 0.05:
            return None
        x = dot(rel, self.right)
        y = dot(rel, self.up)
        return (WIDTH / 2 + FOCAL * x / z, HEIGHT / 2 - FOCAL * y / z, z)

    def faces_camera(self, point, normal):
        return dot(normal, sub(self.position, point)) > 0


def lambert(normal, ambient=0.45):
    return ambient + (1 - ambient) * max(0.0, dot(normal, normalize(LIGHT)))


def vase_radius(h):
    return 0.2 + 0.16 * math.sin(h * 3.6 - 0.4) + 0.05 * math.cos(h * 9.0) + 0.04 * (1.0 - h) ** 4


VASE_HEIGHT = 1.25
GLAZE = (38, 92, 150)
GLAZE_LIGHT = (232, 226, 205)
MOTIF = (226, 178, 58)


def vase_color(h, theta):
    band = int(h * 14) % 4 == 0
    stripe = math.cos(theta * 8) > 0.82
    motif = abs(math.atan2(math.sin(theta - 0.6), math.cos(theta - 0.6))) < 0.45 and 0.35 < h < 0.75
    if motif:
        return MOTIF
    if band or stripe:
        return GLAZE_LIGHT
    return GLAZE


def vase_points():
    points = []
    rows, columns = 70, 120
    for i in range(rows):
        h = VASE_HEIGHT * (i + 0.5) / rows
        r = vase_radius(h / VASE_HEIGHT)
        dr = (vase_radius((h + 0.01) / VASE_HEIGHT) - r) / 0.01
        for j in range(columns):
            theta = 2 * math.pi * (j + 0.5 * (i % 2)) / columns
            c, s = math.cos(theta), math.sin(theta)
            position = (r * c, TABLE_Y + h, r * s)
            normal = normalize((c, -dr, s))
            points.append((position, normal, vase_color(h / VASE_HEIGHT, theta)))
    rng = random.Random(5)
    opening = vase_radius(1.0) * 0.8
    for _ in range(260):
        angle = rng.uniform(0, 2 * math.pi)
        r = opening * math.sqrt(rng.random())
        position = (r * math.cos(angle), TABLE_Y + VASE_HEIGHT, r * math.sin(angle))
        points.append((position, (0.0, 1.0, 0.0), (20, 30, 45)))
    return points


def cube_faces(center, size, yaw, color):
    cx, cy, cz = center
    half = size / 2
    c, s = math.cos(yaw), math.sin(yaw)

    def corner(dx, dy, dz):
        return (cx + dx * c - dz * s, cy + dy, cz + dx * s + dz * c)

    corners = {(dx, dy, dz): corner(dx * half, dy * half, dz * half)
               for dx in (-1, 1) for dy in (-1, 1) for dz in (-1, 1)}
    quads = (
        ((-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)),
        ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),
        ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1)),
        ((1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)),
        ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),
    )
    faces = []
    for quad in quads:
        points = [corners[k] for k in quad]
        mid = tuple(sum(p[i] for p in points) / 4 for i in range(3))
        normal = normalize(sub(mid, center))
        faces.append((points, normal, color))
    return faces


PROPS = (
    cube_faces((1.05, 0.11, 0.55), 0.22, 0.4, (196, 64, 72)),
    cube_faces((-0.95, 0.09, -0.75), 0.18, 1.1, (70, 160, 110)),
    cube_faces((-0.55, 0.13, 1.1), 0.26, 0.2, (225, 190, 70)),
)


def wall_panels():
    rng = random.Random(42)
    panels = []
    segments = 36
    for i in range(segments):
        a0 = 2 * math.pi * i / segments
        a1 = 2 * math.pi * (i + 1) / segments
        tone = rng.choice(((205, 200, 188), (190, 186, 176), (214, 208, 196)))
        if i % 9 == 4:
            tone = (120, 150, 180)
        if i % 12 == 7:
            tone = (90, 70, 60)
        panels.append((a0, a1, tone, i))
    return panels


WALLS = wall_panels()


def draw_background(draw, camera):
    horizon = HEIGHT / 2 - FOCAL * camera.forward[1] / math.sqrt(1 - camera.forward[1] ** 2)
    for y in range(0, HEIGHT, 8):
        color = mix((150, 140, 128), (96, 86, 76), min(1.0, max(0.0, (y - horizon) / (HEIGHT - horizon))))
        draw.rectangle((0, y, WIDTH, y + 8), fill=color if y > horizon else (200, 196, 186))
    for a0, a1, tone, index in WALLS:
        quad = [
            (WALL_RADIUS * math.cos(a0), FLOOR_Y, WALL_RADIUS * math.sin(a0)),
            (WALL_RADIUS * math.cos(a1), FLOOR_Y, WALL_RADIUS * math.sin(a1)),
            (WALL_RADIUS * math.cos(a1), 3.2, WALL_RADIUS * math.sin(a1)),
            (WALL_RADIUS * math.cos(a0), 3.2, WALL_RADIUS * math.sin(a0)),
        ]
        projected = [camera.project(p) for p in quad]
        if any(p is None for p in projected):
            continue
        shade = 0.85 + 0.15 * math.cos((a0 + a1) / 2 - 0.8)
        draw.polygon([p[:2] for p in projected], fill=scale(tone, shade))
        if index % 6 == 1:
            frame = [
                (WALL_RADIUS * 0.99 * math.cos(a0 + 0.03), 0.6, WALL_RADIUS * 0.99 * math.sin(a0 + 0.03)),
                (WALL_RADIUS * 0.99 * math.cos(a1 - 0.03), 0.6, WALL_RADIUS * 0.99 * math.sin(a1 - 0.03)),
                (WALL_RADIUS * 0.99 * math.cos(a1 - 0.03), 1.6, WALL_RADIUS * 0.99 * math.sin(a1 - 0.03)),
                (WALL_RADIUS * 0.99 * math.cos(a0 + 0.03), 1.6, WALL_RADIUS * 0.99 * math.sin(a0 + 0.03)),
            ]
            framed = [camera.project(p) for p in frame]
            if all(framed):
                draw.polygon([p[:2] for p in framed], fill=(60, 80, 110), outline=(40, 36, 30), width=6)


def table_ring(radius, y, count=96):
    return [(radius * math.cos(2 * math.pi * i / count), y, radius * math.sin(2 * math.pi * i / count))
            for i in range(count)]


def draw_table(draw, camera):
    top = table_ring(TABLE_RADIUS, TABLE_Y)
    bottom = table_ring(TABLE_RADIUS, TABLE_Y - 0.07)
    for i in range(len(top)):
        j = (i + 1) % len(top)
        quad = [top[i], top[j], bottom[j], bottom[i]]
        normal = normalize((top[i][0] + top[j][0], 0.0, top[i][2] + top[j][2]))
        if camera.faces_camera(top[i], normal):
            draw.polygon([camera.project(p)[:2] for p in quad], fill=scale((120, 84, 56), lambert(normal, 0.5)))
    draw.polygon([camera.project(p)[:2] for p in top], fill=(176, 132, 92))
    cells = 12
    step = 2 * TABLE_RADIUS * 0.62 / cells
    origin = -step * cells / 2
    for gx in range(cells):
        for gz in range(cells):
            x0, z0 = origin + gx * step, origin + gz * step
            quad = [(x0, TABLE_Y, z0), (x0 + step, TABLE_Y, z0), (x0 + step, TABLE_Y, z0 + step), (x0, TABLE_Y, z0 + step)]
            color = (58, 96, 78) if (gx + gz) % 2 else (70, 112, 92)
            draw.polygon([camera.project(p)[:2] for p in quad], fill=color)
    for k in range(cells + 1):
        line = origin + k * step
        a = camera.project((line, TABLE_Y, origin))
        b = camera.project((line, TABLE_Y, -origin))
        c = camera.project((origin, TABLE_Y, line))
        d = camera.project((-origin, TABLE_Y, line))
        draw.line((a[:2], b[:2]), fill=(206, 222, 196), width=2)
        draw.line((c[:2], d[:2]), fill=(206, 222, 196), width=2)


def draw_shadow(image, camera):
    overlay = Image.new("L", image.size, 0)
    shadow_draw = ImageDraw.Draw(overlay)
    ring = table_ring(0.42, TABLE_Y + 0.001, 48)
    shadow_draw.polygon([camera.project((p[0] - 0.12, p[1], p[2] - 0.08))[:2] for p in ring], fill=120)
    overlay = overlay.filter(ImageFilter.GaussianBlur(24))
    image.paste((20, 24, 22), (0, 0), overlay)


def visible_prop_faces(camera):
    faces = []
    for cube in PROPS:
        for points, normal, color in cube:
            mid = tuple(sum(p[i] for p in points) / 4 for i in range(3))
            if camera.faces_camera(mid, normal):
                faces.append((camera.depth(mid), points, normal, color))
    return faces


def draw_vase_and_props(draw, camera, points):
    items = []
    for position, normal, color in points:
        if not camera.faces_camera(position, normal):
            continue
        projected = camera.project(position)
        light = lambert(normal)
        highlight = max(0.0, dot(normal, normalize(sub(normalize(LIGHT), camera.forward)))) ** 24
        shaded = mix(scale(color, light), (255, 255, 255), min(1.0, highlight * 0.8))
        items.append((projected[2], "splat", projected, shaded))
    for depth, quad, normal, color in visible_prop_faces(camera):
        items.append((depth, "face", [camera.project(p)[:2] for p in quad], scale(color, lambert(normal))))
    items.sort(key=lambda item: -item[0])
    for _, kind, geometry, color in items:
        if kind == "face":
            draw.polygon(geometry, fill=color)
        else:
            x, y, z = geometry
            radius = 0.024 * FOCAL / z
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)


def camera_at(frame, total):
    t = frame / total
    angle = 2 * math.pi * t + 0.04 * math.sin(2 * math.pi * t * 3)
    wobble = random.Random(frame // 3)
    height = CAMERA_HEIGHT + 0.12 * math.sin(2 * math.pi * t * 2) + wobble.uniform(-0.004, 0.004)
    radius = ORBIT_RADIUS + 0.1 * math.sin(2 * math.pi * t * 1.5)
    position = (radius * math.cos(angle), height, radius * math.sin(angle))
    target = (TARGET[0] + wobble.uniform(-0.006, 0.006), TARGET[1] + wobble.uniform(-0.006, 0.006), TARGET[2])
    return Camera(position, target)


def render(frame, total, points):
    camera = camera_at(frame, total)
    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    draw_background(draw, camera)
    draw_table(draw, camera)
    draw_shadow(image, camera)
    draw_vase_and_props(draw, camera, points)
    return image


def main():
    total = FPS * SECONDS
    frames = range(total) if len(sys.argv) < 2 else [int(a) for a in sys.argv[1:]]
    points = vase_points()
    out = sys.stdout.buffer
    for frame in frames:
        out.write(render(frame, total, points).tobytes())


if __name__ == "__main__":
    main()
