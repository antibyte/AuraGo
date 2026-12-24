"""Layout of the biscuit train: locomotive, three wagons and their wheels.

Vehicle coordinates: origin on the rail top in the middle of the vehicle, front towards -Y, left side +X.
"""
import math

import numpy as np

from train_mesh import Part, rot

GAUGE = 0.26
WHEEL_X = 0.132
CRANK = 0.034
LOCO_HALF = 0.5
WAGON_HALF = 0.325
# wheel kind: radius
RADIUS = {"driver": 0.085, "pony": 0.056, "wagon": 0.056}

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
FRONT, BACK = (0, -1, 0), (0, 1, 0)


def v(*a):
    return np.array(a, float)


# ---------------------------------------------------------------------- wheels
def wheel(kind):
    """Left wheel (outer face towards +X), pivot in the axle centre."""
    R = RADIUS[kind]
    p = Part("wheel_" + kind, 3)
    seg = 28 if kind == "driver" else 21
    p.disc(v(0, 0, 0), X, R, 0.030, "red", "swirl", seg=seg, bevel=0.009, rings=1)
    p.disc(v(-0.0175, 0, 0), X, R + 0.0085, 0.008, "choc", seg=seg, bevel=0.0032, rings=0)
    p.ring(v(0.0135, 0, 0), X, R * 0.80, 0.0050, "cream", sides=4, seg=seg)
    p.ball(v(0.016, 0, 0), R * 0.24, "gold", seg=10, rings=5, squash=0.7, axis=X)
    if kind == "driver":
        p.tube([v(0.012, 0, -CRANK), v(0.033, 0, -CRANK)], 0.0085, "gold", sides=8, caps=1)
    return p


def coupler(p, y_end, direction, z=0.140, reach=0.05):
    """Buffer beam stud with a gingerbread hook ring; the ring ends exactly at `y_end`."""
    ring_R, ring_r = 0.020, 0.0075
    y_ring = y_end - direction * (ring_R + ring_r)
    p.tube([v(0, y_end - direction * reach, z), v(0, y_ring - direction * ring_R, z)], 0.0105, "choc", sides=8)
    p.disc(v(0, y_end - direction * reach, z), (0, direction, 0), 0.030, 0.014, "caramel", seg=16, rings=0)
    p.ring(v(0, y_ring, z), Z, ring_R, ring_r, "gold", sides=6, seg=19)


def sprinkles(p, count, centre, half, height_at, seed_colours=("s_red", "s_yellow", "s_green", "s_blue")):
    rng = p.rng
    placed = []
    tries = 0
    while len(placed) < count and tries < count * 20:
        tries += 1
        x, y = rng.uniform(-half[0], half[0]), rng.uniform(-half[1], half[1])
        if any((x - a) ** 2 + (y - b) ** 2 < 0.022 ** 2 for a, b in placed):
            continue
        placed.append((x, y))
        a = rng.uniform(0, math.pi)
        d = v(math.cos(a), math.sin(a), 0) * 0.0085
        c = v(centre[0] + x, centre[1] + y, height_at(x, y))
        p.tube([c - d, c + d], 0.0040, rng.choice(seed_colours), sides=4, caps=1)


def cherry(p, pos, r=0.026):
    pos = v(*pos)
    p.ball(pos, r, "red", seg=14, rings=8, squash=0.92)
    top = pos + v(0, 0, r * 0.8)
    p.tube([top, top + v(0.004, 0.002, r * 0.8), top + v(0.016, 0.006, r * 1.45)], 0.0028, "s_green", sides=5, caps=1)


def cream(p, pos, radius, height, turns=3):
    """Piped cream dollop with star-nozzle ridges."""
    profile = [(0.0, 0.0), (0.0, radius * 0.8), (height * 0.10, radius), (height * 0.22, radius * 0.86),
               (height * 0.28, radius * 0.66), (height * 0.40, radius * 0.76), (height * 0.55, radius * 0.56),
               (height * 0.61, radius * 0.40), (height * 0.72, radius * 0.45), (height * 0.86, radius * 0.24),
               (height, 0.0)]
    p.lathe(v(*pos), Z, profile, 42, "cream", scallop=0.22, teeth=9)


