"""The cave: a group of hewn rock masses around a real, dark passage (MIT).

``hewn`` chips a block with planes, the way broken rock really looks: a few
large clean faces instead of rings. The masses are united into one closed rock,
the passage is cut out of it, and every flat top carries its own turf.
"""
from math import cos, sin, tau
from random import Random
import bmesh
from mathutils import Vector
import land_kit as K
from land_rocks import seated
from solids import Solid, box, loft, tone

LAYERS = (.7, 1.65, 2.1, 3.15, 3.6)
TONES = (K.STRATA[0], K.STRATA[1], K.STRATA[2], K.STRATA[3], K.STRATA[4], K.STRATA[1])
DARK = ('#14151b', '#1d1c23', '#2c272b', '#40373a', '#5a4d49', '#6d5e55')
TURF = ('#5d7a38', '#74a04b', '#83ab52')


def hewn(at, half, seed, yaw=0.0, lean=(0, 0), chips=9, small=5, depth=(.74, .92), taper=.16):
    """A rock mass standing at ``at`` (x, bottom, z): a block chipped by planes."""
    rng = Random(seed)
    block = box((0, 0, 0), (2, 2, 2), 'ivory')
    bm, palette = block.to_bm()
    for v in bm.verts:                                      # narrower towards the top
        k = 1 - taper * (v.co.y + 1) / 2
        v.co.x *= k * rng.uniform(.92, 1.04)
        v.co.z *= k * rng.uniform(.92, 1.04)
        v.co.y += rng.uniform(-.09, .06) if v.co.y > 0 else 0
    cuts = []
    for i in range(chips):
        a = tau * (i + rng.uniform(-.3, .3)) / chips
        # Alternate steep side chips with flatter shoulder chips.
        rise = rng.uniform(-.12, .28) if i % 3 else rng.uniform(.75, 1.25)
        cuts.append((a, rise, rng.uniform(*depth)))
    for i in range(small):                                  # small spalls break the long edges
        cuts.append((tau * (i * .618 + rng.uniform(-.05, .05)), rng.uniform(-.35, .9), rng.uniform(.9, .965)))
    for a, rise, keep in cuts:
        n = Vector((cos(a), rise, sin(a))).normalized()
        reach = max(v.co.dot(n) for v in bm.verts)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        cut = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=n * reach * keep, plane_no=n,
                                     clear_outer=True)
        edges = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        bmesh.ops.contextual_create(bm, geom=edges)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.05)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    block.from_bm(bm, palette)
    block.scale(half)
    block.verts = [Vector((v.x + lean[0] * (v.y / half[1] + 1) / 2, v.y, v.z + lean[1] * (v.y / half[1] + 1) / 2))
                   for v in block.verts]
    return block.rotate(yaw).move((at[0], at[1] + half[1], at[2]))


def bedded(rock, seed):
    """Cut the bedding through one mass; broken blocks never line up exactly."""
    rng = Random(seed)
    dip = Vector((.15 + rng.uniform(-.07, .07), 1, .06 + rng.uniform(-.07, .07)))
    slip = rng.uniform(-.16, .16)
    levels = [level + slip for level in LAYERS]
    bm, palette = rock.to_bm()
    for level in levels:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), dist=.02,
                               plane_co=dip * (level / dip.length_squared), plane_no=dip)
    rock = Solid().from_bm(bm, palette)

    def paint(c, n):
        if n.y > .8:
            return K.ROCK[3]
        if n.y < -.4:
            return K.ROCK[0]
        base = TONES[sum(c.dot(dip) > level for level in levels)]
        return tone(base, 1.07) if n.y > .3 else tone(base, .95) if n.y < -.05 else base
    return rock.paint(paint)


