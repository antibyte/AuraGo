"""Building parts of the eight harbour buildings (MIT).

Shares palette and rubble masonry with the harbour modules (harbor_kit).
Author coordinates: metres, +Y up, +Z the entrance side. Separate solids sink
into each other so that no two faces share a plane.
"""
from math import cos, sin, tau, pi
from mathutils import Vector
from buildkit import prism, leaf, T
from solids import Solid, box, lathe, tube, extrude, tone
from harbor_kit import (MORTAR, STONES, BRICK, TIMBER, TIMBER_LIGHT, PLANKS, ROPE, ROPE_SHADE, MOSS, MOSS_DARK,
    TEAL, TILES, IRON, GLASS, rnd, pick, cube)

LAMP = '#ffcd85'
CREAM = '#efe4c6'
BAMBOO = ('#bd9a58', '#a98646', '#cbaa66', '#b09150')
THATCH = ('#b99a58', '#a58647', '#c5a968', '#977a41', '#b09252')
NAVY = '#2f4a66'
RED = '#a8433a'
BRASS = '#d0a44a'


def poly(g, outline, low, high, paint, axis='Z', material=0):
    extrude(outline, low, high, paint, axis, material).into(g)


def beam(g, a, b, width, paint=TIMBER, depth=None, material=0, bevel=0):
    a, b = Vector(a), Vector(b)
    rot = (b - a).to_track_quat('Z', 'Y').to_matrix()
    part = box((0, 0, 0), (width, depth or width, (b - a).length), paint, bevel=bevel, material=material)
    part.transform(rot, (a + b) / 2)
    part.into(g)


def cord(g, path, radius=.022, paint=ROPE, sides=4, smooth=1, material=0, closed=False):
    tube(path, radius, paint, sides=sides, smooth=smooth, material=material, closed=closed).into(g)


def spin(g, profile, sides, paint, at=(0, 0, 0), axis='Y', material=0, closed=False):
    lathe(profile, sides, paint, axis=axis, center=at, material=material, closed=closed).into(g)


# -- masonry ------------------------------------------------------------------

def block(g, place, a, b, y0, y1, n0, n1, paint, seed):
    """Rough dressed stone: two opposite corners knocked off, face drawn in."""
    w, h = b - a, y1 - y0
    c, e = (min(w, h) * (.16 + .26 * rnd(seed, k)) for k in range(2))
    top = y1 - h * .09 * rnd(seed, 3)
    if rnd(seed, 2) < .5:
        back = [(a + c, y0), (b, y0), (b, top - e), (b - e, top), (a, top - h * .07), (a, y0 + c)]
    else:
        back = [(a, y0), (b - c, y0), (b, y0 + c), (b, top - h * .07), (a + e, top), (a, top - e)]
    cu, cy = (a + b) / 2, (y0 + y1) / 2
    d = min(.026, min(w, h) * .09)
    front = [(u - d if u > cu else u + d, y - d if y > cy else y + d) for u, y in back]
    prism(g, [place(u, y, n0) for u, y in back], [place(u, y, n1) for u, y in front], paint)


def masonry(g, place, u0, u1, y0, y1, n0, n1, seed, rows, mossy=.28):
    """Rubble courses of large stones over a mortar bed."""
    prism(g, [place(u, y, n0 + .012) for u, y in ((u0 + .01, y0), (u1 - .01, y0), (u1 - .01, y1 - .02), (u0 + .01, y1 - .02))],
          [place(u, y, n0 + .045) for u, y in ((u0 + .01, y0), (u1 - .01, y0), (u1 - .01, y1 - .02), (u0 + .01, y1 - .02))],
          MORTAR)
    step = (y1 - y0) / rows
    for row in range(rows):
        at, k = u0, 0
        while at < u1 - 1e-6:
            w = .3 + .5 * rnd(seed + row * 7, k) if rows > 1 else .55 + .6 * rnd(seed + row * 7, k)
            if u1 - at - w < .3:
                w = u1 - at
            paint = pick(STONES, seed + row, k)
            if row == 0 and rnd(seed + 9, k) < mossy:
                paint = pick((MOSS, MOSS_DARK), seed, k)
            block(g, place, at + .008, at + w - .008, y0 + step * row + (.008 if row else 0),
                  y0 + step * (row + 1) - .008, n0, n1 - .03 * rnd(seed + 3 + row, k), paint, seed + row * 13 + k)
            at += w
            k += 1


