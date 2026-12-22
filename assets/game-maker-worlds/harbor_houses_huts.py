"""Beach hut and stilt house (MIT)."""
from mathutils import Vector
from buildkit import prism, Side, wall, T
from solids import box, tone, Solid
from harbor_kit import pile, IRON, PLANKS, ROPE, ROPE_SHADE, TEAL, TEAL_DARK, TIMBER, TIMBER_LIGHT, cube, pick, rnd
from harbor_houses_kit import (BAMBOO, BRASS, CREAM, THATCH, beam, bunk, casement, cask, coil, cord, crate, lantern,
    mug, net, plank_floor, portal, ridge_tiles, sack, slope_tiles, spin, stool, table, thatch_slope, wall_lantern)


# -- beach hut ----------------------------------------------------------------

def bamboo_wall(g, a, b, y0, y1, seed, openings=()):
    """Upright poles from a to b (x, z); ``openings`` are (f0, f1, low, high)."""
    a, b = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1]))
    length = (b - a).length
    count = int(length / .158)
    along = (b - a).normalized()
    inward = Vector((-along.z, 0, along.x))
    if inward.dot(-(a + b) / 2) < 0:
        inward = -inward

    def mat(f0, f1, low, high, deeper=0.0):
        # Woven mat behind the poles closes the joints.
        p, q = a.lerp(b, f0) + inward * (.041 + deeper), a.lerp(b, f1) + inward * (.041 + deeper)
        lo, hi = Vector((0, low, 0)), Vector((0, high, 0))
        prism(g, [p + lo, q + lo, q + hi, p + hi],
              [v + inward * .03 for v in (p + lo, q + lo, q + hi, p + hi)], '#8a7038')
    at = 0.0
    for f0, f1, low, high in openings:
        mat(at, f0, y0 + .02, y1 - .03)
        mat(f0 - .004, f1 + .004, y0 + .025, low + .007, .005)
        mat(f0 - .004, f1 + .004, high - .007, y1 - .035, .005)
        at = f1
    mat(at, 1.0, y0 + .02, y1 - .03)
    for i in range(count + 1):
        f = i / count
        p = a.lerp(b, f)
        r = .073 + .009 * rnd(seed, i)
        paint = pick(BAMBOO, seed + 1, i)
        spans = [(y0, y1 + .05 * rnd(seed + 2, i))]
        for f0, f1, low, high in openings:
            if f0 < f < f1:
                spans = [(y0, low)] + [(high, spans[0][1])]
        for low, high in spans:
            if high - low < .08:
                continue
            mid = low + (high - low) * (.35 + .3 * rnd(seed + 3, i))
            spin(g, [(r * .9, low), (r * 1.13, mid), (r * .92, high), (0, high + .004)],
                 6, [tone(paint, .94), paint, tone(paint, 1.2)], (p.x, 0, p.z))