def turf(g, rock, seed, least=.35, steep=.8, thick=.1):
    """Grass sods on the upward faces: thicker than paint, with a ragged rim."""
    rng = Random(seed)
    for i, face in enumerate(rock.faces):
        n = rock.normal(i)
        if n.y < steep:
            continue
        ring = [rock.verts[k] for k in face]
        centre = sum(ring, Vector()) / len(ring)
        area = sum(((ring[k] - centre).cross(ring[(k + 1) % len(ring)] - centre)).length
                   for k in range(len(ring))) / 2
        if area < least:
            continue
        rim = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            parts = max(1, round((b - a).length / .85))
            rim += [a.lerp(b, k / parts) for k in range(parts)]
        s = K.Surf()
        low, edge, top = [], [], []
        for p in rim:
            away = (p - centre).normalized()
            grow = rng.uniform(.0, .1)
            low.append(p + away * (grow - .03) - n * rng.uniform(.1, .24))
            edge.append(p + away * (grow + .035) + n * thick * .45)
            top.append(p + away * (grow - .1) + n * thick)
        m = len(rim)
        hub = centre + n * (thick + .05)
        for k in range(m):
            j = (k + 1) % m
            out = (rim[k] + rim[j]) / 2 - centre
            s.quad(low[k], low[j], edge[j], edge[k], out)
            s.quad(edge[k], edge[j], top[j], top[k], out + n * out.length)
            s.tri(top[k], top[j], hub, n)
        s.write(g, lambda c, m_, n=n: TURF[0] if m_.dot(n) < .45 else TURF[2]
                if K.fbm(c.x * .9 + seed, c.z * .9, 141) > .56 else TURF[1])


def passage():
    """The cutter: a broken, slightly leaning arch that narrows and bends inwards."""
    arch = ((-1.0, -.3), (1.0, -.3), (1.06, .3), (.98, .62), (.72, .86), (.3, 1.0), (-.22, .96), (-.7, .8),
            (-1.02, .52), (-1.05, .22))
    stations = ((-3.0, .5, 1.3, -.75), (-2.1, .95, 1.85, -.5), (-1.1, 1.22, 2.3, -.2), (-.2, 1.36, 2.55, 0),
                (.7, 1.45, 2.72, .06), (1.5, 1.6, 2.85, .1), (3.2, 2.1, 3.0, .1))
    rng = Random('cave-passage')
    rings = []
    for _, w, h, shift in stations:
        rings.append([(shift + x * w * rng.uniform(.95, 1.05), y * h * rng.uniform(.96, 1.04)) for x, y in arch])
    return loft([s[0] for s in stations], rings, list(DARK), axis='Z')


def creeper(g, rng, x, y, z, length):
    """A strand of leaves that hangs over the brow of the mouth."""
    sway = rng.uniform(-.05, .05)
    ring = [(x + dx, y + .1, z + dz) for dx, dz in ((-.022, 0), (.022, 0), (0, .03))]
    end = (x + sway, y - length, z + .015)
    g.add(ring + [end], [(0, 1, 3), (1, 2, 3), (2, 0, 3), (1, 0, 2)], K.BLADE[0])
    count = max(3, round(length / .125))
    for i in range(count):
        t = (i + .5) / count
        r = .18 * (1 - .4 * t)
        side = 1 if i % 2 else -1
        root = Vector((x + sway * t, y - length * t, z + .012))
        tip = root + Vector((side * r * 1.05, -r * .55, .05))
        g.add([tuple(v) for v in (root + Vector((-side * .012, r * .3, 0)), root + Vector((side * r * .35, -r * .7, 0)),
                                  tip, root + Vector((side * r * .4, 0, .075)))],
              [(0, 1, 3), (1, 2, 3), (2, 0, 3), (1, 0, 2)], K.BLADE[(i + rng.randrange(2)) % 3])


