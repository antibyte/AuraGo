"""Palms and the banana plant: ringed stems and real, cut or torn leaves (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from plant_kit import V, ray, patch, pick, put, sweep, curve, spindle, ICO, shell

PALM_GREEN = ['#155a3c', '#207443', '#368c3f', '#5ba43c', '#8fbd44']
ROYAL_GREEN = ['#10503f', '#196746', '#2b8146', '#479944', '#73b04a']
FAN_GREEN = ['#1f5a46', '#2f7450', '#478d55', '#69a457', '#95ba60']
BANANA_GREEN = ['#2c6b35', '#438836', '#62a338', '#87bb41', '#aed255']
TRUNK = ['#6b5138', '#836343', '#9b7850', '#b18e60', '#c5a472']
GREY_TRUNK = ['#8b857a', '#9d978a', '#aea89a', '#bdb7a8', '#cbc5b5']
DRY = ['#7d6838', '#96803f', '#ad964c', '#c1aa5c']


def ringed_stem(g, path, r0, r1, rings, sides, ramp=TRUNK, step=.22, swell=None):
    """Stem of stacked, slightly flared ring scars."""
    pts = curve(path, 8)
    lengths = [0.0]
    for a, b in zip(pts, pts[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]

    def at(s):
        for i in range(len(pts) - 1):
            if s <= lengths[i + 1] or i == len(pts) - 2:
                f = (s - lengths[i]) / max(1e-9, lengths[i + 1] - lengths[i])
                return pts[i].lerp(pts[i + 1], min(1, max(0, f)))

    points, radii = [], []
    for j in range(rings):
        for f, k in ((0, 1.0 - step * .35), (.86, 1.0 + step * .5)):
            t = (j + f) / rings
            r = r0 + (r1 - r0) * t ** .7
            if swell:
                r *= swell(t)
            points.append(at(total * t))
            radii.append(r * k)
    points.append(pts[-1])
    radii.append(r1 * (swell(1) if swell else 1))
    radii[0] *= 1.3
    radii[1] *= 1.18
    sweep(g, points, radii,
          lambda i, k, c: pick(ramp, .6 if i % 2 else 2.3 + (i // 2) % 2 * .7 + patch(c, 3)), sides)
    return points[-1]


def rachis_curve(origin, a, length, rise, drop_):
    """Arching midrib: leaves the crown rising, then bows down."""
    def at(t):
        return origin + ray(a, length * t * (1 - .12 * t * t), length * (rise * t - drop_ * t * t))
    return at


def pinnate(g, at, a, pairs, span, paint_ramp, tone=0.0, start=.1, hang=.32, sweepf=.13, stalk=.028):
    """Feather leaf: tapering midrib with separate pointed leaflets on both sides."""
    stations = [at(i / 6) for i in range(7)]
    sweep(g, stations, [stalk, stalk * .9, stalk * .75, stalk * .6, stalk * .45, stalk * .3, stalk * .1],
          pick(paint_ramp, 3.4 + tone * .4), 4)
    across = ray(a + pi / 2)
    for i in range(pairs):
        t = start + (1 - start - .06) * i / pairs
        dt = (1 - start) / pairs
        p, q = at(t), at(t + dt * .92)
        forward = (at(t + .03) - at(t - .03)).normalized()
        width = span * (sin(pi * (.16 + .8 * i / pairs)) * .85 + .15) * (.86 + .28 * ((i * 7) % 5) / 4)
        for s in (-1, 1):
            out = across * s
            droop_ = Vector((0, -width * hang, 0))
            tip = p + out * width + forward * (width * .42 + sweepf) + droop_
            mid = p.lerp(q, .5) + out * width * .45 + forward * width * .2 + Vector((0, -width * hang * .1, 0))
            paint = pick(paint_ramp, 2.0 + tone + (.9 if s > 0 else 0) - .8 * (i % 3 == 0) * .5)
            verts = [p, q, mid, tip]
            put(g, verts, [(0, 1, 2), (0, 2, 3), (2, 1, 3), (0, 3, 1)],
                [paint, paint, paint, pick(paint_ramp, 1 + tone)])
    # terminal leaflet
    p = at(.93)
    spindle(g, p, at(1.1), span * .12, pick(paint_ramp, 2.4 + tone), across=across)


def coconut(g, p, r, paint, rng):
    verts, faces = ICO[1]
    pts = [Vector(p) + Vector((v.x * r, v.y * r * 1.18, v.z * r)) for v in verts]
    shell(g, pts, faces, lambda c, n: pick(paint, 1.4 + 1.5 * n.y + patch(c, 7)))


def crown(g, top, rng, count, length, pairs, span, ramp, lift=1.0, hang=.32, twist=0.0):
    """Three tiers of fronds: upright young ones, spreading, hanging old ones."""
    for i in range(count):
        a = i * 2.39996 + twist + rng.uniform(-.12, .12)
        tier = i % 3
        rise, drop_ = ((1.15, 1.05), (.72, 1.08), (.22, .92))[tier]
        run = length * rng.uniform(.9, 1.1) * (.78 if tier == 0 else 1)
        at = rachis_curve(top + ray(a, .09, .06 * (2 - tier)), a, run, rise * lift, drop_)
        pinnate(g, at, a, pairs, span, ramp, tone=(.6, 0, -.7)[tier], hang=hang)


def coconuts(g, top, rng, count=6, r=.14):
    for i in range(count):
        a = i * 2.4
        coconut(g, top + ray(a, .2 + .05 * (i % 2), -.17 - .1 * (i % 3)), r,
                ['#4c3a22', '#6a5a26', '#86802c', '#a79b37', '#c2b049'], rng)


def palm_beach(g, rng):
    """Tall slender palm with a gentle lean."""
    top = ringed_stem(g, [(0, 0, 0), (.1, 1.8, .03), (.34, 3.8, -.02), (.5, 5.6, 0)], .24, .12, 24, 7)
    sweep(g, [top + V(0, -.1), top + V(0, .2), top + V(.02, .55)], [.15, .19, .05], '#5f8a3a', 7)
    top += V(0, .28)
    crown(g, top, rng, 11, 2.55, 12, .52, PALM_GREEN)
    coconuts(g, top + V(0, -.1), rng, 4, .12)
    spindle(g, top, top + V(.1, 1.1, .05), .06, pick(PALM_GREEN, 4))


def coconut_palm(g, rng):
    """Stout, S curved trunk heavy with nuts and broad, drooping fronds."""
    top = ringed_stem(g, [(0, 0, 0), (-.06, .25, .01), (-.42, .8, .1), (-.34, 1.7, .08), (.12, 2.45, 0), (.3, 2.95, 0)],
                      .29, .17, 16, 8)
    sweep(g, [top + V(0, -.1), top + V(0, .2), top + V(.02, .45)], [.19, .22, .07], '#6e8a34', 8)
    top += V(0, .3)
    crown(g, top, rng, 11, 2.25, 11, .64, PALM_GREEN, lift=.95, hang=.4, twist=.6)
    coconuts(g, top + V(0, -.04), rng, 6, .18)
    # One dead frond hangs along the stem.
    at = rachis_curve(top + V(0, -.2), 2.2, 1.7, -.1, .85)
    pinnate(g, at, 2.2, 8, .36, DRY, hang=.55)


def bent_palm(g, rng):
    """Beach palm that leans far out before turning up to the light."""
    top = ringed_stem(g, [(0, 0, 0), (.05, .24, 0), (.3, .75, 0), (.92, 1.75, .04), (1.55, 2.85, .02), (1.9, 4.1, 0),
                          (2.02, 4.7, 0)], .27, .12, 25, 7)
    sweep(g, [top + V(0, -.1), top + V(0, .2), top + V(.04, .5)], [.15, .18, .05], '#648a36', 7)
    top += V(.02, .25)
    crown(g, top, rng, 11, 2.0, 11, .46, PALM_GREEN, lift=1.0, hang=.3, twist=1.4)
    coconuts(g, top + V(0, -.1), rng, 5, .12)
    spindle(g, top, top + V(.25, .85, .05), .055, pick(PALM_GREEN, 4))


def royal_palm(g, rng):
    """Smooth grey column with a swelling, green crownshaft and plumed leaves."""
    top = ringed_stem(g, [(0, 0, 0), (0, 2.0, 0), (.02, 3.6, 0), (0, 4.65, 0)], .29, .15, 11, 10, GREY_TRUNK,
                      step=.05, swell=lambda t: 1 + .18 * sin(pi * min(1, t * 1.25)) ** 2)
    sweep(g, [top + V(0, -.05), top + V(0, .12), top + V(0, .55), top + V(0, 1.05), top + V(0, 1.3)],
          [.19, .22, .17, .11, .04], lambda i, k, c: pick(['#4f7a30', '#689236', '#83a93d', '#9fbe4a'], i + k % 2), 10)
    top += V(0, 1.05)
    crown(g, top, rng, 11, 2.55, 14, .46, ROYAL_GREEN, lift=1.05, hang=.55, twist=.3)
    spindle(g, top, top + V(0, 1.25, 0), .07, pick(ROYAL_GREEN, 4))
    for k in range(5):  # flower sprays under the crownshaft
        a = k * tau / 5 + .4
        s = top + V(0, -1.05)
        sweep(g, [s + ray(a, .14), s + ray(a, .45, -.05), s + ray(a, .6, -.45)], [.04, .05, .012], '#cdb26a', 4)


def fan_leaf(g, hub, a, pitch, radius, ramp, tone, segments=13, spread=2.3):
    """Pleated fan: a folded blade with a pointed, split rim."""
    out = ray(a, cos(pitch), sin(pitch))
    side = ray(a + pi / 2)
    up = side.cross(out)
    if up.y < 0:
        up = -up
    outline = [hub - out * .02]
    count = segments * 2 + 1
    for i in range(count):
        f = i / (count - 1)
        b = (f - .5) * spread
        tip = i % 2 == 1
        r = radius * (1.0 if tip else .66) * (1 - .22 * abs(f - .5) * 2)
        fold = (.085 if tip else -.05) * radius
        droop_ = -.22 * radius * (r / radius) ** 3
        outline.append(hub + (out * cos(b) + side * sin(b)) * r + up * fold + Vector((0, droop_, 0)))
    centre = hub + out * radius * .3
    n = len(outline)
    top = centre + up * .045 * radius
    low = centre - up * .03
    verts = outline + [top, low]
    faces = [(i, (i + 1) % n, n) for i in range(n)] + [((i + 1) % n, i, n + 1) for i in range(n)]
    paints = [pick(ramp, 2 + tone + (1 if i % 2 else 0)) for i in range(n)]
    paints += [pick(ramp, .7 + tone * .5 + (i % 2) * .5) for i in range(n)]
    put(g, verts, faces, paints)


def fan_palm(g, rng):
    """Shaggy trunk with old leaf bases and a globe of pleated fans."""
    top = ringed_stem(g, [(0, 0, 0), (.05, 1.3, 0), (-.02, 2.5, 0), (.05, 3.6, 0)], .2, .17, 13, 9,
                      ['#57432f', '#6c543a', '#826748', '#9a7d58', '#b09368'], step=.5)
    for i in range(26):  # boots: stubs of cut leaf stalks
        a = i * 2.4
        y = 1.6 + i * .075
        base = V(0, y) + ray(a, .14)
        spindle(g, base, base + ray(a, .2, .22), .065, pick(DRY, i % 3))
    for i in range(7):  # dry hanging fans form a skirt
        a = i * tau / 7 + .3
        fan_leaf(g, top + ray(a, .32, -.25), a, -1.2, .62, DRY, -.5 + (i % 2), 8, 1.6)
    top += V(0, .15)
    for i in range(17):
        a = i * 2.39996
        pitch = (1.15, .62, .18, -.28)[i % 4] + rng.uniform(-.12, .12)
        hub = top + ray(a, cos(pitch) * .82, sin(pitch) * .82 + .12)
        sweep(g, [top - V(0, .28), top.lerp(hub, .55) + V(0, .1), hub + ray(a, cos(pitch) * .05, sin(pitch) * .05)],
              [.04, .028, .016], '#7f9a44', 4)
        fan_leaf(g, hub, a, pitch * .7 - .1, .92 * rng.uniform(.88, 1.08), FAN_GREEN, (.6, .2, -.2, -.8)[i % 4], 12)
    spindle(g, top - V(0, .25), top + V(0, 1.0, 0), .08, pick(FAN_GREEN, 3))


def banana_leaf(g, base, a, length, width, rise, drop_, ramp, tone, rng, torn=True):
    """Paddle leaf on a thick midrib with tears from the rim to the rib."""
    at = rachis_curve(base, a, length, rise, drop_)
    across = ray(a + pi / 2)
    stations = [.2, .3, .42, .54, .66, .78, .89, .97]
    shape = [.55, .86, 1.0, 1.0, .93, .78, .52, .2]
    sweep(g, [at(t) for t in (0, .2, .45, .72, .98)], [.055, .042, .03, .018, .006], '#a9bf55', 5)
    for s in (-1, 1):
        start = 0
        cuts = sorted(rng.sample(range(2, 7), 2)) if torn else []
        bounds = [0] + cuts + [len(stations) - 1]
        for lo, hi in zip(bounds, bounds[1:]):
            if hi <= lo:
                continue
            ids = list(range(lo, hi + 1))
            rib, edge, mid = [], [], []
            for n, i in enumerate(ids):
                t = stations[i]
                w = width * shape[i]
                gap = .0
                if n == len(ids) - 1 and hi != len(stations) - 1:
                    gap = -.05  # the torn end pulls back from its neighbour
                p = at(t)
                rib.append(p)
                q = at(min(1.0, t + gap * (1.0 if n else 0))) + across * (s * w)
                q.y -= w * (.28 + .1 * ((lo + hi) % 2))
                edge.append(q)
                m = p.lerp(q, .55)
                m.y += w * .2 + .012
                mid.append(m)
            count = len(ids)
            verts = rib + edge + mid + [at(stations[i]).lerp(edge[n], .5) - V(0, .014) for n, i in enumerate(ids)]
            faces, paints = [], []
            top = pick(ramp, 2.2 + tone + (.6 if s > 0 else -.1) + .5 * ((lo % 4) - 1) * .5)
            for i in range(count - 1):
                r0, r1, e0, e1, m0, m1, u0, u1 = (i, i + 1, count + i, count + i + 1, 2 * count + i,
                                                  2 * count + i + 1, 3 * count + i, 3 * count + i + 1)
                faces += [(r0, m0, m1, r1), (m0, e0, e1, m1), (r1, u1, u0, r0), (u1, e1, e0, u0)]
                paints += [top, top, pick(ramp, .9 + tone), pick(ramp, .9 + tone)]
            faces += [(0, 3 * count, count, 2 * count),
                      (count - 1, 3 * count - 1, 2 * count - 1, 4 * count - 1)]
            paints += [top, top]
            put(g, verts, faces, paints)
    spindle(g, at(.93), at(1.04), width * .2, pick(ramp, 2 + tone), across=across)


def banana(g, rng):
    """Banana plant: sheathed stem, huge torn leaves, hanging bunch and bud."""
    for (x, z, h, r) in ((0, 0, 2.55, .19), (.34, -.22, 1.25, .09)):
        sweep(g, [V(x, 0, z), V(x, .2, z), V(x * 1.05, h * .45, z), V(x * 1.1, h * .75, z), V(x * 1.1, h, z)],
              [r * 1.35, r * 1.05, r, r * .8, r * .55],
              lambda i, k, c: pick(['#5d6b2c', '#728335', '#8b9b40', '#a6ae52', '#7d5a38'],
                                   4 if (k * 5 + i * 3) % 11 == 0 else 1.5 + i * .5 + (k % 2) * .6), 9,
              lambda a, i: 1 + .06 * (int(a / tau * 9 + i) % 2))
    top = V(0, 2.45, 0)
    specs = [(.3, 2.0, .52, 1.0, .85), (1.75, 2.15, .58, .72, .95), (3.0, 2.05, .55, .95, .9),
             (4.35, 2.2, .56, .66, 1.0), (5.55, 1.85, .48, 1.15, .7), (1.0, 1.35, .36, 1.6, .5),
             (3.75, 1.7, .46, .3, .85)]
    for i, (a, length, width, rise, drop_) in enumerate(specs):
        banana_leaf(g, top + ray(a, .07, -.25 + .1 * (i % 3)), a, length, width, rise, drop_, BANANA_GREEN,
                    (0, -.3, .2, -.5, .5, 1.1, -.9)[i], rng)
    spindle(g, top + V(0, -.1), top + V(.05, 1.15, .02), .075, pick(BANANA_GREEN, 4))
    for i, (a, length, rise) in enumerate(((.8, .72, 1.3), (3.9, .6, 1.5))):
        banana_leaf(g, V(.37, 1.2, -.24), a, length, .2, rise, .9, BANANA_GREEN, .6, rng, torn=False)
    # Bunch: hands of curved fruit round a hanging stalk, ending in the red bud.
    a = 2.35
    stalk = [top + V(0, -.05), top + ray(a, .42, .12), top + ray(a, .66, -.3), top + ray(a, .68, -.95)]
    sweep(g, curve(stalk, 3), .035, '#76863a', 5)
    for tier, y in enumerate((-.32, -.52, -.72)):
        c = top + ray(a, .67, y)
        for k in range(6):
            b = k * tau / 6 + tier * .5
            s = c + ray(b, .03)
            m = c + ray(b, .19, -.02)
            e = c + ray(b, .22, .13)
            sweep(g, [s, m, e], [.038, .062, .016], pick(['#a9b23c', '#c9c143', '#e3cd4c'], tier + k % 2), 5)
    bud = top + ray(a, .68, -1.0)
    sweep(g, [bud + V(0, .06), bud + V(0, -.08), bud + V(0, -.34)], [.04, .11, .006], '#7c2e4b', 7)


def palm(g, d, h, rng):
    """Small palm for islands and other scenery, written into the current part.

    Lighter than the catalogue models so several fit into one coast tile.
    """
    lean = .97 if d == 'bent-palm' else .13
    top = ringed_stem(g, [(0, 0, 0), (lean * .15, h * .33, .1), (lean * .5, h * .68, .12), (lean, h, 0)],
                      .19, .11, 9, 6)
    for i in range(8):
        a = i * 2.39996
        rise, drop_ = ((1.1, 1.05), (.65, 1.05), (.2, .9))[i % 3]
        at = rachis_curve(top, a, (1.75 if h < 4 else 2.2) * rng.uniform(.85, 1.1), rise, drop_)
        pinnate(g, at, a, 7, .46, PALM_GREEN, tone=(.5, 0, -.6)[i % 3])
    coconuts(g, top, rng, 3, .11)


PALMS = {'palm': palm_beach, 'coconut-palm': coconut_palm, 'bent-palm': bent_palm, 'royal-palm': royal_palm,
         'fan-palm': fan_palm, 'banana': banana}