def plinth(g, side, u0, u1, y1, seed, rows=2, y0=0.0, gaps=(), proud=.075):
    mossy = .12 if rows == 1 else .28
    """Rubble foot on a wall face, left open at the ``gaps`` (u ranges)."""
    spans, at = [], u0
    for a, b in sorted(gaps):
        spans.append((at, a))
        at = b
    spans.append((at, u1))
    for k, (a, b) in enumerate(spans):
        if b - a > .2:
            masonry(g, side.p, a, b, y0, y1, T - .03, T + proud, seed + k * 31, rows, mossy)


def quoins(g, x, z, sx, sz, y0, y1, seed, paint=None, h=.34):
    """Alternating long and short dressed stones round an outer corner.

    (x, z) is the corner of the two wall faces, sx/sz point outwards.
    """
    count = max(1, round((y1 - y0) / h))
    h = (y1 - y0) / count
    for i in range(count):
        lx, lz = (.46, .27) if i % 2 else (.27, .46)
        lx += .05 * rnd(seed, i)
        out = .085 + .012 * (i % 2)
        x0, x1 = sorted((x + sx * out, x - sx * lx))
        z0, z1 = sorted((z + sz * out, z - sz * lz))
        box(((x0 + x1) / 2, y0 + h * (i + .5), (z0 + z1) / 2), (x1 - x0, h - .014, z1 - z0),
            paint or pick(STONES, seed, i)).into(g)


def patch(g, side, u, y, seed, scale=1.0):
    """Fallen plaster: brick courses in a shallow ragged bed."""
    ragged = [(-.3, -.05), (-.24, -.17), (-.05, -.19), (.14, -.16), (.29, -.04), (.24, .1), (.18, .18),
              (-.02, .2), (-.2, .14)]
    side.prism([(u + a * scale, y + b * scale) for a, b in ragged], T - .02, T + .008, MORTAR)
    for row, spans in enumerate((((-.16, -.01), (.01, .13)), ((-.22, -.08), (-.06, .09), (.11, .22)),
                                 ((-.15, .01), (.03, .17)), ((-.08, .09),))):
        v = y + (-.14 + .08 * row) * scale
        for k, (a, b) in enumerate(spans):
            side.box(u + a * scale, u + b * scale, v, v + .064 * scale, T - .01,
                     T + .02 + .003 * rnd(seed, row * 3 + k), pick(BRICK, seed + row, k))


# -- openings -----------------------------------------------------------------

def louvre(g, side, a, b, y0, y1, paint=TEAL, face=T):
    """One open louvred shutter lying back against the wall."""
    for u0, u1 in ((a, a + .055), (b - .055, b)):
        side.box(u0, u1, y0, y1, face - .012, face + .055, paint)
    for y in (y0 + .002, y1 - .072):
        side.box(a + .04, b - .04, y, y + .07, face - .008, face + .048, tone(paint, .8))
    count = max(3, int((y1 - y0) / .3))
    for k in range(count):
        y = y0 + .09 + k * (y1 - y0 - .2) / (count - .4)
        if False:
            continue
        side.wedge(a + .05, b - .05, y, y + .15, y + .06, face - .004, face + .045, tone(paint, 1.08))