# ---------------------------------------------------------------------- locomotive
def loco():
    p = Part("loco", 11)
    # frame and footplates
    p.rbox(v(0, 0.02, 0.150), (0.208, 0.86, 0.050), 0.014, "choc")
    for s in (-1, 1):
        p.rbox(v(s * 0.128, -0.135, 0.182), (0.062, 0.50, 0.020), 0.007, "biscuit", flat=(1, 8, 1), toast=0.018,
               wobble=0.0008)
        # icing bead along the footplate
        p.tube([v(s * 0.158, -0.378 + i * 0.0405, 0.178 - 0.004 * (i % 2)) for i in range(13)],
               [0.0085 + 0.002 * (i % 2) for i in range(13)], "icing", sides=6)

    # boiler: biscuit rounds, chocolate barrels, caramel hoops
    zb, rb = 0.305, 0.122
    y = -0.372
    for mat, thick, radius in (("biscuit", 0.052, rb + 0.004), ("caramel", 0.018, rb + 0.008), ("choc", 0.092, rb - 0.002),
                               ("caramel", 0.018, rb + 0.008), ("biscuit", 0.052, rb + 0.004),
                               ("caramel", 0.018, rb + 0.008), ("choc", 0.092, rb - 0.002),
                               ("caramel", 0.018, rb + 0.008), ("biscuit", 0.052, rb + 0.004)):
        biscuit = mat == "biscuit"
        p.disc(v(0, y + thick / 2, zb), BACK, radius, thick * 1.04, mat, seg=40,
               bevel=thick * (0.30 if biscuit else 0.42), teeth=17 if biscuit else 0,
               scallop=0.030, toast=1.0 if biscuit else 0.0, rings=0)
        y += thick
    # pricked holes of the biscuit rounds, and icing piped over the chocolate barrels
    for yy in (-0.239 + 0.0, -0.009):
        for k in range(-2, 3):
            a = math.radians(90 + k * 34)
            p.ball(v(math.cos(a) * (rb - 0.001), yy, zb + math.sin(a) * (rb - 0.001)), 0.0105, "cream", seg=8, rings=5,
                   squash=0.55, axis=(math.cos(a), 0, math.sin(a)))

    # cookie face plate
    face_y = -0.397
    p.disc(v(0, face_y, zb), FRONT, 0.150, 0.052, "biscuit", "stamp_face", seg=76, bevel=0.018, teeth=22,
           scallop=0.045, toast=1.0, rings=2)
    front = face_y - 0.026
    p.ring(v(0, front - 0.001, zb), FRONT, 0.098, 0.0065, "icing", sides=8, seg=48)
    for k in range(10):
        a = 2 * math.pi * (k + 0.5) / 10
        p.ball(v(math.cos(a) * 0.1215, front - 0.001, zb + math.sin(a) * 0.1215), 0.0095,
               "gum_pink" if k % 2 else "gum_yellow", seg=10, rings=6, squash=0.8, axis=FRONT)
    p.disc(v(0, front - 0.004, zb), FRONT, 0.030, 0.016, "red", "swirl", seg=24, bevel=0.006, rings=0)

    # lamp
    lz = zb + 0.166
    p.tube([v(0, -0.385, zb + 0.13), v(0, -0.405, lz)], 0.012, "choc", sides=8)
    p.disc(v(0, -0.410, lz), FRONT, 0.036, 0.046, "choc", seg=18, bevel=0.010, rings=0)
    p.ring(v(0, -0.434, lz), FRONT, 0.028, 0.0065, "gold", sides=6, seg=18)
    p.ball(v(0, -0.433, lz), 0.025, "lens", seg=14, rings=8, squash=0.7, axis=FRONT)

    # candy funnel
    fy = -0.265
    top0 = zb + rb - 0.008
    p.disc(v(0, fy, top0 + 0.010), Z, 0.062, 0.028, "choc", seg=24, bevel=0.009, rings=0)
    p.lathe(v(0, fy, top0), Z, [(0.0, 0.0), (0.0, 0.043), (0.050, 0.036), (0.090, 0.041), (0.128, 0.058),
                                (0.146, 0.067), (0.160, 0.069), (0.170, 0.063), (0.170, 0.049), (0.146, 0.043),
                                (0.146, 0.0)], 28, "red")
    p.ring(v(0, fy, top0 + 0.165), Z, 0.0585, 0.0100, "cream", sides=8, seg=28)
    p.ring(v(0, fy, top0 + 0.064), Z, 0.0385, 0.0070, "gold", sides=6, seg=24)
    p.disc(v(0, fy, top0 + 0.149), Z, 0.043, 0.008, "choc", seg=16, rings=0)
    funnel_top = (0.0, fy, top0 + 0.180)

    # sugared dome
    p.disc(v(0, -0.115, top0 + 0.008), Z, 0.064, 0.022, "caramel", seg=24, rings=0)
    p.gumdrop(v(0, -0.115, top0 + 0.012), 0.054, 0.078, "gum_pink", seg=22)
    p.ball(v(0, -0.115, top0 + 0.094), 0.012, "gold", seg=10, rings=6)

    # bell on two candy posts
    by, bz = 0.000, top0
    for s in (-1, 1):
        p.tube([v(s * 0.040, by, bz - 0.006), v(s * 0.040, by, bz + 0.072), v(s * 0.022, by, bz + 0.092),
                v(0, by, bz + 0.096)], 0.0065, "stick", sides=8)
    p.lathe(v(0, by, bz + 0.028), Z, [(0.0, 0.0), (0.0, 0.033), (0.008, 0.035), (0.016, 0.028), (0.040, 0.022),
                                      (0.052, 0.012), (0.056, 0.0)], 20, "gold")
    p.ball(v(0, by, bz + 0.024), 0.008, "red", seg=8, rings=5)
    p.tube([v(0, by, bz + 0.078), v(0, by, bz + 0.096)], 0.004, "gold", sides=6, caps=1)

    # whistle
    wy = 0.072
    p.tube([v(0, wy, top0 - 0.008), v(0, wy, top0 + 0.062)], 0.0085, "gold", sides=8)
    p.disc(v(0, wy, top0 + 0.082), Z, 0.0175, 0.044, "gold", seg=14, bevel=0.007, rings=0)
    p.ball(v(0, wy, top0 + 0.110), 0.009, "red", seg=8, rings=5)
    whistle = (0.0, wy, top0 + 0.120)

    # candy-stick hand rails
    for s in (-1, 1):
        a = math.radians(14)
        x, z = s * math.cos(a) * 0.148, zb + math.sin(a) * 0.148
        p.tube([v(x, -0.355 + 0.0785 * i, z) for i in range(7)], 0.0068, "stick", sides=8)
        for yy in (-0.335, -0.13, 0.095):
            p.tube([v(s * math.cos(a) * 0.112, yy, zb + math.sin(a) * 0.112), v(x, yy, z)], 0.0045, "gold", sides=6,
                   caps=1)

    # peppermint cylinders
    for s in (-1, 1):
        p.disc(v(s * 0.128, -0.160, 0.108), BACK, 0.036, 0.056, "choc", "swirl", seg=20, bevel=0.010, rings=0)
        p.ring(v(s * 0.128, -0.160, 0.108), BACK, 0.035, 0.005, "cream", sides=6, seg=20)
        p.tube([v(s * 0.11, -0.160, 0.140), v(s * 0.122, -0.160, 0.120)], 0.012, "choc", sides=6, caps=1)

    # front beam and cowcatcher of candy sticks
    p.rbox(v(0, -0.412, 0.142), (0.282, 0.044, 0.060), 0.014, "biscuit", flat=(6, 1, 1), sides={"-y": "stamp_bar"},
           toast=0.018)
    bar = []
    for i in range(9):
        t = i / 8 * 2 - 1
        bar.append(v(t * 0.148, -0.486 + abs(t) * 0.050, 0.030))
    p.tube(bar, 0.0115, "choc", sides=8)
    for i in range(7):
        t = (i - 3) / 3
        p.tube([v(t * 0.105, -0.418, 0.128), v(t * 0.140, -0.485 + abs(t) * 0.048, 0.034)], 0.0100, "stick", sides=8)
    coupler(p, -LOCO_HALF, -1, reach=0.070)
    coupler(p, LOCO_HALF, 1, reach=0.055)

    cab(p)
    return p, {"funnel_top": funnel_top, "whistle": whistle}