def cave(g, rng):
    # (at, half size, seed, yaw, lean, chips): from the big back mass to the feet at the front.
    plan = (
        ((.25, 0, -2.0), (2.75, 2.18, 1.72), 3, .12, (-.1, .1), 11),        # back mass
        ((-1.15, 0, -2.05), (1.42, 2.5, 1.3), 8, -.5, (.12, -.1), 9),       # the summit
        ((-2.35, 0, -.35), (1.12, 1.78, 1.5), 12, .22, (.1, -.1), 9),       # left flank
        ((2.35, 0, -.55), (1.08, 1.42, 1.42), 21, -.2, (-.12, -.12), 9),    # right flank
        ((.12, 2.42, .12), (2.05, .72, 1.42), 5, .06, (0, .1), 9),          # the brow over the mouth
        ((-2.62, 0, 1.0), (.72, .86, .66), 31, .5, (.05, -.1), 8),          # foot left
        ((2.55, 0, .98), (.66, .62, .62), 44, -.4, (-.05, -.1), 8),         # foot right
        ((2.0, 0, -2.75), (1.05, 1.02, .85), 52, .4, (-.1, .05), 8),        # low steps behind
        ((-2.3, 0, -2.7), (.95, .78, .82), 61, -.3, (.1, .1), 8),
    )
    masses = [hewn(at, half, seed, yaw, lean, chips) for at, half, seed, yaw, lean, chips in plan]
    layered = [bedded(mass, 300 + i) for i, mass in enumerate(masses)]
    rock = layered[0].union(*layered[1:]).difference(passage()).clean(.004, flat=1)
    tunnel = Solid(rock.verts, [f for f, tag in zip(rock.faces, rock.tags) if tag[0] in DARK])
    rock.into(g)
    for i, mass in enumerate(masses):
        turf(g, mass, 200 + i, least=.5 if i != 4 else .3)

    # A trodden floor runs out of the dark into a tongue of earth.
    floor = K.Surf()
    edges = ((-2.9, -1.2, -.35), (-2.1, -1.4, .4), (-1.1, -1.4, .98), (-.2, -1.35, 1.32), (.7, -1.38, 1.46),
             (1.25, -1.5, 1.55), (1.62, -1.12, 1.22), (1.9, -.45, .6))
    for (z0, a0, b0), (z1, a1, b1) in zip(edges, edges[1:]):
        m0, m1 = (a0 + b0) / 2 + .1, (a1 + b1) / 2 - .08
        h0, h1 = (.09 if z < 1.8 else .02 for z in (z0, z1))
        floor.quad((a0, 0, z0), (m0, h0, z0), (m1, h1, z1), (a1, 0, z1), (0, 1, 0))
        floor.quad((m0, h0, z0), (b0, 0, z0), (b1, 0, z1), (m1, h1, z1), (0, 1, 0))
    floor.write(g, lambda c, n: '#8a7356' if c.z > .9 else '#75614c' if c.z > .2 else '#51453d' if c.z > -.7
                else '#302a2c')

    # Dripstone just inside the brow.
    for x, z, length, r in ((-.72, .42, .5, .11), (-.38, .12, .34, .09), (.55, .3, .44, .1)):
        roof, _ = tunnel.hit((x, 1.2, z), (0, 1, 0))
        if roof:
            ring = [(x + cos(tau * k / 5) * r, roof.y + .06, z + sin(tau * k / 5) * r) for k in range(5)]
            g.add(ring + [(x, roof.y - length, z)], [(k, (k + 1) % 5, 5) for k in range(5)][::1], '#6d5e55')

    stones = ((-1.86, 1.42, .3, 3), (1.72, 1.5, .26, 3), (3.22, .25, .3, 2), (-3.3, .1, .26, 2), (.85, 1.62, .08, 1),
              (3.05, -2.2, .24, 2), (-3.05, -1.9, .28, 2), (.2, -3.55, .24, 2))
    for x, z, size, n in stones:
        K.stones(g, x, 0, z, size, rng, count=n, sink=.25)

    for x, length in ((-.98, .7), (-.7, .42), (1.18, .78)):
        front, _ = rock.hit((x, 3.02, 4), (0, 0, -1))
        if front:
            creeper(g, rng, x, 3.1, front.z + .03, length)
    seated(g, rng, ((-1.3, -1.9, .3), (.6, .2, .24), (-2.3, -.5, .26), (2.3, -.6, .24), (1.4, -2.2, .26),
                    (-.4, .5, .2), (2.1, -2.7, .22), (-2.6, .9, .18)))
    at, _ = rock.hit((1.1, 9, -1.6), (0, -1, 0))
    if at:
        K.shrub(g, 1.1, at.y, -1.6, .36, rng)
    for x, z, h in ((-3.05, 1.5, .3), (3.1, 1.2, .26), (-1.5, 1.85, .2), (1.45, 1.86, .18), (3.4, -1.3, .26)):
        for _ in range(2):
            K.tuft(g, x + rng.uniform(-.12, .12), 0, z + rng.uniform(-.12, .12), h * rng.uniform(.75, 1), rng)


DESIGNS = {'cave': cave}