def casement(g, side, hole, shutters=TEAL, frame=CREAM, sill=None, lintel=TIMBER, bars=False, width=None,
             face=T, glass=GLASS):
    """Framed dark glass set back in a real opening, sill, lintel, shutters."""
    u0, u1, y0, y1 = hole
    side.frame(u0 - .012, u1 + .012, y0 - .012, y1 + .012, .075, -.02, .05, frame)
    side.box(u0 + .04, u1 - .04, y0 + .04, y1 - .04, -.03, -.004, glass, 2)
    side.box((u0 + u1) / 2 - .022, (u0 + u1) / 2 + .022, y0 + .05, y1 - .05, -.01, .032, frame)
    side.box(u0 + .05, u1 - .05, y0 + (y1 - y0) * .6, y0 + (y1 - y0) * .6 + .036, -.012, .026, frame)
    if bars:
        for k in range(1, 4):
            u = u0 + (u1 - u0) * k / 4
            side.box(u - .016, u + .016, y0 - .02, y1 + .02, face - .035, face - .003, IRON, 1)
    side.wedge(u0 - .1, u1 + .1, y0 - .1, y0 + .016, y0 - .03, face - .03, face + .12, sill or STONES[2])
    if lintel:
        side.box(u0 - .13, u1 + .13, y1 - .006, y1 + .15, face - .03, face + .06, lintel)
    if shutters:
        w = width or (u1 - u0) / 2
        louvre(g, side, u0 - w - .03, u0 - .025, y0 + .01, y1 - .005, shutters, face)
        louvre(g, side, u1 + .025, u1 + w + .03, y0 + .01, y1 - .005, shutters, face)


def portal(g, side, u, y0, width, height, paint=TEAL, frame=TIMBER, double=False, angle=68, step=True):
    """Lined door opening with open leaves swung inwards."""
    u0, u1, top = u - width / 2, u + width / 2, y0 + height
    for a, b in ((u0 - .11, u0 + .06), (u1 - .06, u1 + .11)):
        side.box(a, b, y0 - .004, top + .03, -T - .03, T + .045, frame)
    side.box(u0 - .17, u1 + .17, top - .05, top + .13, -T - .034, T + .062, frame)
    if double:
        leaf(side, u0 + .06, 1, y0, width / 2 - .08, height - .07, angle, paint, metal=IRON)
        leaf(side, u1 - .06, -1, y0, width / 2 - .08, height - .07, angle, paint, metal=IRON)
    else:
        leaf(side, u0 + .06, 1, y0, width - .13, height - .07, angle, paint, metal=IRON)
    if step:
        side.box(u0 + .02, u1 - .02, y0 - .02, y0 + .022, -T - .05, T + .09, STONES[2])


def lantern(g, at, hang=0.0):
    """Iron lantern with a warm pane; ``at`` is the centre of the light."""
    x, y, z = at
    spin(g, [(.05, y - .12), (.085, y - .095), (.085, y - .08)], 6, IRON, (x, 0, z), material=1)
    spin(g, [(.058, y - .085), (.078, y + .075)], 6, LAMP, (x, 0, z), material=3)
    spin(g, [(.12, y + .062), (.09, y + .1), (.03, y + .16), (0, y + .165)], 6, IRON, (x, 0, z), material=1)
    for k in range(3):
        a = tau * k / 3
        beam(g, (x + cos(a) * .07, y - .09, z + sin(a) * .07), (x + cos(a) * .08, y + .085, z + sin(a) * .08),
             .016, IRON, material=1)
    if hang:
        cord(g, [(x, y + .15, z), (x, y + .165 + hang, z)], .012, IRON, material=1)


def wall_lantern(g, side, u, y, face=T):
    side.box(u - .05, u + .05, y + .12, y + .3, face - .03, face + .025, IRON, 1)
    side.box(u - .016, u + .016, y + .235, y + .265, face, face + .2, IRON, 1)
    lantern(g, side.p(u, y, face + .18), .09)


# -- roofs --------------------------------------------------------------------

def tile_piece(g, a, b, across, up, half, paint, clip=None):
    """Half-round barrel tile from a (lower) to b, crown along ``up``."""
    section = [(-half, -.012), (-half * .48, .066), (half * .48, .066), (half, -.012)]
    prism(g, [a + across * u + up * v for u, v in section],
          [b + across * u * .9 + up * v * .82 for u, v in section], paint)


