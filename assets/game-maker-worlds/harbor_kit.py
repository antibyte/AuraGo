"""Palette and building parts of the harbour set (MIT).

A Caribbean port around 1700: lime plaster over rubble stone, dark timber,
terracotta barrel tiles, weathered dock planks, tarred piles and rope.
Author coordinates: metres, +Y up, +Z forward. Separate solids always sink
into each other by a few millimetres, so no two faces share a plane.
"""
from math import cos, sin, tau
from mathutils import Vector
from buildkit import prism
from solids import box, extrude, lathe, tube

PLASTER = '#e7dabb'
PLASTER_SHADE = '#d6c5a0'
MORTAR = '#84776a'
STONES = ('#a2927b', '#8f8271', '#b3a288', '#998a78', '#857a6c')
BRICK = ('#b0644a', '#9c5440', '#bd7656')
TIMBER = '#5e4434'
TIMBER_LIGHT = '#7b5b43'
PLANKS = ('#94806a', '#a28e74', '#857360', '#998269', '#8d7b69', '#aa9578')
PLANK_END = '#6b5848'
TAR = '#40332b'
ROPE = '#c3a06a'
ROPE_SHADE = '#a5845a'
MOSS = '#68793f'
MOSS_DARK = '#506234'
BARNACLE = '#c8c2a8'
TEAL = '#578b84'
TEAL_DARK = '#416d69'
TILES = ('#c06a46', '#b25a3d', '#cb7b52', '#a9533a')
TILE_DEEP = '#8a4632'
IRON = '#3d4449'
GLASS = '#2b4250'


def rnd(seed, index=0):
    """Deterministic value 0..1."""
    value = sin(seed * 127.1 + index * 311.7 + 17.3) * 43758.5453
    return value - int(value // 1)


def pick(options, seed, index=0):
    return options[int(rnd(seed, index) * len(options)) % len(options)]


def cube(g, x0, x1, y0, y1, z0, z1, paint, material=0, bevel=0):
    box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0),
        paint, bevel=bevel, material=material).into(g)


def slab(g, outline, low, high, paint, axis='X', material=0):
    """Extruded outline. axis 'X': (z, y); 'Y': (x, z); 'Z': (x, y)."""
    extrude(outline, low, high, paint, axis, material).into(g)


def turn(g, profile, sides, paint, at=(0, 0, 0), axis='Y', material=0, closed=False):
    lathe(profile, sides, paint, axis=axis, center=at, material=material, closed=closed).into(g)


def rope(g, path, radius=.022, paint=ROPE, sides=6, smooth=4, material=0):
    tube(path, radius, paint, sides=sides, smooth=smooth, material=material).into(g)


def nail(g, x, y, z, size=.014, paint=IRON):
    """Nail head on a floor, sunk 6 mm."""
    cube(g, x - size, x + size, y - .006, y + .002, z - size, z + size, paint, 1)


def stone(g, place, u0, u1, y0, y1, n0, n1, paint, seed, seam_low=False, seam_high=False):
    """Rubble stone on a wall plane. ``place(u, y, n)`` maps to model space.

    The back outline is irregular and the face is pulled in, which reads as a
    rounded stone for twenty triangles. A seam side stays square, so the two
    halves of a stone cut by a module edge close up.
    """
    w, h = u1 - u0, y1 - y0
    cut = [min(w, h) * (.08 + .34 * rnd(seed, k)) for k in range(4)]
    a, b, c, d = cut
    if seam_low:
        a = d = 0
    if seam_high:
        b = c = 0
    back = [(u0, y0 + a), (u0 + a, y0), (u1 - b, y0), (u1, y0 + b),
            (u1, y1 - c), (u1 - c, y1), (u0 + d, y1), (u0, y1 - d)]
    back = [p for i, p in enumerate(back) if i == 0 or (p != back[i - 1] and p != back[0])]
    inset = min(.028, min(w, h) * .18)
    if w > .2:                                   # a fifth and sixth corner break the capsule shape
        back.insert(back.index((u1 - b, y0)), (u0 + w * (.35 + .3 * rnd(seed, 7)), y0 + h * .14 * rnd(seed, 8)))
        back.insert(back.index((u0 + d, y1)), (u0 + w * (.35 + .3 * rnd(seed, 9)), y1 - h * .16 * rnd(seed, 10)))
    front = []
    for u, y in back:
        fu = u if (seam_low and u == u0) or (seam_high and u == u1) else u + (inset if u < (u0 + u1) / 2 else -inset)
        fy = y + (inset if y < (y0 + y1) / 2 else -inset)
        front.append((fu, fy))
    prism(g, [place(u, y, n0) for u, y in back], [place(u, y, n1) for u, y in front], paint)