def cab(p):
    y0, y1 = 0.130, 0.442
    hw = 0.158
    floor = 0.174
    sill, head, top = 0.335, 0.458, 0.505
    mid = (y0 + y1) / 2
    p.rbox(v(0, mid, floor + 0.006), (0.30, y1 - y0 + 0.012, 0.028), 0.008, "choc", flat=(3, 3, 1))
    for s in (-1, 1):
        x = s * (hw - 0.014)
        out = "+x" if s > 0 else "-x"
        p.rbox(v(x, mid, (floor + sill) / 2), (0.028, y1 - y0, sill - floor), 0.010, "wafer_edge", flat=(1, 4, 3),
               sides={out: "wafer"}, toast=0.016)
        for yy in (y0 + 0.028, y1 - 0.028):
            p.rbox(v(x, yy, (sill + head) / 2), (0.028, 0.056, head - sill + 0.012), 0.010, "biscuit", toast=0.016,
                   flat=(1, 1, 3))
        p.rbox(v(x, mid, (head + top) / 2), (0.030, y1 - y0, top - head), 0.011, "biscuit", flat=(1, 6, 1),
               sides={out: "stamp_bar"}, toast=0.016)
        # piped icing around the window
        a, b = y0 + 0.056, y1 - 0.056
        xo = s * (hw + 0.001)
        p.tube([v(xo, a, sill), v(xo, mid, sill - 0.002), v(xo, b, sill), v(xo, b, head - 0.012),
                v(xo, b - 0.012, head), v(xo, mid, head + 0.002), v(xo, a + 0.012, head), v(xo, a, head - 0.012)],
               0.0078, "icing", sides=8, closed=True)
        # little heart sweets under the window
        for k, yy in enumerate((mid - 0.075, mid, mid + 0.075)):
            p.gumdrop(v(s * (hw - 0.001), yy, 0.255), 0.022, 0.018,
                      ("gum_red", "gum_yellow", "gum_green")[k], axis=(s, 0, 0), seg=12)
    # front wall with two round windows, open back
    p.rbox(v(0, y0 + 0.012, (floor + top) / 2), (2 * hw - 0.046, 0.026, top - floor), 0.009, "biscuit",
           flat=(5, 1, 6), sides={"-y": "stamp_cracker"}, toast=0.016)
    for s in (-1, 1):
        c = v(s * 0.093, y0 - 0.002, 0.443)
        p.disc(c, FRONT, 0.029, 0.012, "choc", seg=20, bevel=0.004, rings=0)
        p.ring(c + v(0, -0.006, 0), FRONT, 0.030, 0.0065, "icing", sides=8, seg=22)
    p.rbox(v(0, y1 - 0.012, (floor + sill - 0.04) / 2 + 0.0), (2 * hw - 0.046, 0.026, sill - 0.04 - floor), 0.009,
           "wafer_edge", flat=(4, 1, 2), sides={"+y": "wafer"}, toast=0.014)
    # arched wafer roof under poured sugar icing
    arch = 0.045
    start = len(p.verts)
    p.rbox(v(0, mid, top + 0.010), (0.350, y1 - y0 + 0.062, 0.028), 0.011, "wafer_edge", flat=(8, 4, 1), toast=0.018)
    for i in range(start, len(p.verts)):
        x = p.verts[i][0]
        p.verts[i][2] += arch * max(0.0, 1 - (x / 0.175) ** 2)
    hx, hy = 0.172, (y1 - y0) / 2 + 0.029
    p.icing(v(0, mid, top + 0.022), (hx, hy), 0.014, 0.0, 0.080, "icing", drips=17, samples=132, arch=arch,
            lip=0.0135, crown=0.014)
    roof = lambda x, y: top + 0.022 + arch * max(0.0, 1 - (x / hx) ** 2) + 0.022
    sprinkles(p, 26, (0, mid), (hx - 0.035, hy - 0.035), roof)
    cream(p, (0, mid - 0.01, roof(0, 0) - 0.008), 0.050, 0.058)
    cherry(p, (0.0, mid - 0.01, roof(0, 0) + 0.060), 0.023)