def slope_tiles(g, corner, along, rise, length, columns, rows, seed, paints=TILES, sag=None, reach=None):
    """Courses of tiles over one roof slope.

    corner: eave start; along: unit vector of the eave; rise: eave-to-ridge
    vector. ``reach(t)`` limits how far up the column at eave position t runs.
    """
    normal = along.cross(rise).normalized()
    if normal.y < 0:
        normal = -normal
    step = length / columns
    half = step * .46
    for k in range(columns):
        t = (k + .5) * step
        drop = Vector((0, sag(t / length) if sag else 0, 0))
        top = reach(t) if reach else 1.0
        count = max(1, round(rows * top)) if top > .04 else 0
        for row in range(count):
            f0 = row * top / count - (.02 if row == 0 else 0)
            f1 = min(top, (row + 1) * top / count + .3 / rows)
            base = corner + along * t + drop
            a = base + rise * f0 + normal * (.055 + .002 * (k % 2))
            b = base + rise * f1 + normal * (.018 + .002 * (k % 2))
            tile_piece(g, a, b, along, normal, half, pick(paints, seed + k, row))


def ridge_tiles(g, a, b, radius, seed, paints=TILES, sag=None, size=.42):
    """Overlapping round ridge tiles from a to b."""
    a, b = Vector(a), Vector(b)
    count = max(1, round((b - a).length / size))
    for i in range(count):
        t0, t1 = i / count, min(1.0, (i + 1) / count + .02)
        p, q = a.lerp(b, t0), a.lerp(b, t1)
        if sag:
            p.y += sag(t0)
            q.y += sag(t1)
        tube([p, q], [radius * 1.12, radius * .92], pick(paints, seed, i), sides=6).into(g)


def damp(paint, y):
    """Plaster that is darker up to y; the line also stops shading gradients at the plinth."""
    low = tone(paint, .8)
    return lambda u, v: paint if v > y else low


def slate_slope(g, corner, along, rise, length, rows, width, seed, paints, hip):
    """Staggered slate courses on one hipped roof slope.

    ``hip`` is how far along the eave each side line has moved in at the ridge.
    Every slate is cut at the hips; its butt edge stands proud of the course below.
    """
    normal = along.cross(rise).normalized()
    if normal.y < 0:
        normal = -normal
    columns = max(2, round(length / width))
    step = length / columns

    def cut(outline, inside):
        result = []
        for i, a in enumerate(outline):
            b = outline[i - 1]
            da, db = inside(*a), inside(*b)
            if (da >= 0) != (db >= 0):
                k = db / (db - da)
                result.append((b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k))
            if da >= 0:
                result.append(a)
        return result

    for row in range(rows):
        f0, f1 = row / rows, min(1.0, (row + 1) / rows + .12 / rows)
        for k in range(-1, columns + 1):
            t0 = (k + .5 * (row % 2)) * step
            t1 = t0 + step
            shape = [(max(0, t0), f0), (min(length, t1), f0), (min(length, t1), f1), (max(0, t0), f1)]
            if shape[1][0] - shape[0][0] < .02:
                continue
            shape = cut(cut(shape, lambda t, f: t - hip * f), lambda t, f: length - hip * f - t)
            shape = [p for i, p in enumerate(shape) if abs(p[0] - shape[i - 1][0]) + abs(p[1] - shape[i - 1][1]) * rise.length > .06]
            area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(shape, shape[1:] + shape[:1])) / 2 if shape else 0
            if area * rise.length < .03:
                continue
            lift = [.058 - .048 * (f - f0) / (f1 - f0) for _, f in shape]
            verts = [corner + along * t + rise * f + normal * h for (t, f), h in zip(shape, lift)]
            face = list(range(len(verts)))
            faces = [face]
            foot = [i for i in face if abs(shape[i][1] - f0) < 1e-6]
            if len(foot) == 2 and abs(shape[foot[0]][0] - shape[foot[1]][0]) > .05:
                a, b = foot if (foot[1] - foot[0]) == 1 else foot[::-1]
                verts += [verts[b] - normal * .07, verts[a] - normal * .07]
                faces.append([b, a, len(verts) - 1, len(verts) - 2])
            u, v = verts[1] - verts[0], verts[2] - verts[1]
            if u.cross(v).dot(normal) < 0:
                faces = [f[::-1] for f in faces]
            paint = pick(paints, seed + k, row)
            Solid(verts, faces, [paint, tone(paint, .72)][:len(faces)]).into(g)