def rubble(g, place, u0, u1, y0, y1, n0, n1, seed, rows=3, mossy=.35, seam=True):
    """Courses of rubble over a mortar bed. Cut stones at both ends match."""
    shares = (1.18, .94, .88) if rows == 3 else (1,) * rows
    levels = [y0]
    for share in shares:
        levels.append(levels[-1] + (y1 - y0) * share / sum(shares))
    for row in range(rows):
        low, high = levels[row], levels[row + 1]
        widths, at, k = [], u0, 0
        while at < u1 - 1e-6:
            w = .17 + .33 * rnd(seed + row * 7, k)
            if u1 - at - w < .17:
                w = u1 - at
            widths.append((at, at + w))
            at += w
            k += 1
        for k, (a, b) in enumerate(widths):
            first, last = k == 0, k == len(widths) - 1
            end = seam and (first or last)
            paint = STONES[(row * 2) % len(STONES)] if end else pick(STONES, seed + row, k)
            depth = n1 - .012 if end else n1 - .03 * rnd(seed + 3 + row, k)
            if row == 0 and not end and rnd(seed + 9, k) < mossy:
                paint = pick((MOSS, MOSS_DARK), seed, k)
            gap = .008
            stone(g, place, a if first else a + gap, b if last else b - gap, low + (gap if row else 0),
                  high - gap, n0, depth, paint, seed + row * 13 + k, first and seam, last and seam)


def planks_x(g, x0, x1, z0, z1, top, thick, seed, joints=True, nails=True, ragged=0.0):
    """Weathered boards running along X, laid from z0 to z1.

    ``ragged`` lets the board ends stop short of x0/x1 by up to that much.
    """
    widths, at, k = [], z0, 0
    while at < z1 - 1e-6:
        w = .17 + .09 * rnd(seed, k)
        if z1 - at - w < .12:
            w = z1 - at
        widths.append((at, at + w))
        at += w
        k += 1
    for k, (a, b) in enumerate(widths):
        dip = .007 * rnd(seed + 2, k)
        lo = x0 + ragged * rnd(seed + 4, k) if k % 4 else x0
        hi = x1 - ragged * rnd(seed + 5, k) if k % 3 else x1
        pieces = [(lo, hi)]
        if joints and k % 2:
            j = x0 + (x1 - x0) * (.3 + .4 * rnd(seed + 6, k))
            pieces = [(lo, j - .006), (j + .006, hi)]
        for i, (c, d) in enumerate(pieces):
            paint = pick(PLANKS, seed + 8, k * 3 + i)
            cube(g, c, d, top - thick, top - dip, a + (.006 if k else 0),
                 b - (.006 if k < len(widths) - 1 else 0), paint)
            if nails:
                for x in (c + .07, d - .07):
                    nail(g, x, top - dip, (a + b) / 2)


def planks_z(g, x0, x1, z0, z1, top, thick, seed, nails=True):
    """Short boards running along Z, side by side from x0 to x1."""
    count = max(1, round((x1 - x0) / .2))
    step = (x1 - x0) / count
    for k in range(count):
        dip = .007 * rnd(seed + 2, k)
        a, b = x0 + step * k + (.006 if k else 0), x0 + step * (k + 1) - (.006 if k < count - 1 else 0)
        cube(g, a, b, top - thick, top - dip, z0 + .012 * rnd(seed + 3, k) * (k % 3 > 0),
             z1 - .012 * rnd(seed + 4, k) * (k % 2), pick(PLANKS, seed + 8, k))
        if nails:
            for z in (z0 + .07, z1 - .07):
                nail(g, (a + b) / 2, top - dip, z)


def ring(cx, cz, radius, count, y, start=0.0):
    return [Vector((cx + radius * cos(tau * i / count + start), y, cz + radius * sin(tau * i / count + start)))
            for i in range(count)]


def lashing(g, x, z, radius, y0, turns=3, pitch=.042, sides=8):
    """Coils of rope round a post, one solid with a ribbed profile."""
    profile = [(radius - .012, y0)]
    for i in range(turns):
        y = y0 + pitch * i
        profile += [(radius + .022, y + pitch * .28), (radius + .022, y + pitch * .72),
                    (radius + .002, y + pitch)]
    profile.append((radius - .012, y0 + pitch * turns + .004))
    turn(g, profile, sides, ROPE, (x, 0, z))


def pile(g, x, z, radius, low, high, seed=0, coils=True, sides=8):
    """Tarred pile with a weedy, barnacled foot and a chamfered sawn head."""
    band = low + .22 + .16 * rnd(seed, 11)
    turn(g, [(radius * .94, low), (radius * 1.05, low + .06), (radius * 1.075, low + .18), (radius * 1.02, band),
             (radius, band + .025), (radius * .93, high - .05), (radius * .9, high - .032), (radius * .93, high - .03),
             (radius * .76, high), (0, high)],
         sides, [MOSS_DARK, MOSS_DARK, MOSS, MOSS_DARK, TAR, TAR, TAR, PLANKS[1], PLANKS[1]], (x, 0, z))
    for i in range(3 if coils else 0):
        a = tau * (i / 3 + rnd(seed, i) * .2)
        y = band - .07 + .09 * rnd(seed + 1, i)
        cx, cz = x + cos(a) * radius * 1.02, z + sin(a) * radius * 1.02
        turn(g, [(.031, y), (.016, y + .03), (0, y + .021)], 5, BARNACLE, (cx, 0, cz))
    if coils:
        lashing(g, x, z, radius * .985, high - .64, 2, .05, sides)
