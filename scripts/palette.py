INK = (0x16, 0x13, 0x1F)
NIGHT = (0x2A, 0x24, 0x40)
SLATE = (0x57, 0x50, 0x79)
BONE = (0xF1, 0xE9, 0xD2)
MINT = (0x5F, 0xD6, 0xA4)
SKY = (0x58, 0xA6, 0xE8)
ORCHID = (0xB6, 0x7C, 0xF0)
AMBER = (0xF5, 0xC0, 0x4A)

PALETTE = (INK, NIGHT, SLATE, BONE, MINT, SKY, ORCHID, AMBER)

BAYER4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def bayer_threshold(x, y):
    return (BAYER4[y % 4][x % 4] + 0.5) / 16


def dither(x, y, amount, low, high):
    return high if amount > bayer_threshold(x, y) else low