def hip_cap(g, a, b, paint, half=.13, high=.075):
    """Folded lead strip over a hip or ridge from a to b."""
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    across = way.cross(Vector((0, 1, 0))).normalized()
    up = across.cross(way)
    ring = [across * -half - up * .05, up * high, across * half - up * .05]
    prism(g, [a + p for p in ring], [b + p for p in ring], paint)


def gable_roof(g, axis, centre, length, half, eave, ridge, seed, paints=TILES, sag_depth=0.0, col=.36,
               row=.55, deck=TIMBER_LIGHT, verge=TIMBER, rafters=True, shift=0.0):
    """Two tiled slopes. ``axis`` is the ridge direction, ``centre`` (x, z)."""
    cx, cz = centre

    def place(s, y, t):
        return Vector((cx + s, y, cz + t)) if axis == 'Z' else Vector((cx + t, y, cz + s))

    def sag(f):
        return -sag_depth * (1 - (2 * f - 1) ** 2)
    ring = [(-half, eave - .03), (0, ridge - .06), (half, eave - .03), (half, eave + .05), (0, ridge + .03),
            (-half, eave + .05)]
    stations = 7 if sag_depth else 2
    verts, faces = [], []
    for i in range(stations):
        f = i / (stations - 1)
        verts += [place(s, y + sag(f), -length / 2 + length * f) for s, y in ring]
    n = len(ring)
    faces.append(list(range(n))[::-1])
    faces.append([(stations - 1) * n + k for k in range(n)])
    for i in range(stations - 1):
        faces += [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for k in range(n)]
    from solids import Solid
    Solid(verts, faces, deck).recalc().into(g)
    slope = ((half ** 2 + (ridge - eave) ** 2) ** .5)
    for sign in (-1, 1):
        corner = place(sign * (half + .02), eave + .045, -length / 2)
        along = place(0, 0, 1) - place(0, 0, 0)
        rise = place(sign * .05, ridge + .02, 0) - place(sign * (half + .02), eave + .045, 0)
        slope_tiles(g, corner, along, rise, length, max(1, round(length / col)), max(2, round(slope / row)),
                    seed + (sign > 0) * 17, paints, sag if sag_depth else None)
    ridge_tiles(g, place(0, ridge + .08, -length / 2 - .03), place(0, ridge + .08, length / 2 + .03), .11,
                seed + 5, paints, sag if sag_depth else None)
    for t in (-length / 2, length / 2):
        out = -1 if t < 0 else 1
        drop = sag(0 if t < 0 else 1)
        for sign in (-1, 1):
            a = place(sign * (half + .03), eave + drop, t - out * .035)
            b = place(0, ridge - .02 + drop, t - out * .035)
            beam(g, a - place(0, 0, out * .002 * (sign > 0)) + place(0, 0, 0), b - place(0, 0, out * .002 * (sign > 0)) + place(0, 0, 0), .075 + .002 * (sign > 0), verge, .17)
    if rafters:
        count = max(2, round(length / .9))
        for i in range(count):
            t = -length / 2 + length * (i + .5) / count
            for sign in (-1, 1):
                beam(g, place(sign * (half + .055), eave - .06 + sag((i + .5) / count), t),
                     place(sign * (half - .35), eave + .02 + .35 * (ridge - eave) / half - .1 + sag((i + .5) / count), t),
                     .09, verge, .11)


def thatch_slope(g, corner, along, rise, length, rows, seed, teeth=.19, reach=None):
    """Shaggy overlapping courses of palm thatch with a ragged lower edge."""
    normal = along.cross(rise).normalized()
    if normal.y < 0:
        normal = -normal
    for row in range(rows):
        f0, f1 = row / rows, min(1.0, (row + 1.45) / rows)
        count = max(3, round(length / teeth))
        inset = .007 * row
        edge = []
        for i in range(count + 1):
            t = inset + (length - 2 * inset) * i / count
            dip = -.16 / rows * 3 * rnd(seed + row, i) if i % 2 else .045 * rnd(seed + row + 3, i)
            edge.append((t, f0 + dip))
        outline = edge + [(length - inset, f1), (inset, f1)]

        def point(t, f, n):
            lift = .13 * (f1 - f) / (f1 - f0)
            return corner + along * t + rise * f + normal * (lift + n)
        prism(g, [point(t, f, -.015) for t, f in outline], [point(t, f, .06) for t, f in outline],
              THATCH[(row * 2 + seed) % len(THATCH)])


