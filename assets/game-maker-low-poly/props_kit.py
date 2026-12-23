"""Shared helpers and colours for the props category (MIT).

Author coordinates: metres, +Y up, +Z forward. Separate solids always bite a few
millimetres into each other, so nothing floats and nothing shares a plane.
"""
from math import cos, sin, pi, tau
from solids import box, lathe, tube, loft

WOOD, WOOD_DARK, WOOD_LIGHT = '#b08458', '#72513a', '#c89d6b'
IRON, DARK, BLACK = '#3c4a52', '#273339', '#1a2126'
STEEL, SILVER = '#8b9ca6', '#bfcbcf'
RED, ORANGE, YELLOW = '#b94f41', '#d9843c', '#e3b23f'
TEAL, BLUE, NAVY = '#3f948f', '#3f7fa6', '#31475f'
CREAM, WHITE, GREEN = '#e6d8b8', '#e9e9e2', '#5f8a5c'
GLASS = '#173040'
LAMP, CYAN, AMBER, ALARM = '#ffe2ad', '#19b8c9', '#c96c0c', '#a8170f'


def block(x0, x1, y0, y1, z0, z1, paint, bevel=0, material=0):
    """Box given by its extents."""
    return box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0),
               paint, bevel, material=material)


def rod(start, end, radius, paint, sides=6, material=0):
    """Straight capped round bar; ``radius`` may be [start, end]."""
    return tube([start, end], radius, paint, sides=sides, material=material)


def bolt(at, facing, radius=.018, height=.014, paint=STEEL, sides=5):
    """Bolt head standing on a surface; ``facing`` is '+x', '-y', '+z' and so on."""
    head = lathe([(radius, -height * .5), (radius * .68, height)], sides, paint,
                 axis=facing[1].upper(), material=1)
    if facing[0] == '-':
        factors = [1, 1, 1]
        factors['xyz'.index(facing[1])] = -1
        head.scale(factors)
    return head.move(at)


def ring(radius, inner, low, high, sides, paint, axis='Y', center=(0, 0, 0), material=0, chamfer=0):
    """Flat hoop or washer with a rectangular (or chamfered) section."""
    if chamfer:
        profile = [(inner, low), (radius - chamfer, low), (radius, low + chamfer),
                   (radius, high - chamfer), (radius - chamfer, high), (inner, high)]
    else:
        profile = [(inner, low), (radius, low), (radius, high), (inner, high)]
    return lathe(profile, sides, paint, axis=axis, center=center, material=material, closed=True)


def diagonal_stripes(solid, low, high, x0, x1, pitch, paint, where):
    """Cut slanted stripes INTO the faces selected by ``where`` (seen along Z)."""
    lean = high - low
    x = x0 - lean
    while x < x1:
        inside = solid.region([(x, low - .01), (x + pitch / 2, low - .01), (x + pitch / 2 + lean, high + .01),
                               (x + lean, high + .01)], 'Z', where)
        solid.paint(paint, inside)
        x += pitch


def cushion(center, size, paint, crown=.04, pinch=.82):
    """Soft pillow: flat at the seam, bulging in the middle, rounded corners."""
    cx, cy, cz = center
    w, h, d = (s / 2 for s in size)
    levels = ((-h, pinch), (-h * .55, .97), (0, 1.0), (h * .55, .96), (h, pinch * .93))
    stations, rings = [], []
    for y, k in levels:
        a, b = w * k, d * k
        rx, rz = min(a, b) * .32, min(a, b) * .32
        outline = []
        for sx, sz, start in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
            for j in range(3):
                angle = (start + j / 2) * pi / 2
                outline.append((sx * (a - rx) + rx * cos(angle), sz * (b - rz) + rz * sin(angle)))
        stations.append(y)
        rings.append(outline)
    pillow = loft(stations, rings, paint, axis='Y')
    if crown:
        top = len(pillow.verts)
        for v in pillow.verts:
            if v.y > h * .9:
                v.y += crown * (1 - (v.x / w) ** 2 * .5 - (v.z / d) ** 2 * .5)
    return pillow.move((cx, cy, cz))