def rods():
    """Coupling rods; origin in the middle driver's axle, geometry one crank radius below it."""
    out = []
    for s, name in ((1, "rod_l"), (-1, "rod_r")):
        p = Part(name, 5)
        x = s * (WHEEL_X + 0.030)
        z = -CRANK
        p.rbox(v(x, 0, z), (0.010, 0.360 + 0.022, 0.019), 0.0045, "red", flat=(1, 6, 1))
        for yy in DRIVER_Y:
            p.disc(v(x + s * 0.002, yy - DRIVER_Y[1], z), X, 0.0175, 0.014, "gold", seg=14, bevel=0.005, rings=0)
        out.append(p)
    return out


DRIVER_Y = (-0.040, 0.140, 0.320)
PONY_Y = -0.262


# ---------------------------------------------------------------------- wagons
def chassis(p):
    p.rbox(v(0, 0, 0.128), (0.208, 0.545, 0.044), 0.014, "choc")
    for s in (-1, 1):
        for yy in (-0.165, 0.165):
            p.rbox(v(s * 0.108, yy, 0.098), (0.016, 0.040, 0.030), 0.006, "choc", arc=1)
        # caramel leaf spring between the wheels
        p.tube([v(s * 0.122, -0.085 + 0.034 * i, 0.108 - 0.022 * math.sin(math.pi * i / 5)) for i in range(6)], 0.008,
               "caramel", sides=6)
    coupler(p, -WAGON_HALF, -1, z=0.140, reach=0.055)
    coupler(p, WAGON_HALF, 1, z=0.140, reach=0.055)


