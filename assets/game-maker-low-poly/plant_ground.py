"""Cacti, the tree stump and the fallen log (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from plant_kit import BARK, WOOD, V, ray, patch, pick, put, sweep, curve, limb, bark, lump, spindle, leaf

CACTUS = ['#24523c', '#2f6a45', '#41834c', '#5b9c55', '#80b463']
PADDLE = ['#2f5c41', '#3d7449', '#538c50', '#6fa458', '#92ba68']
SPINE = '#e9dfbc'
MOSS = ['#3f5a2a', '#537030', '#698838', '#82a042', '#9db651']


# -- columnar cacti -----------------------------------------------------------

def stem(g, path, radius, ribs, rng, spines=True, waist=.04, tone=0.0):
    """Ribbed succulent stem with a rounded crown and areoles along the ribs."""
    pts = curve(path, 4)
    lengths = [0.0]
    for a, b in zip(pts, pts[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]

    def at(s):
        for i in range(len(pts) - 1):
            if s <= lengths[i + 1] or i == len(pts) - 2:
                f = (s - lengths[i]) / max(1e-9, lengths[i + 1] - lengths[i])
                return pts[i].lerp(pts[i + 1], min(1, max(0, f)))

    dome = radius * 1.05
    count = max(3, int(total / .48))
    points, radii = [], []
    for i in range(count + 1):
        s = (total - dome) * i / count
        points.append(at(s))
        radii.append(radius * (1 + waist * sin(i * 2.3) - (.12 if i == 0 else 0)))
    for f in (.4, .7, .9):
        points.append(at(total - dome * (1 - f)))
        radii.append(radius * (1 - f * f) ** .5 * .98)
    points.append(pts[-1])
    radii.append(radius * .12)
    sides = ribs * 4
    shape = (1.08, .97, .78, .97)
    sweep(g, points, radii,
          lambda i, k, c: pick(CACTUS, (2.9, 2.9, 1.0, 1.0)[k % 4] if k % 4 != 1 else 2.6 + tone
                               if False else ((3.0, 1.9, 1.9, 3.0)[k % 4] + tone + .5 * patch(c, 3))),
          sides, lambda a, i: shape[int(round(a / (tau / sides))) % 4])
    if not spines:
        return pts[-1]
    for i in range(1, len(points) - 2):
        tangent = (points[i + 1] - points[i - 1]).normalized()
        side = Vector((1, 0, 0)) - tangent * tangent.x
        side.normalize()
        other = side.cross(tangent).normalized()
        for r in range(ribs):
            if (r + 2 * i) % 4:
                continue
            a = tau * r / ribs
            out = side * cos(a) + other * sin(a)
            p = points[i] + out * radii[i] * .74
            for tilt in (-.55, .6):
                spindle(g, p, p + out * (radii[i] * .34 + .048) + tangent * (.045 * tilt), .012, SPINE)
    return pts[-1]


def blossom(g, p, up, r, petals, heart, count=8):
    p, up = Vector(p), Vector(up).normalized()
    side = up.orthogonal().normalized()
    other = up.cross(side)
    for k in range(count):
        a = tau * k / count
        d = side * cos(a) + other * sin(a)
        leaf(g, p, d + up * (.45 + .4 * (k % 2)), r, r * .6, petals[k % 2], up=up, fold=.14)
    for k in range(5):
        a = tau * k / 5
        spindle(g, p, p + up * r * .65 + (side * cos(a) + other * sin(a)) * r * .22, r * .07, heart)


def cactus_column(g, rng):
    """Organ pipe: a tall candle with two young shoots, crowned by flowers."""
    top = stem(g, [(0, 0, 0), (.0, .8, 0), (.015, 1.6, 0), (0, 2.34, 0)], .205, 8, rng)
    stem(g, [(.17, 0, .08), (.2, .42, .1), (.2, .72, .1)], .09, 6, rng, tone=.5)
    stem(g, [(-.15, 0, -.11), (-.19, .25, -.13), (-.19, .46, -.13)], .08, 6, rng, tone=.3)
    blossom(g, top - V(0, .03), (0, 1, .25), .18, ('#f4ead6', '#eed5c4'), '#e7b63a')
    blossom(g, V(.152, 2.0, .132), (.75, .55, .65), .12, ('#f4ead6', '#e9b7c0'), '#e7b63a')


def cactus_branch(g, rng):
    """Saguaro with two arms on curved elbows."""
    top = stem(g, [(0, 0, 0), (0, .8, 0), (-.01, 1.6, 0), (0, 2.36, 0)], .2, 8, rng)
    left = stem(g, [(-.08, .98, 0), (-.42, 1.02, 0), (-.6, 1.22, 0), (-.63, 1.62, 0), (-.63, 2.02, 0)],
                .135, 7, rng, tone=.2)
    right = stem(g, [(.08, .72, .02), (.4, .76, .03), (.57, .98, .03), (.59, 1.3, .02), (.59, 1.56, .02)],
                 .13, 7, rng, tone=-.2)
    blossom(g, top - V(0, .025), (0, 1, .1), .11, ('#e9849b', '#f2a8b5'), '#f4d35e')
    blossom(g, left - V(0, .02), (-.2, 1, .2), .085, ('#e9849b', '#f2a8b5'), '#f4d35e', 6)
    for k in range(3):
        a = k * tau / 3
        p = right + ray(a, .055, -.02)
        sweep(g, [p - V(0, .03), p + V(0, .03), p + V(0, .07)], [.018, .035, .012], '#c2374e', 6)


# -- prickly pear -------------------------------------------------------------

def pad(g, base, angle, turn, length, width, thick, tone, rng):
    """Flat, teardrop shaped joint; returns a mapping from (side, up) to space."""
    base = Vector(base)
    up = V(sin(angle), cos(angle), 0)
    side = V(cos(angle), -sin(angle), 0)
    depth = V(0, 0, 1)
    side, depth = side * cos(turn) + depth * sin(turn), depth * cos(turn) - side * sin(turn)

    def at(u, v, w=0.0):
        return base + side * (u * width) + up * (v * length) + depth * (w * thick)

    count = 14
    outline = []
    for k in range(count):
        a = tau * k / count - pi / 2
        x, y = cos(a), sin(a)
        outline.append((x * .5 * (.55 + .45 * ((y + 1) / 2) ** .6 + .0), (y + 1) / 2))
    outline = [(u * (1.1 if v > .35 else 1), v) for u, v in outline]
    verts = [at(u, v) for u, v in outline]
    front = [at(u * .66, .52 + (v - .52) * .68, .5) for u, v in outline]
    back = [at(u * .66, .52 + (v - .52) * .68, -.5) for u, v in outline]
    verts += front + back + [at(0, .55, .62), at(0, .55, -.62)]
    cf, cb = 3 * count, 3 * count + 1
    faces, paints = [], []
    for k in range(count):
        j = (k + 1) % count
        rim = pick(PADDLE, .8 + tone)
        faces += [(k, j, count + j), (k, count + j, count + k), (count + k, count + j, cf)]
        paints += [rim, rim, pick(PADDLE, 2.4 + tone)]
        faces += [(j, k, 2 * count + k), (j, 2 * count + k, 2 * count + j), (2 * count + j, 2 * count + k, cb)]
        paints += [rim, rim, pick(PADDLE, 2.4 + tone)]
    put(g, verts, faces, paints)
    spots = [(0, .32), (-.2, .5), (.2, .54), (-.12, .76), (.14, .8)]
    for face in (1, -1):
        for u, v in spots:
            p = at(u, v, face * .49)
            for s in (-1, 1):
                spindle(g, p, p + depth * (face * .022) + side * (s * .03) + up * .022, .008, SPINE)
    for k in (3, 5, 9, 11):
        u, v = outline[k]
        p = at(u * .99, v)
        out = (p - at(0, .52)).normalized()
        spindle(g, p - out * .01, p + out * .045, .008, SPINE)
    return at


def cactus_paddle(g, rng):
    """Prickly pear: joints budding from joints, with fruit and flowers."""
    root = pad(g, (0, -.02, 0), .02, .08, .66, .42, .15, -.3, rng)
    left = pad(g, root(-.24, .82), -.62, -.22, .62, .42, .12, 0, rng)
    right = pad(g, root(.22, .8), .55, .25, .66, .44, .12, .2, rng)
    mid = pad(g, root(.02, .93), -.05, -.12, .6, .4, .12, -.1, rng)
    top_left = pad(g, left(-.04, .92), -.28, .2, .52, .34, .1, .5, rng)
    top_mid = pad(g, mid(.06, .92), .18, .1, .64, .4, .1, .4, rng)
    top_right = pad(g, right(.12, .9), .42, -.2, .46, .31, .09, .6, rng)
    pad(g, right(.4, .62), 1.2, .1, .34, .24, .08, .5, rng)
    for at, u in ((top_left, -.18), (top_left, .2), (top_right, .0), (top_mid, -.22), (top_mid, .2)):
        p = at(u, .93)
        out = (p - at(0, .4)).normalized()
        sweep(g, [p - out * .025, p + out * .04, p + out * .095, p + out * .12], [.028, .052, .044, .024],
              lambda i, k, c: pick(['#8f2244', '#b32f53', '#cf4563'], (i + k) % 2 + i * .4), 7)
    for at, u, v in ((top_mid, .02, .98), (mid, -.42, .72)):
        p = at(u, v)
        blossom(g, p, (p - at(0, .45)).normalized(), .1, ('#f4c534', '#f9df5f'), '#d9771e')


# -- dead wood ----------------------------------------------------------------

def bark_shell(g, rows, paints_for):
    """Join rows of equally sized rings into one ridged bark surface."""
    n = len(rows[0])
    verts = [p for row in rows for p in row]
    faces, paints = [], []
    for j in range(len(rows) - 1):
        for k in range(n):
            a, b = j * n + k, j * n + (k + 1) % n
            face = (a, b, b + n, a + n)
            faces.append(face)
            paints.append(paints_for(j, k, sum((verts[i] for i in face), Vector()) / 4))
    put(g, verts, faces, paints)


def mushroom(g, base, out, size, cap=('#b5452f', '#cf5a37', '#e07648'), stalk_='#e8dcc0'):
    base = Vector(base)
    top = base + Vector(out) * size + V(0, size * 1.5)
    sweep(g, [base, base.lerp(top, .5) + Vector(out) * size * .25, top], [size * .24, size * .2, size * .17], stalk_, 5)
    n = 8
    rim = [top + ray(tau * k / n, size * .82, -size * .12) for k in range(n)]
    crown = [top + ray(tau * k / n + .1, size * .52, size * .3) for k in range(n)]
    verts = rim + crown + [top + V(0, size * .48), top + V(0, size * .02)]
    faces, paints = [], []
    for k in range(n):
        j = (k + 1) % n
        faces += [(k, n + k, n + j, j), (n + k, 2 * n, n + j), (k, j, 2 * n + 1)]
        paints += [cap[k % 2], cap[1 + k % 2], '#d9c7a0']
    put(g, verts, faces, paints)


def shelf_fungus(g, p, out, size, tones=('#c98d46', '#e0b36a', '#efd8a8')):
    """Half round bracket fungus growing out of the bark."""
    p, out = Vector(p), Vector(out).normalized()
    side = out.cross(V(0, 1)).normalized()
    n = 7
    rim = [p + side * (size * cos(pi * k / (n - 1))) + out * (size * .85 * sin(pi * k / (n - 1))) for k in range(n)]
    inner = [p + side * (size * .55 * cos(pi * k / (n - 1))) + out * (size * .48 * sin(pi * k / (n - 1)))
             + V(0, size * .2) for k in range(n)]
    verts = rim + inner + [p + V(0, size * .26) - out * size * .12, p - V(0, size * .2) - out * size * .12]
    top, low = 2 * n, 2 * n + 1
    faces, paints = [], []
    for k in range(n - 1):
        faces += [(k, n + k, n + k + 1, k + 1), (n + k, top, n + k + 1), (k, k + 1, low)]
        paints += [tones[2], tones[k % 2], tones[1]]
    faces += [(0, low, top, n), (n - 1, 2 * n - 1, top, low)]
    paints += [tones[0], tones[0]]
    put(g, verts, faces, paints)


def bark_paint(rng, moss=None):
    def paint(j, k, c):
        if moss and moss(c):
            return pick(MOSS, 1.8 + 1.6 * patch(c, 9) + (k % 2) * .4)
        ridge = 2.7 if k % 2 == 0 else 1.2
        return pick(BARK, ridge + .9 * patch(c, 4.5) - (.5 if j % 2 and k % 3 == 0 else 0))
    return paint


def stump(g, rng):
    """Old felled tree: spreading roots, annual rings, moss and toadstools."""
    n = 22
    levels = [(0.0, .6), (.07, .5), (.2, .405), (.38, .36), (.56, .345), (.7, .35)]
    rows = []
    for j, (y, r) in enumerate(levels):
        row = []
        for k in range(n):
            a = tau * k / n
            lobe = max(0.0, cos(5 * a + .5)) ** 3 * max(0.0, 1 - y / .34) ** 1.6 * .42
            ridge = 1.0 if k % 2 == 0 else .9
            wob = 1 + .05 * sin(3 * a + 1) + .03 * sin(7 * a + j)
            lift = (.035 * sin(2 * a) + .03 * sin(5 * a + 2)) if j == len(levels) - 1 else 0
            row.append(ray(a, (r * wob + lobe * r) * ridge, y + lift))
        rows.append(row)
    bark_shell(g, rows, bark_paint(rng))
    outline = [(p.x, p.z) for p in rows[-1]]
    top_heights = [p.y for p in rows[-1]]
    steps = [(1.0, 0, BARK[1]), (.89, .006, '#c9a064'), (.76, .006, WOOD[4]), (.62, .006, '#b98c52'),
             (.55, .006, WOOD[3]), (.38, .006, '#b98c52'), (.31, .006, WOOD[4]), (.14, .006, WOOD[1])]
    cut_face(g, outline, top_heights, steps, .7)
    for k in range(5):  # thick roots that run out and dive into the soil
        a = (tau * k - .5) / 5
        limb(g, [ray(a, .24, .24), ray(a + .08, .52, .09), ray(a - .06, .68, .055), ray(a + .05, .82, .0)],
             .12, .025, bark(BARK, 2.0, 5), 7, 2)
    # Torn fibres left standing where the trunk broke away.
    for a, high, wide in ((2.5, .25, .24), (2.85, .15, .17), (2.2, .11, .15)):
        base = .66 - wide * .08
        verts = [ray(a - wide, .31, base), ray(a + wide, .32, base), ray(a, .22, base), ray(a + .05, .3, .72 + high)]
        put(g, verts, [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)], [BARK[1], BARK[2], WOOD[3], WOOD[2]])
    for p, a, s in (((.27, .24, .2), .65, .1), ((.33, .12, .26), .9, .075), ((.19, .1, .34), 1.2, .06)):
        mushroom(g, p, ray(a, 1), s)
    shelf_fungus(g, ray(3.9, .33, .42), ray(3.9), .15)
    shelf_fungus(g, ray(4.15, .345, .3), ray(4.15), .1)
    for p, r in (((-.42, .1, .18), .16), ((-.2, .07, -.46), .13), ((-.33, .42, .06), .11), ((-.34, .25, .13), .12),
                 ((-.3, .2, -.2), .11), ((-.56, .06, -.06), .09)):
        lump(g, p, (r, r * .55, r), rng, MOSS, spikes=8, level=1, noise=.25, spike=.25, under=.6)


def cut_face(g, outline, heights, steps, mean):
    """Ringed top of the stump following its uneven saw cut."""
    n = len(outline)
    verts, faces, paints = [], [], []
    for f, lift, _ in steps:
        verts += [V(x * f, mean + (h - mean) * f + lift, z * f) for (x, z), h in zip(outline, heights)]
    for j in range(len(steps) - 1):
        for k in range(n):
            a, b = j * n + k, j * n + (k + 1) % n
            faces.append((a, a + n, b + n, b))
            paints.append(steps[j][2])
    last = (len(steps) - 1) * n
    tip = len(verts)
    verts.append(V(0, mean + .012, 0))
    for k in range(n):
        faces.append((last + k, tip, last + (k + 1) % n))
        paints.append(steps[-1][2])
    put(g, verts, faces, paints)


def log(g, rng):
    """Fallen trunk, one end rotted hollow, with stubs, moss and fungi."""
    n = 18
    xs = [-1.38, -1.3, -.95, -.55, -.12, .3, .72, 1.1, 1.34, 1.4]
    rows, centres, radii = [], [], []
    for j, x in enumerate(xs):
        y = .325 + .015 * sin(x * 2.4)
        z = .05 * sin(x * 1.9)
        r = .33 - .03 * (x + 1.4) / 2.8 + (.028 if j in (0, 1) else 0) + .012 * sin(j * 2.1)
        row = []
        for k in range(n):
            a = tau * k / n
            ridge = 1.0 if k % 2 == 0 else .9
            wob = 1 + .05 * sin(3 * a + x * 2)
            rr = r * ridge * wob
            py = y + rr * sin(a)
            row.append(V(x + (.035 * sin(k * 2.7) if j in (0, len(xs) - 1) else 0), max(0.0, py), z + rr * cos(a)))
        rows.append(row)
        centres.append(V(x, y, z))
        radii.append(r)
    moss = lambda c: c.y > .57 and -1.2 < c.x < .45
    bark_shell(g, rows, bark_paint(rng, moss))
    for end, hollow in ((0, True), (len(xs) - 1, False)):
        row, c = rows[end], centres[end]
        axis = V(-1) if end == 0 else V(1)
        outline = [p - c for p in row]
        if hollow:
            steps = [(1.0, 0, BARK[1]), (.86, 0, '#c29a60'), (.64, 0, '#8d6a40'), (.6, -.14, '#50392a'),
                     (.55, -.5, '#2e2119'), (.3, -.62, '#241a14')]
        else:
            steps = [(1.0, 0, BARK[1]), (.87, .004, '#c9a064'), (.72, .004, WOOD[4]), (.57, .004, '#b98c52'),
                     (.49, .004, WOOD[3]), (.32, .004, '#b98c52'), (.24, .004, WOOD[4]), (.1, .004, WOOD[1])]
        verts, faces, paints = [], [], []
        for f, lift, _ in steps:
            verts += [c + Vector((q.x, q.y * f, q.z * f)) + axis * lift for q in outline]
        for j in range(len(steps) - 1):
            for k in range(n):
                a, b = j * n + k, j * n + (k + 1) % n
                faces.append((a, a + n, b + n, b))
                paints.append(steps[j][2])
        tip = len(verts)
        verts.append(c + axis * steps[-1][1])
        last = (len(steps) - 1) * n
        for k in range(n):
            faces.append((last + k, tip, last + (k + 1) % n))
            paints.append(steps[-1][2])
        put(g, verts, faces, paints)
    for base, tip, r in (((-.35, .5, 0), (-.16, .92, .2), .11), ((.55, .35, .1), (.82, .46, .43), .085),
                         ((-.8, .4, -.12), (-.92, .62, -.36), .06)):
        base, tip = Vector(base), Vector(tip)
        d = (tip - base).normalized()
        sweep(g, [base, base.lerp(tip, .45), tip], [r * 1.45, r, r * .9], bark(BARK, 2.2, 6), 8, cap1=False)
        side = d.orthogonal().normalized()
        other = d.cross(side)
        ring = lambda f: [tip + (side * cos(tau * k / 8) + other * sin(tau * k / 8)) * (r * .9 * f) for k in range(8)]
        verts = ring(1.0) + ring(.62) + [tip + d * .012]
        faces = [(k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k) for k in range(8)] + [(8 + k, 8 + (k + 1) % 8, 16)
                                                                               for k in range(8)]
        put(g, verts, faces, ['#c9a064'] * 8 + [WOOD[4]] * 8)
    for x, z, r in ((-.72, .05, .2), (.14, -.1, .24), (.95, .02, .15)):
        lump(g, (x, .62, z), (r * 1.25, r * .42, r * .75), rng, MOSS, spikes=14, level=1, noise=.25,
             spike=.28, under=.5)
    for x, y, s in ((.12, .36, .14), (.34, .26, .105), (-.02, .23, .085)):
        shelf_fungus(g, (x, y, .29), (0, 0, 1), s)
    for x, z, s in ((1.05, .32, .085), (.9, .38, .062), (-.6, -.34, .075)):
        mushroom(g, (x, 0, z), V(0, 0, .2 if z > 0 else -.2), s)


GROUND = {'cactus-column': cactus_column, 'cactus-branch': cactus_branch, 'cactus-paddle': cactus_paddle,
          'stump': stump, 'log': log}