# -- goods --------------------------------------------------------------------

def cask_lying(g, x, y, z, r=.3, length=.8, axis='X', paint=TIMBER_LIGHT):
    profile = [(0, -length / 2 - .008), (r * .82, -length / 2), (r, -length * .3), (r * 1.04, -length * .24),
               (r * 1.08, 0), (r * 1.04, length * .24), (r, length * .3), (r * .82, length / 2),
               (0, length / 2 + .008)]
    spin(g, profile, 9, [tone(paint, 1.2), paint, IRON, paint, paint, IRON, paint, tone(paint, 1.2)], (x, y, z), axis)


def sack(g, x, z, y=0.0, size=.28, seed=0):
    paint = pick(('#b9a172', '#a89064', '#c4ad7e'), seed)
    spin(g, [(0, y), (size * .9, y + .01), (size * 1.08, y + size * .5), (size * .86, y + size * 1.25),
             (size * .25, y + size * 1.7), (size * .36, y + size * 2.0), (0, y + size * 1.9)], 6, paint, (x, 0, z))
    spin(g, [(size * .3, y + size * 1.66), (size * .34, y + size * 1.74), (size * .28, y + size * 1.8)], 6,
         ROPE_SHADE, (x, 0, z))


def coil(g, x, z, y=0.0, r=.28):
    for i in range(2):
        radius = r - i * .035
        cord(g, [(x + radius * cos(tau * k / 10), y + .03 + i * .045, z + radius * sin(tau * k / 10))
                 for k in range(8)], .034, ROPE if i % 2 else ROPE_SHADE, 4, closed=True)


def net(g, side, u0, u1, y0, y1, seed, n=T + .05):
    """Fishing net slung on two pegs, with cork floats on the lower hem."""
    cols, rows = 5, 3

    def at(i, j):
        fu, fy = i / cols, j / rows
        sag = .2 * sin(pi * fu) * (1 - fy * .75)
        squeeze = .12 * sin(pi * fy)
        u = u0 + (u1 - u0) * (fu * (1 - squeeze) + squeeze / 2)
        return side.p(u, y0 + (y1 - y0) * fy - sag, n + .02 * sin(fu * 9 + fy * 5 + seed))
    for j in range(rows + 1):
        cord(g, [at(i, j) for i in range(cols + 1)], .016 if j in (0, rows) else .01,
             ROPE_SHADE if j in (0, rows) else '#8d8a68', 3)
    for i in range(cols + 1):
        cord(g, [at(i, j) for j in range(rows + 1)], .0085, '#8d8a68', 3)
    for i in range(1, cols, 2):
        p = at(i, 0)
        spin(g, [(0, -.06), (.06, -.02), (.06, .02), (0, .06)], 6, pick(('#c2523c', CREAM), i), tuple(p))
    for u in (u0, u1):
        side.box(u - .03, u + .03, y1 - .03, y1 + .03, T - .03, n + .04, TIMBER)


def table(g, x, z, y, w=1.1, d=.7, h=.72):
    cube(g, x - w / 2, x + w / 2, y + h - .07, y + h, z - d / 2, z + d / 2, TIMBER_LIGHT, bevel=.015)
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(g, (x + sx * (w / 2 - .08), y - .006, z + sz * (d / 2 - .08)),
                 (x + sx * (w / 2 - .1), y + h - .05, z + sz * (d / 2 - .1)), .08)


def stool(g, x, z, y, h=.45):
    spin(g, [(.17, y + h - .06), (.19, y + h - .02), (.17, y + h), (0, y + h)], 8, TIMBER_LIGHT, (x, 0, z))
    for k in range(3):
        a = tau * k / 3
        beam(g, (x + cos(a) * .15, y + .012, z + sin(a) * .15), (x + cos(a) * .08, y + h - .04, z + sin(a) * .08), .05)


def mug(g, x, y, z):
    spin(g, [(.04, y - .004), (.048, y + .11), (.036, y + .112), (0, y + .09)], 7, BRASS, (x, 0, z), material=1)