def posts(p, hx, hy, z0, z1, finial):
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.tube([v(sx * hx, sy * hy, z0), v(sx * hx, sy * hy, (z0 + z1) / 2), v(sx * hx, sy * hy, z1)], 0.017,
                   "stick", sides=10)
            p.ball(v(sx * hx, sy * hy, z1 + 0.026), 0.022, finial, seg=12, rings=8)


def heap(p, hx, hy, z, items, rows):
    """Sweets piled in an open wagon."""
    rng = p.rng
    for layer, (count_x, count_y, lift, shrink) in enumerate(rows):
        for i in range(count_x):
            for j in range(count_y):
                x = (i + 0.5) / count_x * 2 - 1
                y = (j + 0.5) / count_y * 2 - 1
                pos = v(x * hx * shrink + rng.uniform(-0.012, 0.012), y * hy * shrink + rng.uniform(-0.012, 0.012),
                        z + lift + rng.uniform(-0.008, 0.010))
                tilt = v(x * 0.45 + rng.uniform(-0.3, 0.3), y * 0.3 + rng.uniform(-0.3, 0.3), 1.0)
                items[(i * 3 + j * 2 + layer) % len(items)](p, pos, tilt, rng)


def g_drop(colour, r=0.043):
    def make(p, pos, tilt, rng):
        k = rng.uniform(0.9, 1.1)
        p.gumdrop(pos, r * k, r * 1.35 * k, colour, axis=tilt, seg=14)
    return make


def g_ball(mat, r=0.033):
    def make(p, pos, tilt, rng):
        p.ball(pos + v(0, 0, r * 0.6), r * rng.uniform(0.9, 1.1), mat, seg=12, rings=8, axis=tilt)
    return make


def g_mallow(mat):
    def make(p, pos, tilt, rng):
        p.disc(pos + v(0, 0, 0.024), tilt, 0.033, 0.052, mat, seg=14, bevel=0.016, rings=0)
    return make


def g_choc(p, pos, tilt, rng):
    m = rot("Z", rng.uniform(-35, 35)) @ rot("Y", rng.uniform(-18, 18)) @ rot("X", rng.uniform(-18, 18))
    p.rbox(pos + v(0, 0, 0.022), (0.074, 0.074, 0.034), 0.009, "choc", m=m, sides={"+z": "stamp_choc"})