def beach_hut(g):
    x0, x1, zb, zf = -1.85, 1.85, -2.25, 1.55
    g.part = 'body'
    # Raised plank floor on driftwood sills with a porch to the front.
    plank_floor(g, -2.05, 2.05, -2.4, 2.45, .2, .08, 4)
    for x in (-1.8, 0, 1.8):
        for z in (-2.15, -.1, 2.2):
            spin(g, [(.17, 0), (.19, .05), (.16, .14)], 7, TIMBER, (x, 0, z))
    cube(g, -2.08, -1.9, .06, .17, -2.42, 2.47, TIMBER_LIGHT)
    cube(g, 1.9, 2.08, .06, .17, -2.42, 2.47, TIMBER_LIGHT)
    # Walls.
    bamboo_wall(g, (x0, zb), (x1, zb), .18, 2.38, 11, [(.34, .66, 1.05, 1.95)])
    bamboo_wall(g, (x0, zb + .14), (x0, zf - .14), .18, 2.38, 23, [(.33, .68, 1.05, 1.95)])
    bamboo_wall(g, (x1, zb + .14), (x1, zf - .14), .18, 2.38, 37)
    g.part = 'front-wall'
    bamboo_wall(g, (x0 + .14, zf), (-.66, zf), .18, 2.38, 51, [(.1, .9, 1.05, 1.95)])
    bamboo_wall(g, (.66, zf), (x1 - .14, zf), .18, 2.38, 67)
    for x in (-.6, .6):
        spin(g, [(.1, .17), (.085, 2.42), (0, 2.42)], 7, TIMBER, (x, 0, zf))
    beam(g, (-.72, 2.16, zf), (.72, 2.16, zf), .13, TIMBER)
    # A woven mat rolled above the door.
    spin(g, [(0, -.56), (.09, -.55), (.09, .55), (0, .56)], 8, '#a98646', (0, 2.02, zf + .1), 'X')
    for x in (-.35, .35):
        spin(g, [(.102, x - .03), (.102, x + .03)], 8, ROPE_SHADE, (0, 2.02, zf + .1), 'X')
    g.part = 'body'
    # Corner posts, lashings and plates.
    for x in (x0, x1):
        for z, part in ((zb, 'body'), (zf, 'front-wall')):
            g.part = part
            spin(g, [(.12, .16), (.1, 2.45), (0, 2.45)], 8, TIMBER, (x, 0, z))
            for y in (.36, 2.2):
                spin(g, [(.104, y), (.142, y + .02), (.118, y + .05), (.14, y + .08), (.103, y + .11)], 8, ROPE, (x, 0, z))
    g.part = 'body'
    for y in (.82, 2.3):
        beam(g, (x1 + .065, y, zb + .1), (x1 + .065, y, zf - .1), .07, TIMBER_LIGHT)
    beam(g, (x1, 2.42, zb - .05), (x1, 2.42, zf + .05), .12, TIMBER)
    beam(g, (x0, 2.42, zb - .05), (x0, 2.42, zf + .05), .12, TIMBER)
    beam(g, (x0, 2.415, zb), (x1, 2.415, zb), .11, TIMBER)
    g.part = 'front-wall'
    beam(g, (x0, 2.429, zf), (x1, 2.429, zf), .11, TIMBER)
    # Window frames of lashed poles and propped flaps of palm mat.
    openings = [('front-wall', (x0 + .14, zf), (-.66, zf), Vector((0, 0, 1))),
                ('body', (x0, zb + .14), (x0, zf - .14), Vector((-1, 0, 0))),
                ('body', (x0, zb), (x1, zb), Vector((0, 0, -1)))]
    for (part, a, b, out), (f0, f1) in zip(openings, ((.1, .9), (.33, .68), (.34, .66))):
        g.part = part
        a, b = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1]))
        p, q = a.lerp(b, f0), a.lerp(b, f1)
        along = (q - p).normalized()
        for y in (1.02, 1.98):
            beam(g, p - along * .1 + Vector((0, y, 0)) + out * .07, q + along * .1 + Vector((0, y, 0)) + out * .07, .1, TIMBER)
        for e in (p - along * .03, q + along * .03):
            beam(g, e + Vector((0, .98, 0)) + out * .05, e + Vector((0, 2.02, 0)) + out * .05, .09, TIMBER_LIGHT)
        # Flap of woven mat, hinged at the top and propped open.
        top = [p + Vector((0, 1.99, 0)) + out * .09, q + Vector((0, 1.99, 0)) + out * .09]
        low = [t + out * .55 + Vector((0, -.34, 0)) for t in top]
        lift = out * .02 + Vector((0, .045, 0))
        prism(g, [top[0], top[1], low[1], low[0]], [v + lift for v in (top[0], top[1], low[1], low[0])], '#b08d44')
        for k in (.18, .5, .82):
            u, v = top[0].lerp(top[1], k), low[0].lerp(low[1], k)
            beam(g, u + lift * 1.1, v + lift * 1.1, .045, TIMBER_LIGHT)
        for k in (.04, .96):
            beam(g, low[0].lerp(low[1], k), p.lerp(q, k) + Vector((0, 1.04, 0)) + out * .08, .035, TIMBER)
    # Gables of split bamboo.
    g.part = 'roof'
    for z, seed in ((zb, 5), (zf, 9)):
        for i in range(-12, 13):
            x = i * .15
            top = 4.3 - abs(x) * (4.3 - 2.42) / 2.3 - .06
            if top > 2.55:
                spin(g, [(.062, 2.4), (.062, top), (0, top + .03)], 6, pick(BAMBOO, seed, i), (x, 0, z))
        inner = z + (-.045 if z > 0 else .045)
        prism(g, [Vector((x, y, inner)) for x, y in ((-1.72, 2.43), (1.72, 2.43), (0, 4.16))],
              [Vector((x, y, inner + (-.03 if z > 0 else .03))) for x, y in ((-1.72, 2.43), (1.72, 2.43), (0, 4.16))],
              '#8a7038')
        beam(g, (-1.0, 3.05, z + (.075 if z > 0 else -.075)), (1.0, 3.05, z + (.075 if z > 0 else -.075)), .08, TIMBER)
    # Palm thatch.
    eave, ridge, half, z0, length = 2.3, 4.34, 2.4, -2.72, 4.95
    for sign in (-1, 1):
        corner = Vector((sign * half, eave, z0 if sign > 0 else z0 + length))
        along = Vector((0, 0, 1 if sign > 0 else -1))
        rise = Vector((-sign * half, ridge - eave, 0))
        thatch_slope(g, corner, along, rise, length, 5, 3 + (sign > 0) * 4)
    spin(g, [(0, -length / 2 - .06), (.14, -length / 2), (.16, 0), (.14, length / 2), (0, length / 2 + .06)],
         8, THATCH[3], (0, ridge + .1, z0 + length / 2), 'Z')
    for k in range(5):
        z = z0 + .35 + k * (length - .7) / 4
        spin(g, [(.17, -.05), (.185, 0), (.17, .05)], 8, ROPE_SHADE, (0, ridge + .1, z), 'Z')
        for sign in (-1, 1):
            beam(g, (0, ridge + .3, z), (sign * .62, ridge - .3, z), .055 + .003 * (sign > 0), TIMBER)
    for z in (z0 + .1, z0 + length - .1):
        for sign in (-1, 1):
            beam(g, (sign * (half - .05), eave + .02, z), (0, ridge - .02, z), .09 + .004 * (sign > 0), TIMBER)
    # Life of a fisher: net, casks, coconuts, a paddle and a lantern.
    g.part = 'body'
    right = Side(g, 'X', x1, 1)
    net(g, right, -1.75, .35, 1.05, 2.05, 3, .14)
    cask(g, 2.14, 1.0, 0, .25, .66)
    crate(g, 2.16, 0, -1.75, .5, TIMBER_LIGHT, .25)
    g.part = 'front-wall'
    lantern(g, (.92, 1.9, 1.78), 0)
    beam(g, (.92, 2.08, 1.55), (.92, 2.08, 1.82), .045, IRON, material=1)
    g.part = 'body'
    coil(g, 1.45, 2.05, .2, .26)
    for i, (x, z) in enumerate(((-1.6, 2.05), (-1.36, 2.2), (-1.5, 2.28), (-1.5, 2.14))):
        y = .31 + (.17 if i == 3 else 0)
        spin(g, [(0, -.12), (.09, -.09), (.125, 0), (.09, .09), (0, .12)], 8, pick(('#6d4c32', '#7d5a39'), i), (x, y, z))
    # Paddle leaning on the front.
    beam(g, (1.62, .18, 1.86), (1.38, 2.05, 1.64), .05, TIMBER_LIGHT)
    prism(g, [Vector(p) for p in ((1.53, .18, 1.87), (1.72, .2, 1.87), (1.69, .72, 1.81), (1.55, .72, 1.81))],
          [Vector(p) for p in ((1.53, .18, 1.905), (1.72, .2, 1.905), (1.69, .72, 1.845), (1.55, .72, 1.845))], TEAL)
    # Inside: hammock, table and stool.
    hang = [(-1.8, 1.55, -1.9), (-1.3, .95, -1.0), (-1.25, .9, -.4), (-1.3, .95, .2), (-1.8, 1.55, 1.15)]
    for dx in (-.24, .24):
        cord(g, [(x + (dx if 0 < i < 4 else 0), y, z) for i, (x, y, z) in enumerate(hang)], .022, ROPE, 4, 3)
    for k in range(9):
        z = -1.15 + k * .18
        beam(g, (-1.54, .935, z), (-1.02, .935, z), .12, '#b7563f' if k % 2 else CREAM, .03)
    table(g, .9, -1.3, .19, .9, .65)
    mug(g, .75, .91, -1.3)
    stool(g, 1.0, -.55, .19)
    sack(g, 1.45, .5, .19, .22, 2)
    g.socket('entrance', (0, 0, 2.75))
    g.socket('interior', (0, .2, 0))