def bunk(g, x, z, y, blanket, length=1.9, width=.85):
    for sz in (-1, 1):
        for sx in (-1, 1):
            beam(g, (x + sx * width / 2, y - .006, z + sz * length / 2),
                 (x + sx * width / 2, y + (.7 if sz < 0 else .55), z + sz * length / 2), .09)
    cube(g, x - width / 2 - .01, x + width / 2 + .01, y + .24, y + .36, z - length / 2, z + length / 2, TIMBER)
    cube(g, x - width / 2 + .04, x + width / 2 - .04, y + .34, y + .46, z - length / 2 + .05,
         z + length / 2 - .05, CREAM, bevel=.035)
    cube(g, x - width / 2 + .025, x + width / 2 - .025, y + .36, y + .485, z - length * .12,
         z + length / 2 - .07, blanket, bevel=.035)
    cube(g, x - width * .3, x + width * .3, y + .44, y + .55, z - length / 2 + .12, z - length / 2 + .42,
         '#dcd3bc', bevel=.04)


def plank_floor(g, x0, x1, z0, z1, top, thick, seed, width=.34):
    """Boards running along Z, each one solid."""
    count = max(1, round((x1 - x0) / width))
    step = (x1 - x0) / count
    for k in range(count):
        a, b = x0 + step * k + .005, x0 + step * (k + 1) - .005
        cube(g, a, b, top - thick, top - .008 * rnd(seed, k), z0 + .02 * rnd(seed + 1, k),
             z1 - .02 * rnd(seed + 2, k), pick(PLANKS, seed + 3, k))
    cube(g, x0 + .02, x1 - .02, top - thick - .03, top - thick + .012, z0 + .03, z1 - .03, TIMBER)


def flag(g, x, y, z, length, height, paint, stripe=CREAM, direction=(0, 0, -1)):
    """Waving cloth flag hanging from a staff at (x, y top, z)."""
    d = Vector(direction).normalized()
    side = d.cross(Vector((0, 1, 0))).normalized()
    steps = 6
    bands = ((0, .37, paint, .012), (.355, .645, stripe, .0085), (.63, 1, paint, .012))
    from solids import Solid
    for k, (lo, hi, colour, half) in enumerate(bands):
        verts, faces = [], []
        for i in range(steps + 1):
            f = i / steps
            centre = Vector((x, y - .12 * f, z)) + d * (length * f) + side * (.11 * sin(f * 5.2) * f) + d * (.012 - half)
            h = height * (1 - .22 * f)
            for off in (-half, half):
                verts += [centre + side * off - Vector((0, h * lo, 0)), centre + side * off - Vector((0, h * hi, 0))]
        for i in range(steps):
            a, b = i * 4, (i + 1) * 4
            faces += [[a, a + 1, b + 1, b], [a + 2, b + 2, b + 3, a + 3], [a, b, b + 2, a + 2],
                      [a + 1, a + 3, b + 3, b + 1]]
        faces += [[0, 2, 3, 1], [steps * 4, steps * 4 + 1, steps * 4 + 3, steps * 4 + 2]]
        Solid(verts, faces, colour).recalc().into(g)


def crate(g, x, y, z, size, paint=TIMBER_LIGHT, turn=0.0):
    """Plank crate with two dark bands (lighter than the architecture one)."""
    for share, h0, h1, shade in ((1.0, 0, 1, 1.0), (1.045, .1, .23, .72), (1.05, .77, .9, .72)):
        part = box((0, 0, 0), (size * share, size * (h1 - h0), size * share), tone(paint, shade))
        part.rotate(turn).move((x, y + size * (h0 + h1) / 2, z)).into(g)


def cask(g, x, z, y=0.0, r=.3, h=.74, paint=TIMBER_LIGHT):
    spin(g, [(r * .82, y), (r, y + h * .2), (r * 1.05, y + h * .26), (r * 1.08, y + h * .5),
             (r * 1.05, y + h * .74), (r, y + h * .8), (r * .82, y + h)], 7,
         [paint, IRON, paint, paint, IRON, paint], (x, 0, z))
    spin(g, [(r * .7, y + h - .004), (0, y + h + .012)], 7, tone(paint, 1.2), (x, 0, z))