def g_swirl(p, pos, tilt, rng):
    top = pos + v(tilt[0] * 0.05, tilt[1] * 0.05, 0.105)
    p.tube([pos, top], 0.0072, "stick", sides=8)
    p.disc(top + v(0, 0, 0.030), (0.45, -0.9, 0.1), 0.047, 0.022, "red", "swirl", seg=24, bevel=0.009, rings=0)


def wagon_a():
    """Open wagon of petit-beurre biscuits full of sugared gumdrops."""
    p = Part("wagon_a", 21)
    chassis(p)
    z0, z1 = 0.148, 0.305
    zc, h = (z0 + z1) / 2, z1 - z0
    for s in (-1, 1):
        side = "+x" if s > 0 else "-x"
        for yy in (-0.129, 0.129):
            p.rbox(v(s * 0.140, yy, zc), (0.032, 0.250, h), 0.012, "biscuit", flat=(1, 3, 2),
                   sides={side: "stamp_cracker"}, toast=0.024, wobble=0.0012)
        end = "+y" if s > 0 else "-y"
        p.rbox(v(0, s * 0.256, zc), (0.262, 0.032, h), 0.012, "biscuit", flat=(3, 1, 2), sides={end: "stamp_cracker"},
               toast=0.024, wobble=0.0012)
    posts(p, 0.141, 0.258, z0 - 0.01, z1 + 0.008, "gum_red")
    p.icing(v(0, 0, z1 - 0.004), (0.154, 0.270), 0.020, 0.0, 0.066, "icing", drips=22, samples=150, lip=0.0125,
            rim=0.036)
    p.rbox(v(0, 0, 0.215), (0.25, 0.49, 0.13), 0.02, "choc", flat=(2, 3, 1))
    drops = [g_drop("gum_red"), g_drop("gum_yellow"), g_drop("gum_green"), g_drop("gum_orange"), g_drop("gum_pink")]
    heap(p, 0.108, 0.225, 0.272, drops, [(3, 6, 0.0, 1.0)])
    heap(p, 0.075, 0.180, 0.272, drops[1:] + drops[:1], [(2, 4, 0.052, 0.95)])
    return p


def wagon_b():
    """Waffle wagon with chocolate, marshmallows, lollipops and cherries."""
    p = Part("wagon_b", 33)
    chassis(p)
    z0, z1 = 0.148, 0.285
    zc, h = (z0 + z1) / 2, z1 - z0
    for s in (-1, 1):
        side = "+x" if s > 0 else "-x"
        p.rbox(v(s * 0.138, 0, zc), (0.034, 0.515, h), 0.012, "wafer_edge", flat=(1, 2, 1), sides={side: "wafer"},
               toast=0.022)
        end = "+y" if s > 0 else "-y"
        p.rbox(v(0, s * 0.252, zc), (0.270, 0.034, h), 0.012, "wafer_edge", flat=(1, 1, 1), sides={end: "wafer"},
               toast=0.022)
        # chocolate rim and caramel base strip
        p.rbox(v(s * 0.139, 0, z1 + 0.004), (0.046, 0.545, 0.026), 0.012, "choc", flat=(1, 1, 1), arc=1)
        p.rbox(v(0, s * 0.254, z1 + 0.004), (0.250, 0.046, 0.026), 0.012, "choc", arc=1)
        p.tube([v(s * 0.158, -0.25 + 0.05 * i, z0 + 0.008) for i in range(11)], 0.0085, "caramel", sides=8)
        # chocolate poured over the rim
        for yy, length in ((-0.19, 0.045), (-0.085, 0.022), (0.035, 0.058), (0.13, 0.028), (0.21, 0.040)):
            p.tube([v(s * 0.157, yy, z1 + 0.006), v(s * 0.158, yy, z1 - length * 0.5), v(s * 0.158, yy, z1 - length)],
                   [0.011, 0.0085, 0.0115], "choc", sides=8)
    p.rbox(v(0, 0, 0.205), (0.24, 0.48, 0.11), 0.02, "choc", flat=(2, 3, 1))
    items = [g_choc, g_mallow("cream"), g_ball("gum_orange"), g_choc, g_mallow("marsh_pink"), g_ball("gum_green")]
    heap(p, 0.102, 0.215, 0.258, items, [(3, 5, 0.0, 1.0)])
    for x, y, lean in ((-0.035, -0.135, -0.25), (0.045, 0.045, 0.22), (-0.040, 0.185, -0.12)):
        g_swirl(p, v(x, y, 0.29), v(lean, 0.05, 1), p.rng)
    for x, y in ((0.055, -0.075), (-0.050, 0.060), (0.030, 0.150), (-0.015, -0.020)):
        cherry(p, (x, y, 0.345), 0.027)
    return p