# -- stilt house --------------------------------------------------------------

BOARD = ('#e9ddbd', '#ded0ad', '#f0e6ca', '#d6c6a2')


def stilt_house(g):
    g.part = 'body'
    deck = 2.0
    for x in (-2.18, 0, 2.18):
        for z in (-2.45, -.35, 1.7, 2.5):
            if x == 0 and z > 2:
                continue
            pile(g, x, z, .15, 0, 1.82, int(x * 3 + z * 7) % 11, coils=False, sides=7)
            spin(g, [(.16, 1.48), (.19, 1.52), (.17, 1.58), (.19, 1.64), (.155, 1.68)], 8, ROPE_SHADE, (x, 0, z))
    for x in (-2.18, 2.18):
        for z0, z1 in ((-2.45, -.35), (-.35, 1.7)):
            beam(g, (x, .3, z0), (x, 1.55, z1), .09, TIMBER, .07)
            beam(g, (x + .05, 1.55, z0), (x + .05, .3, z1), .09, TIMBER, .07)
    for z in (-2.45, -.35, 1.7, 2.5):
        beam(g, (-2.4, 1.72, z), (2.4, 1.72, z), .16, TIMBER, .18)
    plank_floor(g, -2.45, 2.45, -2.74, 2.73, deck, .11, 9)
    # House shell: whitewashed lapped boards.
    w, z0, z1, eave = 3.9, -2.45, 1.55, 4.55
    sides = dict(back=Side(g, 'Z', z0, -1), front=Side(g, 'Z', z1, 1), right=Side(g, 'X', w / 2, 1),
                 left=Side(g, 'X', -w / 2, -1))

    def paint(u, y):
        return BOARD[int(y * 4.3 + .5 * int(u * .9 + 7)) % 4]
    win = dict(back=[(-.45, .45, 2.95, 3.95)], right=[(-1.65, -.85, 2.95, 3.95), (.05, .85, 2.95, 3.95)],
               left=[(-1.65, -.85, 2.95, 3.95), (.05, .85, 2.95, 3.95)],
               front=[(-1.55, -.9, 2.95, 3.95), (.9, 1.55, 2.95, 3.95)])
    door = (-.6, .6, 1.9, 4.2)
    for name, side in sides.items():
        g.part = 'front-wall' if name == 'front' else 'body'
        u0, u1 = (-w / 2 - T, w / 2 + T) if name in ('back', 'front') else (z0 + T - .004, z1 - T + .006)
        holes = win[name] + ([door] if name == 'front' else [])
        wall(side, u0, u1, deck - .02, eave, holes, out=paint, inner='#b99a74', reveal=CREAM, lap=.022, board=.24)
        for hole in win[name]:
            casement(g, side, hole, TEAL, CREAM, TIMBER_LIGHT, TEAL_DARK, width=.36 if name == 'front' else .4,
                     face=T + .026)
    for x in (-w / 2, w / 2):
        for z, out, part in ((z0, -1, 'body'), (z1, 1, 'front-wall')):
            g.part = part
            box((x + (.04 if x > 0 else -.04), (deck + eave) / 2, z + .04 * out), (.2, eave - deck + .02, .2),
                TEAL_DARK, bevel=.02).into(g)
    g.part = 'front-wall'
    front = sides['front']
    portal(g, front, 0, deck, 1.2, 2.2, TEAL, TEAL_DARK, double=True, angle=62, step=False)
    wall_lantern(g, front, .78, 3.55, T + .026)
    # Veranda posts and rail.
    g.part = 'body'
    for x in (-2.3, -.78, .78, 2.3):
        box((x, deck + .48, 2.58), (.13, 1.0, .13), TIMBER_LIGHT, bevel=.02).into(g)
    for x in (-2.3, 2.3):
        g.part = 'body'
        for z in (.6, -.7, -2.6):
            box((x, deck + .48, z), (.13, 1.0, .13), TIMBER_LIGHT, bevel=.02).into(g)
        box((x, deck + .95, -.02), (.11, .09, 5.3), TIMBER).into(g)
        for i in range(14):
            z = -2.45 + i * .378
            box((x, deck + .47, z), (.05, .9, .05), CREAM).into(g)
    for x0, x1 in ((-2.3, -.78), (.78, 2.3)):
        box(((x0 + x1) / 2, deck + .96, 2.58), (x1 - x0 + .19, .095, .112), TIMBER).into(g)
        for i in range(1, 5):
            box((x0 + (x1 - x0) * i / 5, deck + .47, 2.58), (.05, .9, .05), CREAM).into(g)
    box((0, deck + .955, -2.6), (4.62, .085, .09), TIMBER).into(g)
    for i in range(1, 12):
        box((-2.3 + i * 4.6 / 12, deck + .47, -2.6), (.05, .9, .05), CREAM).into(g)
    # Stairs down to the beach.
    for i in range(9):
        y = deck - (i + 1) * .2
        z = 2.73 + i * .2
        box((0, y + .14, z + .12), (1.36 - .004 * i, .09, .27), pick(PLANKS, 3, i)).into(g)
    for x in (-.72, .72):
        beam(g, (x, deck - .1, 2.6), (x, .02 + .09, 4.55), .08, TIMBER, .24)
        for z, y in ((2.72, deck), (4.36, .32)):
            box((x, y + .4, z), (.11, .95 if y > 1 else .9, .11), TIMBER_LIGHT, bevel=.02).into(g)
        beam(g, (x, deck + .86, 2.72), (x, 1.11, 4.36), .08, TIMBER, .09)
    # Hipped tile roof with a long ridge.
    g.part = 'roof'
    ex, ez0, ez1, base, top = 2.42, -2.74, 1.95, 4.5, 6.2
    cz = (ez0 + ez1) / 2
    r = .75
    verts = [(-ex, base, ez0), (ex, base, ez0), (ex, base, ez1), (-ex, base, ez1), (0, top - .06, cz - r),
             (0, top - .06, cz + r), (-ex, base + .08, ez0), (ex, base + .08, ez0), (ex, base + .08, ez1),
             (-ex, base + .08, ez1)]
    faces = [(3, 2, 1, 0), (0, 1, 7, 6), (1, 2, 8, 7), (2, 3, 9, 8), (3, 0, 6, 9), (6, 7, 4), (7, 8, 5, 4),
             (8, 9, 5), (9, 6, 4, 5)]
    Solid(verts, faces, TIMBER_LIGHT).recalc().into(g)
    long, short = ez1 - ez0, 2 * ex
    for sign in (-1, 1):
        corner = Vector((sign * ex, base + .085, ez0 if sign > 0 else ez1))
        along = Vector((0, 0, 1 if sign > 0 else -1))
        rise = Vector((-sign * ex, top - base - .085, 0))
        end_in = (long / 2 - r)
        slope_tiles(g, corner, along, rise, long, 12, 4, 30 + sign,
                    reach=lambda t, L=long, e=end_in: min(1.0, min(t, L - t) / e))
        z_eave = ez0 if sign < 0 else ez1
        corner = Vector((ex if sign < 0 else -ex, base + .085, z_eave))
        along = Vector((-1 if sign < 0 else 1, 0, 0))
        rise = Vector((0, top - base - .085, (cz - r if sign < 0 else cz + r) - z_eave))
        slope_tiles(g, corner, along, rise, short, 12, 4, 40 + sign,
                    reach=lambda t, L=short: min(1.0, min(t, L - t) / (L / 2)))
    ridge_tiles(g, (0, top + .03, cz - r - .08), (0, top + .03, cz + r + .08), .12, 3)
    for x, z, end in ((-ex, ez0, cz - r), (ex, ez0, cz - r), (-ex, ez1, cz + r), (ex, ez1, cz + r)):
        ridge_tiles(g, (x, base + .17, z), (0, top + .03, end), .095, 8 + int(x + z), size=.5)
    spin(g, [(.09, top + .1), (.05, top + .2), (.09, top + .26), (0, top + .34)], 7, BRASS, (0, 0, cz - r), material=1)
    box((0, base - .03, ez0 + .04), (short - .1, .1, .06), TIMBER).into(g)
    box((0, base - .03, ez1 - .04), (short - .1, .1, .06), TIMBER).into(g)
    # Inside and on the veranda.
    g.part = 'body'
    bunk(g, -1.3, -1.35, deck - .008, '#4e7f8c', 1.85, .85)
    table(g, 1.15, -1.5, deck - .008, .9, .65)
    stool(g, .55, -1.3, deck - .008)
    mug(g, 1.3, deck + .71, -1.45)
    crate(g, 1.45, deck - .01, .7, .55, TIMBER_LIGHT, .1)
    cask(g, -1.45, .9, deck - .01, .28, .7)
    cask(g, 1.95, 2.05, deck - .012, .24, .6)
    coil(g, -1.9, 2.15, deck - .01, .22)
    # A net drying on the side rail and a little jar by the door.
    net(g, Side(g, 'X', 2.3, 1), -2.2, -.9, 2.3, 2.93, 4, .115)
    spin(g, [(.08, deck - .01), (.17, deck + .2), (.09, deck + .42), (.11, deck + .47), (0, deck + .44)], 8,
         '#a9533a', (-1.95, 0, 1.9))
    g.socket('entrance', (0, 1.8, 2.75))
    g.socket('interior', (0, 2.0, 0))