def wagon_c():
    """Closed biscuit van with a poured icing roof, cream dollops and cherries."""
    p = Part("wagon_c", 45)
    chassis(p)
    z0, z1 = 0.148, 0.352
    zc, h = (z0 + z1) / 2, z1 - z0
    p.rbox(v(0, 0, zc), (0.300, 0.530, h), 0.022, "biscuit", flat=(2, 4, 2), arc=2,
           sides={"+x": "stamp_van", "-x": "stamp_van", "+y": "stamp_cracker", "-y": "stamp_cracker"}, toast=0.026)
    for s in (-1, 1):
        for yy in (-0.135, 0.0, 0.135):
            c = v(s * 0.149, yy, 0.230)
            p.disc(c, (s, 0, 0), 0.036, 0.012, "choc", seg=20, bevel=0.004, rings=0)
            p.ring(c + v(s * 0.006, 0, 0), (s, 0, 0), 0.037, 0.0072, "icing", sides=8, seg=22)
            p.tube([c + v(s * 0.0095, -0.032, 0), c + v(s * 0.0095, 0.032, 0)], 0.0042, "wafer_edge", sides=5, caps=1)
            p.tube([c + v(s * 0.0095, 0, -0.032), c + v(s * 0.0095, 0, 0.032)], 0.0042, "wafer_edge", sides=5, caps=1)
        p.tube([v(s * 0.152, -0.245 + 0.049 * i, z0 + 0.010) for i in range(11)],
               [0.009 + 0.0022 * (i % 2) for i in range(11)], "caramel", sides=8)
    p.icing(v(0, 0, z1 - 0.006), (0.156, 0.271), 0.045, 0.0, 0.074, "icing", drips=26, samples=176, lip=0.0145,
            crown=0.030)

    def roof(x, y):
        return z1 - 0.006 + 0.030 * max(0.0, 1 - max(abs(x) / 0.156, abs(y) / 0.271) ** 2) + 0.009

    sprinkles(p, 48, (0, 0), (0.125, 0.235), roof)
    for yy, r in ((-0.155, 0.056), (0.0, 0.066), (0.155, 0.056)):
        cream(p, (0, yy, roof(0, yy) - 0.008), r, r * 1.15)
        cherry(p, (0.0, yy, roof(0, yy) + r * 1.15 + 0.006), 0.024)
    return p


def build():
    """Return the vehicles: body, wheel placements, extra meshes and empties."""
    body, empties = loco()
    wheels = []
    n = 1
    for yy, kind in [(PONY_Y, "pony")] + [(y, "driver") for y in DRIVER_Y]:
        for side, s in (("l", 1), ("r", -1)):
            wheels.append(("wheel_%s%d" % (side, n), kind, s, (s * WHEEL_X, yy, RADIUS[kind])))
        n += 1
    vehicles = {"loco": {"body": body, "wheels": wheels, "empties": empties,
                         "rods": [(p, (0.0, DRIVER_Y[1], RADIUS["driver"])) for p in rods()]}}
    for name, make in (("wagon_a", wagon_a), ("wagon_b", wagon_b), ("wagon_c", wagon_c)):
        wheels = []
        for n, yy in enumerate((-0.165, 0.165), 1):
            for side, s in (("l", 1), ("r", -1)):
                wheels.append(("wheel_%s%d" % (side, n), "wagon", s, (s * WHEEL_X, yy, RADIUS["wagon"])))
        vehicles[name] = {"body": make(), "wheels": wheels, "empties": {}, "rods": []}
    return vehicles, {k: wheel(k) for k in RADIUS}
