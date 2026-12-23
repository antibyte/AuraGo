"""Design of the research ship and its probe (glTF coordinates, +Z is the bow)."""
import math

from ship_mesh import AXIS, ENGINE, HULL, Builder, Frame, add, mul, norm, sub

PI = math.pi
TAU = 2 * math.pi
D = math.radians

RING_Z = -1.2
PODS = [(0.50, 0.50), (-0.50, 0.50), (-0.50, -0.50), (0.50, -0.50)]
ENGINE_EXITS = [(x, y, -5.0) for x, y in PODS] + [(0.0, 0.0, -4.72)]
RING_BEACONS = [(2.535, D(a)) for a in (45, 135, 225, 315)]
HULL_BEACONS = [(0.0, 0.76, 2.50), (0.0, -0.24, 3.55), (0.945, 0.50, -3.55), (-0.945, 0.50, -3.55)]
SCANNER = (0.0, 0.0, 5.0)
PROBE_BAY = (0.0, -0.68, 0.06)
PROBE_HOME = (0.0, -0.83, 0.06)
DISH_JOINT = (0.0, 0.42, 3.45)


def polar(r, deg, z):
    return (r * math.cos(D(deg)), r * math.sin(D(deg)), z)


def run(z0, z1, r, strip="mech", step=0.4):
    """Cylinder profile split so that every piece fits its strip."""
    n = max(1, int(math.ceil((z1 - z0) / step)))
    return [(z0 + (z1 - z0) * i / n, r, strip) for i in range(n + 1)]


def closed(z0, z1, r, inner, strip="mech"):
    """Cylinder with end faces running down to radius `inner`."""
    return [(z0, inner, strip)] + run(z0, z1, r, strip) + [(z1, inner, strip)]


def collar(b, z, r, w=0.07, strip="metal", seg=32, frame=AXIS):
    h = w / 2
    b.lathe(frame, [(z - h, r - 0.05), (z - h, r - 0.004), (z - h + 0.012, r + 0.012), (z - 0.008, r + 0.012),
                    (z, r - 0.006), (z + 0.008, r + 0.012),
                    (z + h - 0.012, r + 0.012), (z + h, r - 0.004), (z + h, r - 0.05)], seg, strip)


def bolts(b, z, r, n, size=(0.024, 0.016, 0.03), strip="metal", off=0.0, frame=AXIS):
    for i in range(n):
        th = off + TAU * i / n
        f = Frame(frame.o, frame.d(-math.sin(th), math.cos(th), 0), frame.d(math.cos(th), math.sin(th), 0),
                  frame.ez)
        f = Frame(f.o, mul(f.ex, -1), f.ey, f.ez)
        b.box(frame.cyl(r, th, z), size, strip, ch=0.0, frame=f)


def radial(deg, z=0.0, frame=AXIS):
    """Frame whose ey points away from the axis at angle `deg` and ez along the axis."""
    c, s = math.cos(D(deg)), math.sin(D(deg))
    return Frame(frame.p(c * 0, s * 0, z), frame.d(s, -c, 0), frame.d(c, s, 0), frame.ez)


def rbox(b, r, deg, z, size, strip="plate", ch=0.006, frame=AXIS, fit=None):
    """Box sitting at radius r; size = (tangential, radial, axial)."""
    f = radial(deg, 0, frame)
    b.box(frame.p(r * math.cos(D(deg)), r * math.sin(D(deg)), z), size, strip, ch, f, along=f.ez, fit=fit)


def window_band(b, r, deg, z0, z1, width=0.11, frame=AXIS, frames=True, t=0.024):
    """A deck row: curved, framed strip of windows running along the hull."""
    half = width / (r + t) / 2
    b.plate(frame, r, D(deg) - half, D(deg) + half, z0, z1, t=t, b=0.006, strip="win", kth=2, fit=True)
    if frames:
        for side in (-1, 1):
            a = D(deg) + side * (half + 0.011 / r)
            b.tube([frame.cyl(r + t, a, z0 - 0.01), frame.cyl(r + t, a, z1 + 0.01)], 0.008, 4, "metal")
        for z in (z0 - 0.012, z1 + 0.012):
            rbox(b, r + t * 0.6, deg, z, (width + 0.045, 0.03, 0.022), "metal", 0.005, frame)


def module(b, z0, z1, r, n, rows, seg=32, off=0.0, frame=AXIS, t=0.015, skip=None, thj=0.25):
    """Pressure module: dark core, individual bevelled plates, stepped end collars."""
    b.lathe(frame, closed(z0, z1, r - 0.004, r * 0.45), seg, "mech")
    b.plating(frame, r, rows, n, th_off=off, gap=0.012, t=t, kth=2 if r > 0.42 else 1, skip=skip, thj=thj, b=0.005)
    collar(b, z0 + 0.03, r + 0.006, 0.07, seg=seg, frame=frame)
    collar(b, z1 - 0.03, r + 0.006, 0.07, seg=seg, frame=frame)
    bolts(b, z0 + 0.03, r + 0.022, n, off=off + PI / n, frame=frame)
    bolts(b, z1 - 0.03, r + 0.022, n, off=off + PI / n, frame=frame)


def gallery(b, r, deg, z0, z1, width):
    """Raised, framed promenade deck with tall glazing."""
    t = 0.030
    half = width / (r + t) / 2
    b.plate(AXIS, r, D(deg) - half, D(deg) + half, z0, z1, t=t, b=0.006, strip="glaz", kth=3, fit=True)
    for side in (-1, 1):
        a = D(deg) + side * (half + 0.016 / r)
        b.tube([AXIS.cyl(r + t, a, z0 - 0.02), AXIS.cyl(r + t, a, z1 + 0.02)], 0.014, 6, "plate")
    n = int((z1 - z0) / 0.13)
    for i in range(n + 1):
        z = z0 + (z1 - z0) * i / n
        rbox(b, r + t + 0.002, deg, z, (width + 0.03, 0.016, 0.018), "metal", 0.004)


def rcs_quad(b, r, deg, z, s=1.0):
    f = radial(deg)
    c = polar(r, deg, z)
    b.box(c, (0.075 * s, 0.045 * s, 0.085 * s), "plate", 0.008, f)
    top = add(c, mul(f.ey, 0.02 * s))
    for axis in (f.ex, mul(f.ex, -1), f.ez, mul(f.ez, -1)):
        nz = Frame.axis(add(top, mul(axis, 0.035 * s)), axis)
        b.lathe(nz, [(0, 0.012 * s), (0.032 * s, 0.022 * s), (0.032 * s, 0.015 * s), (0.008 * s, 0.006 * s),
                     (0.008 * s, 0.0)], 8, "metal")


def hatch(b, pos, direction, r=0.1, depth=0.09):
    """Docking port: stepped cylinder with petals, latches and a recessed hatch."""
    f = Frame.axis(pos, direction)
    b.lathe(f, [(-0.05, r * 1.25), (depth * 0.35, r * 1.25), (depth * 0.45, r * 1.1), (depth * 0.45, r),
                (depth, r), (depth + 0.012, r * 0.92), (depth + 0.012, r * 0.72), (depth - 0.03, r * 0.66),
                (depth - 0.03, r * 0.22), (depth - 0.012, r * 0.18), (depth - 0.012, 0.0)], 28, "metal")
    b.torus(f, depth * 0.72, r * 1.04, 0.01, 28, 6)
    b.torus(f, depth - 0.02, r * 0.45, 0.007, 20, 5)
    for i in range(3):
        a = TAU * i / 3 + 0.5
        side = radial(math.degrees(a), 0, f)
        c = f.cyl(r * 0.78, a, depth + 0.026)
        b.box(c, (0.035, 0.014, 0.05), "paint", 0.004,
              Frame(c, side.ex, f.ez, mul(side.ey, 1)))


def engine_pod(b, x, y, index):
    f = Frame((x, y, 0))
    out = 0 if x > 0 else 180
    up = 90 if y > 0 else 270
    # bell: outer skin, then the inner surface running back out to the lip
    b.lathe(f, [(-4.55, 0.215), (-4.70, 0.262), (-4.84, 0.305), (-4.935, 0.338), (-4.945, 0.358),
                (-4.99, 0.362), (-5.0, 0.35), (-5.0, 0.318), (-4.985, 0.308)], 28, "metal")
    b.glow_bell(f, [(-4.985, 0.308), (-4.90, 0.281), (-4.85, 0.262), (-4.79, 0.235)], 28)
    # throat: a broad glowing disc and ring set shallow enough to be seen from the side
    for r0, r1, mat in ((0.235, 0.205, HULL), (0.205, 0.158, ENGINE), (0.158, 0.128, HULL), (0.128, 0.0, ENGINE)):
        b.lathe(f, [(-4.79, r1), (-4.79, r0)], 32, "metal", mat=mat)
    b.lathe(f, [(-4.86, 0.0), (-4.835, 0.012), (-4.79, 0.022)], 8, "metal")
    for z, rr, tube in ((-4.92, 0.272, 0.010), (-4.855, 0.246, 0.008)):
        b.torus(f, z, rr, tube, 28, 4)
    for i in range(3):
        a = TAU * i / 3 + 0.3
        b.tube([f.cyl(0.015, a, -4.825), f.cyl(0.232, a, -4.825)], 0.0045, 4)
    for z, rr in ((-4.90, 0.338), (-4.79, 0.295), (-4.67, 0.262)):
        b.torus(f, z, rr, 0.014, 36, 5)
    for i in range(10):
        a = TAU * i / 10
        b.tube([f.cyl(0.345, a, -4.50), f.cyl(0.318, a + 0.12, -4.83)], 0.011, 5)
        b.tube([f.cyl(0.362, a + 0.12, -4.50), f.cyl(0.325, a + 0.04, -4.76)], 0.006, 4)
    # stacked heat rings behind the nozzle
    profile = [(-4.55, 0.2), (-4.55, 0.33)]
    for z0, rr in ((-4.54, 0.385), (-4.42, 0.40), (-4.30, 0.405), (-4.18, 0.415)):
        profile += [(z0, 0.33), (z0 + 0.016, rr), (z0 + 0.076, rr), (z0 + 0.092, 0.33)]
    profile += [(-4.06, 0.33), (-4.06, 0.2)]
    b.lathe(f, profile, 28, "metal")
    bolts(b, -4.37, 0.405, 18, (0.03, 0.02, 0.07), frame=f)
    bolts(b, -4.13, 0.418, 20, (0.03, 0.02, 0.05), frame=f, off=0.15)
    # plated casing
    b.lathe(f, closed(-4.07, -3.06, 0.404, 0.2), 32, "mech")
    b.plating(f, 0.41, [-4.06, -3.80, -3.52, -3.30, -3.07], 10, th_off=D(9), gap=0.011, t=0.016, kth=2,
              thj=0.2, stagger=False)
    collar(b, -3.79, 0.424, 0.035, "metal", seg=28, frame=f)
    collar(b, -3.06, 0.418, 0.08, seg=28, frame=f)
    collar(b, -4.05, 0.420, 0.06, "metal", seg=28, frame=f)
    # windowed fairing on the outboard flank
    deg = out + (24 if (x > 0) == (y > 0) else -24)
    rbox(b, 0.43, deg, -3.52, (0.19, 0.055, 0.70), "metal", 0.02, f)
    rbox(b, 0.461, deg, -3.52, (0.125, 0.01, 0.58), "win", 0.002, f, fit=True)
    # spine of conduits and a service box on the top (or bottom) of the casing
    for da in (-22, -13, 13, 22):
        b.tube([f.cyl(0.405, D(up + da), -4.06), f.cyl(0.442, D(up + da), -3.99), f.cyl(0.442, D(up + da), -3.14),
                f.cyl(0.40, D(up + da), -3.05)], 0.011, 6)
    for z in (-3.86, -3.55, -3.25):
        rbox(b, 0.44, up, z, (0.14, 0.035, 0.11), "mech", 0.008, f)
        rbox(b, 0.462, up, z, (0.07, 0.015, 0.07), "plate", 0.005, f)
    rcs_quad_at = f.p(0.455 * math.cos(D(up - 45 if x > 0 else up + 45)),
                      0.455 * math.sin(D(up - 45 if x > 0 else up + 45)), -3.17)
    ang = up - 45 if (x > 0) == (y > 0) else up + 45
    rcs_quad_at = f.p(0.44 * math.cos(D(ang)), 0.44 * math.sin(D(ang)), -3.19)
    side = radial(ang, 0, f)
    b.box(rcs_quad_at, (0.08, 0.05, 0.09), "plate", 0.01, side)
    for axis in (side.ex, mul(side.ex, -1), side.ey):
        nz = Frame.axis(add(rcs_quad_at, mul(axis, 0.035)), axis)
        b.lathe(nz, [(0, 0.012), (0.035, 0.024), (0.035, 0.016), (0.01, 0.006), (0.01, 0.0)], 8, "metal")
    # forward fairing
    b.lathe(f, [(-3.03, 0.39), (-2.97, 0.385), (-2.82, 0.31), (-2.81, 0.295)], 28, "plate")
    b.lathe(f, [(-2.81, 0.295), (-2.79, 0.27), (-2.75, 0.27), (-2.73, 0.29)], 28, "metal")
    b.lathe(f, [(-2.73, 0.29), (-2.71, 0.285), (-2.62, 0.20), (-2.60, 0.17)], 28, "plate")
    b.lathe(f, [(-2.60, 0.17), (-2.60, 0.09), (-2.55, 0.08), (-2.55, 0.0)], 24, "metal")


def stern(b):
    for i, (x, y) in enumerate(PODS):
        engine_pod(b, x, y, i)
    # central reactor core with the fifth, small drive
    b.lathe(AXIS, closed(-4.42, -2.55, 0.235, 0.12), 32, "mech")
    for z in (-4.36, -4.05, -3.66, -3.28, -2.92):
        collar(b, z, 0.25, 0.09, seg=32)
    b.lathe(AXIS, [(-4.42, 0.12), (-4.55, 0.135), (-4.68, 0.17), (-4.72, 0.185), (-4.72, 0.155),
                   (-4.70, 0.15)], 32, "metal")
    b.glow_bell(AXIS, [(-4.70, 0.15), (-4.65, 0.135)], 28)
    b.lathe(AXIS, [(-4.65, 0.0), (-4.65, 0.135)], 28, "metal", mat=ENGINE)
    b.torus(AXIS, -4.69, 0.085, 0.007, 24, 4)
    # thrust frames tying the pods together
    for z in (-4.21, -3.33, -2.90):
        for i in range(4):
            (x0, y0), (x1, y1) = PODS[i], PODS[(i + 1) % 4]
            mid = ((x0 + x1) / 2, (y0 + y1) / 2, z)
            b.truss((x0 * 0.62 + mid[0] * 0.38, y0 * 0.62 + mid[1] * 0.38, z),
                    (x1 * 0.62 + mid[0] * 0.38, y1 * 0.62 + mid[1] * 0.38, z), 0.04, 4, 0.01, 0.006, (0, 0, 1))
            deg = math.degrees(math.atan2(y0, x0))
            rbox(b, 0.29, deg, z, (0.085, 0.16, 0.10), "plate", 0.015)
    for deg in (0, 90, 180, 270):
        for da, rr in ((-7, 0.29), (0, 0.31), (7, 0.29)):
            b.tube([polar(rr, deg + da, -4.3), polar(rr, deg + da, -2.62)], 0.02 if da == 0 else 0.012, 5)
        for z in (-4.0, -3.7, -3.1):
            rbox(b, 0.31, deg, z, (0.14, 0.05, 0.045), "metal", 0.008)


def tank(b, center_x, center_y, z0, z1, r, seg=16, straps=3):
    f = Frame((center_x, center_y, 0))
    cap = r * 0.7
    prof = [(z0, 0.0)]
    for i in range(1, 6):
        a = i / 5 * PI / 2
        prof.append((z0 + cap * (1 - math.cos(a)), r * math.sin(a)))
    prof += run(z0 + cap, z1 - cap, r, "plate", 0.3)[1:]
    for i in range(1, 6):
        a = (1 - i / 5) * PI / 2
        prof.append((z1 - cap * (1 - math.cos(a)), r * math.sin(a)))
    b.lathe(f, [(p[0], p[1]) for p in prof], seg, "plate")
    for i in range(straps):
        z = z0 + cap + (z1 - z0 - 2 * cap) * i / max(straps - 1, 1)
        collar(b, z, r - 0.004, 0.038, "metal", seg, f)


def tank_section(b):
    first = len(b.verts)
    b.lathe(AXIS, closed(-2.58, -1.46, 0.19, 0.1), 28, "mech")
    for z in (-2.52, -2.05, -1.55):
        collar(b, z, 0.22, 0.09, seg=32)
    for x in (-0.195, 0.195):
        for y in (-0.37, 0.37):
            tank(b, x, y, -2.56, -1.50, 0.165)
            for z in (-2.3, -1.76):
                b.strut((x * 0.4, y * 0.35, z), (x, y * 0.72, z), 0.016, 6)
    for sy in (-1, 1):
        b.truss((0, sy * 0.57, -2.55), (0, sy * 0.57, -1.48), 0.035, 7, 0.009, 0.0055)
        for z in (-2.5, -2.03, -1.55):
            rbox(b, 0.57, 90 * sy, z, (0.50, 0.035, 0.035), "metal", 0.008)
        b.tube([(0.07, sy * 0.24, -2.6), (0.05, sy * 0.54, -2.35), (0.05, sy * 0.54, -1.65),
                (0.09, sy * 0.24, -1.47)], 0.018, 7)
    # radiator wings
    for side in (-1, 1):
        for z0, z1 in ((-2.52, -2.20), (-2.18, -1.86), (-1.84, -1.52)):
            zc = (z0 + z1) / 2
            b.box((side * 0.96, 0, zc), (0.82, 0.014, z1 - z0 - 0.02), "radia", 0.003, along=(1, 0, 0), fit=True)
            b.tube([(side * 0.2, 0, zc), (side * 0.56, 0, zc)], 0.022, 6)
            for dz in (-0.09, -0.03, 0.03, 0.09):
                for sy in (-1, 1):
                    b.tube([(side * 0.55, sy * 0.011, zc + dz), (side * 1.37, sy * 0.011, zc + dz)], 0.0075, 4,
                           caps=False)
        for x in (0.53, 0.96, 1.385):
            b.tube([(side * x, 0, -2.54), (side * x, 0, -1.50)], 0.013 if x != 0.96 else 0.009, 6)
        for z in (-2.535, -1.505):
            b.tube([(side * 0.53, 0, z), (side * 1.385, 0, z)], 0.015, 6)
        b.strut((side * 0.2, 0.12, -2.05), (side * 1.0, 0.012, -2.05), 0.008, 5)
        b.strut((side * 0.2, -0.12, -2.05), (side * 1.0, -0.012, -2.05), 0.008, 5)
        b.box((side * 1.405, 0, -2.02), (0.05, 0.045, 1.07), "plate", 0.012)


    # fit the bay between the drives and the hub
    for i in range(first, len(b.verts)):
        x, y, z = b.verts[i]
        if z > -2.6:
            b.verts[i] = (x, y, -2.6 + (z + 2.6) * 0.82)


def hub_core(b):
    first = len(b.verts)
    b.lathe(AXIS, closed(-1.47, -0.52, 0.29, 0.1), 40, "mech")
    for z in (-1.43, -0.585):
        b.lathe(AXIS, [(z - 0.05, 0.25), (z - 0.05, 0.47), (z - 0.035, 0.50), (z + 0.035, 0.50),
                       (z + 0.05, 0.47), (z + 0.05, 0.25)], 56, "plate")
        bolts(b, z, 0.505, 24, (0.035, 0.022, 0.05))


    for i in range(first, len(b.verts)):
        x, y, z = b.verts[i]
        b.verts[i] = (x, y, z - 0.2)


def forward(b):
    # command module
    bay_skip = lambda k, i: i in (11, 12) and k in (2, 3)
    module(b, -0.73, 0.56, 0.47, 16, [-0.65, -0.45, -0.24, 0.05, 0.29, 0.48], seg=36, skip=bay_skip)
    for deg in (0, 180):
        gallery(b, 0.488, deg, -0.38, 0.40, 0.165)
    for deg in (-22, 22, 158, 202):
        window_band(b, 0.485, deg, -0.40, 0.42, 0.085)
    for deg in (48, 132):
        window_band(b, 0.485, deg, -0.22, 0.28, 0.10)
    # dorsal deck house
    b.box((0, 0.50, -0.02), (0.36, 0.09, 0.82), "plate", 0.03)
    b.box((0, 0.575, -0.10), (0.27, 0.07, 0.52), "plate", 0.025)
    b.box((0, 0.63, -0.18), (0.17, 0.05, 0.26), "plate", 0.018)
    for sx in (-1, 1):
        b.box((sx * 0.182, 0.505, -0.02), (0.006, 0.046, 0.72), "win", 0.001, fit=True)
        b.box((sx * 0.137, 0.580, -0.10), (0.006, 0.040, 0.44), "win", 0.001, fit=True)
    for z in (0.29, 0.34):
        b.box((0, 0.56, z), (0.22, 0.02, 0.03), "mech", 0.005)
    for x in (-0.1, 0.1):
        b.strut((x, 0.54, 0.2), (x, 0.68, 0.2), 0.006, 6)
        b.strut((x * 0.6, 0.64, -0.26), (x * 0.6, 0.76, -0.26), 0.004, 5)
    probe_bay(b)
    keel(b)
    # joint
    prof = [(0.55, 0.2), (0.55, 0.33)]
    for z in (0.57, 0.63, 0.69):
        prof += [(z, 0.27), (z + 0.006, 0.325), (z + 0.035, 0.325), (z + 0.041, 0.27)]
    prof += [(0.75, 0.33), (0.75, 0.2)]
    b.lathe(AXIS, prof, 40, "metal")
    for deg in range(0, 360, 45):
        b.tube([polar(0.34, deg, 0.52), polar(0.34, deg, 0.79)], 0.016, 6)
    # laboratory module
    module(b, 0.75, 1.55, 0.385, 14, [0.82, 1.02, 1.26, 1.48], off=D(6))
    for deg in (-4, 184):
        gallery(b, 0.402, deg, 0.90, 1.40, 0.13)
    for deg in (34, 146):
        window_band(b, 0.40, deg, 0.86, 1.44, 0.115)
    hatch(b, (-0.40, -0.14, 1.15), (-1, -0.36, 0), 0.085)
    hatch(b, (0.40, -0.14, 1.15), (1, -0.36, 0), 0.085)
    b.box((0, 0.40, 1.15), (0.20, 0.07, 0.56), "plate", 0.025)
    for z in (0.98, 1.10, 1.22, 1.34):
        b.box((0, 0.44, z), (0.13, 0.022, 0.07), "mech", 0.006)
    # open truss with spherical tanks
    b.lathe(AXIS, closed(1.54, 2.17, 0.12, 0.06), 24, "mech")
    for z in (1.62, 1.86, 2.09):
        collar(b, z, 0.14, 0.05, seg=24)
    b.truss((0, 0, 1.53), (0, 0, 2.18), 0.255, 3, 0.017, 0.009)
    for deg in (0, 90, 180, 270):
        for z in (1.70, 2.01):
            c = polar(0.235, deg, z)
            sph = Frame((c[0], c[1], 0))
            prof = [(z - 0.13 * math.cos(PI * i / 10), 0.13 * math.sin(PI * i / 10)) for i in range(11)]
            prof[0], prof[-1] = (z - 0.13, 0.0), (z + 0.13, 0.0)
            b.lathe(sph, prof, 16, "paint" if deg in (90, 270) else "plate", u_off=0.1 * deg / 90)
            b.torus(sph, z, 0.131, 0.008, 16, 4)
    # observatory module with the antenna tower
    module(b, 2.17, 3.02, 0.335, 12, [2.24, 2.46, 2.70, 2.95], seg=28, off=D(15))
    for deg in (-11, 191, 40, 140):
        window_band(b, 0.35, deg, 2.28, 2.90, 0.105)
    b.box((0, 0.38, 2.55), (0.22, 0.10, 0.52), "plate", 0.035)
    b.box((0, 0.46, 2.52), (0.15, 0.08, 0.30), "plate", 0.02)
    for sx in (-1, 1):
        b.box((sx * 0.077, 0.462, 2.52), (0.006, 0.040, 0.25), "win", 0.001, fit=True)
    b.box((0, 0.515, 2.50), (0.19, 0.03, 0.20), "metal", 0.01)
    for x, z, h in ((0.0, 2.50, 0.97), (0.065, 2.45, 0.82), (-0.065, 2.56, 0.78), (0.05, 2.58, 0.68)):
        b.strut((x, 0.52, z), (x, 0.52 + (h - 0.52) * 0.55, z), 0.010, 6)
        b.strut((x, 0.52 + (h - 0.52) * 0.55, z), (x, h, z), 0.0045, 5)
    b.strut((-0.09, 0.78, 2.50), (0.09, 0.78, 2.50), 0.004, 4)
    b.strut((0, 0.86, 2.45), (0, 0.86, 2.55), 0.004, 4)
    b.box((0, -0.36, 2.60), (0.18, 0.08, 0.50), "mech", 0.025)
    for z in (2.45, 2.62, 2.79):
        tank(b, 0, -0.43, z - 0.06, z + 0.06, 0.045, 14, 2)


def bow(b):
    collar(b, 3.06, 0.36, 0.11, seg=44)
    bolts(b, 3.06, 0.378, 18, (0.035, 0.022, 0.08))
    module(b, 3.11, 3.72, 0.265, 10, [3.17, 3.36, 3.52, 3.66], seg=28, off=D(18))
    for deg in (-8, 188):
        window_band(b, 0.278, deg, 3.19, 3.64, 0.095)
    collar(b, 3.78, 0.285, 0.10, seg=40)
    collar(b, 3.78, 0.296, 0.03, "paint", seg=40)
    b.lathe(AXIS, closed(3.82, 3.90, 0.215, 0.1), 32, "mech")
    for deg in range(0, 360, 30):
        b.tube([polar(0.24, deg, 3.80), polar(0.215, deg, 3.94)], 0.012, 5)
    # tapering instrument section
    b.lathe(AXIS, [(3.90, 0.14), (3.90, 0.235), (3.915, 0.248), (4.10, 0.215), (4.11, 0.20)], 32, "plate")
    b.lathe(AXIS, [(4.11, 0.20), (4.115, 0.175), (4.155, 0.175), (4.16, 0.195)], 32, "metal")
    b.lathe(AXIS, [(4.16, 0.195), (4.17, 0.205), (4.38, 0.158), (4.39, 0.14)], 32, "plate")
    collar(b, 4.135, 0.19, 0.03, seg=36)
    for deg in (0, 180):
        window_band(b, 0.215, deg, 3.95, 4.07, 0.05, frames=False, t=0.016)
    for i in range(10):
        deg = 36 * i + 18
        b.tube([polar(0.226, deg, 3.93), polar(0.205, deg, 4.10), polar(0.172, deg, 4.13),
                polar(0.19, deg, 4.19), polar(0.155, deg, 4.37)], 0.006, 4)
    b.lathe(AXIS, closed(4.38, 4.66, 0.105, 0.05), 28, "mech")
    for z in (4.42, 4.52, 4.62):
        collar(b, z, 0.125, 0.045, seg=32)
    for deg in (45, 135, 225, 315):
        rbox(b, 0.135, deg, 4.50, (0.06, 0.055, 0.17), "plate", 0.012)
        b.strut(polar(0.15, deg, 4.55), polar(0.185, deg, 4.74), 0.008, 6)
        b.strut(polar(0.185, deg, 4.74), polar(0.185, deg, 4.90), 0.0035, 4)
    b.lathe(AXIS, [(4.66, 0.06), (4.66, 0.112), (4.68, 0.12), (4.76, 0.095), (4.77, 0.082)], 32, "plate")
    b.lathe(AXIS, [(4.77, 0.082), (4.775, 0.064), (4.80, 0.064), (4.81, 0.078), (4.84, 0.075),
                   (4.90, 0.045), (4.905, 0.028), (4.93, 0.028), (4.94, 0.014), (5.0, 0.005),
                   (5.0, 0.0)], 24, "metal")
    b.torus(AXIS, 4.875, 0.085, 0.006, 28, 5)
    for deg in (0, 120, 240):
        b.strut(polar(0.06, deg + 90, 4.84), polar(0.085, deg + 90, 4.875), 0.004, 4)


def lines(b):
    """Pipe runs, clamps, handrails and thrusters that tie the forward hull together."""
    stations = [(-0.50, 0.50), (0.50, 0.50), (0.60, 0.36), (0.72, 0.36), (0.80, 0.42), (1.50, 0.42),
                (1.60, 0.30), (2.10, 0.30), (2.22, 0.37), (2.96, 0.37), (3.06, 0.385), (3.16, 0.30),
                (3.66, 0.30), (3.78, 0.315), (3.90, 0.255)]
    for deg, rad, shift in ((68, 0.017, 0.004), (76, 0.010, -0.004), (112, 0.013, 0.0), (248, 0.021, 0.008),
                            (292, 0.012, 0.0), (228, 0.009, -0.004)):
        b.tube([polar(r + shift, deg, z) for z, r in stations], rad, 6)
    for z, r in ((-0.33, 0.50), (0.17, 0.50), (0.95, 0.42), (1.35, 0.42), (2.35, 0.37), (2.80, 0.37),
                 (3.30, 0.30)):
        for deg in (72, 112, 248, 292, 228):
            rbox(b, r - 0.004, deg, z, (0.075 if deg == 72 else 0.045, 0.045, 0.03), "metal", 0.006)
    for z0, z1, r in ((-0.44, 0.46, 0.49), (0.84, 1.46, 0.405), (2.26, 2.92, 0.355)):
        for deg in (92 - 33, 88 + 33, 270 - 40, 270 + 40):
            b.tube([polar(r + 0.045, deg, z0), polar(r + 0.045, deg, z1)], 0.0045, 4)
            n = int((z1 - z0) / 0.12)
            for i in range(n + 1):
                z = z0 + (z1 - z0) * i / n
                b.strut(polar(r - 0.005, deg, z), polar(r + 0.045, deg, z), 0.0035, 3)
    for deg in (45, 135, 225, 315):
        rcs_quad(b, 0.41, deg, 3.06, 0.9)
        rcs_quad(b, 0.52, deg, -0.50, 0.9)


def keel(b):
    """Ventral girder with tanks and equipment under the forward modules."""
    b.truss((0, -0.50, 0.50), (0, -0.50, 2.20), 0.055, 11, 0.009, 0.0055)
    for z in (0.66, 1.66, 2.05):
        b.box((0, -0.34, z), (0.10, 0.24, 0.07), "plate", 0.014)
    for sx in (-1, 1):
        tank(b, sx * 0.105, -0.50, 0.80, 1.45, 0.052, 12, 3)
        b.tube([(sx * 0.07, -0.565, 0.50), (sx * 0.07, -0.565, 2.20), (sx * 0.05, -0.40, 2.34)], 0.012, 5)
    for z, sx in ((1.70, 0.30), (1.90, 0.22), (2.08, 0.16)):
        b.box((0, -0.585, z), (0.13, 0.055, sx * 0.45), "mech", 0.012)
    b.box((0, -0.575, 1.12), (0.09, 0.03, 0.62), "plate", 0.01)


def probe_bay(b):
    """Open launch bay slung under the command module."""
    for sx in (-1, 1):
        b.box((sx * 0.225, -0.535, 0.06), (0.05, 0.19, 0.66), "plate", 0.016)
        b.box((sx * 0.196, -0.595, 0.06), (0.012, 0.022, 0.56), "paint", 0.003)
        b.box((sx * 0.197, -0.545, 0.06), (0.006, 0.032, 0.50), "win", 0.001, fit=True)
        b.box((sx * 0.303, -0.655, 0.06), (0.135, 0.018, 0.56), "plate", 0.006,
              Frame((0, 0, 0), norm((sx * 1.0, 0.55, 0)) if sx > 0 else norm((1.0, -0.55, 0)),
                    norm((-0.55, 1.0, 0)) if sx > 0 else norm((0.55, 1.0, 0)), (0, 0, 1)), along=(0, 0, 1))
        for z in (-0.16, 0.06, 0.28):
            b.strut((sx * 0.245, -0.615, z), (sx * 0.32, -0.66, z), 0.008, 5)
    for z in (-0.30, 0.42):
        b.box((0, -0.53, z), (0.50, 0.18, 0.06), "plate", 0.016)
    b.box((0, -0.475, 0.06), (0.40, 0.02, 0.68), "mech", 0.004)
    for z in (-0.18, 0.06, 0.30):
        b.box((0, -0.495, z), (0.38, 0.026, 0.028), "metal", 0.005)
    b.tube([(0, -0.51, -0.26), (0, -0.51, 0.38)], 0.012, 6)
    b.box((0, -0.53, 0.06), (0.06, 0.035, 0.09), "paint", 0.008)


# ------------------------------------------------------------------------ ring
def ring(seed=3):
    b = Builder("ring", (0, 0, RING_Z), seed)
    f = Frame((0, 0, RING_Z))
    body = [(-0.23, 2.42, "plate"), (-0.23, 2.486, "plate"), (-0.214, 2.50, "plate"), (-0.172, 2.50, "metal"),
            (-0.158, 2.466, "mech"), (0.158, 2.466, "metal"), (0.172, 2.50, "plate"), (0.214, 2.50, "plate"),
            (0.23, 2.486, "plate"), (0.23, 2.42, "metal"), (0.188, 2.412, "-glaz"), (0.188, 2.222, "metal"),
            (0.23, 2.214, "plate"), (0.23, 2.13, "plate"), (0.214, 2.114, "plate"), (0.13, 2.114, "metal"),
            (0.118, 2.138, "win2"), (-0.118, 2.138, "metal"), (-0.13, 2.114, "plate"), (-0.214, 2.114, "plate"),
            (-0.23, 2.13, "plate"), (-0.23, 2.214, "metal"), (-0.188, 2.222, "glaz"), (-0.188, 2.412, "metal"),
            (-0.23, 2.42, "plate")]
    # one lathe per glazing face keeps its texture scaled to the bay height
    for k in range(len(body) - 1):
        a, c = body[k], body[k + 1]
        st = a[2]
        glaz = st.endswith("glaz")
        b.lathe(f, [(a[0], a[1], st), (c[0], c[1])], 128, st, u_off=0.13 * k, fit=glaz or st == "win2")
    # outer rim: two rows of plates and a recessed porthole band between them
    b.plating(f, 2.468, [-0.160, -0.045], 72, gap=0.011, t=0.017, kth=2, thj=0.12)
    b.plating(f, 2.468, [0.045, 0.160], 72, th_off=D(2.5), gap=0.011, t=0.017, kth=2, thj=0.12)
    b.lathe(f, [(-0.034, 2.476), (0.034, 2.476)], 128, "win", fit=True)
    for z in (-0.04, 0.04):
        b.torus(f, z, 2.478, 0.008, 128, 3)
    for side in (-1, 1):
        z = 0.23 * side
        for i in range(60):
            b.face_plate(f, z, 2.430, 2.482, D(6 * i + 0.3), D(6 * i + 5.7), 0.008, 0.003, side, kth=1)
        for i in range(36):
            b.face_plate(f, z, 2.130, 2.205, D(10 * i + 0.25), D(10 * i + 9.75), 0.009, 0.003, side, kth=1)
        # window bay mullions, rails and the closed service bays
        for i in range(144):
            a = TAU * (i + 0.5) / 144
            frame = Frame((0, 0, RING_Z), (-math.sin(a), math.cos(a), 0), (math.cos(a), math.sin(a), 0), (0, 0, -1))
            frame = Frame(frame.o, (math.sin(a), -math.cos(a), 0), frame.ey, (0, 0, 1))
            wide = i % 6 == 0
            b.box(f.cyl(2.317, a, side * 0.212), (0.018 if wide else 0.0055, 0.198, 0.048 if wide else 0.038),
                  "plate" if wide else "metal", 0.0, frame, along=(math.cos(a), math.sin(a), 0))
        for rail in (2.285, 2.350):
            b.torus(f, side * 0.213, rail, 0.004, 128, 3)
        for s in range(24):
            if s % 6 != (1 if side > 0 else 4):
                continue
            a0 = TAU * s / 24 + D(1.2)
            for j in range(3):
                b.face_plate(f, side * 0.188, 2.235, 2.400, a0 + D(4.2 * j), a0 + D(4.2 * j + 3.9), 0.040, 0.006,
                             side, kth=2)
    # structural joints of the ring segments
    loop = [(-0.246, 2.112), (-0.246, 2.490), (-0.228, 2.510), (0.228, 2.510), (0.246, 2.490), (0.246, 2.112),
            (0.228, 2.094), (-0.228, 2.094), (-0.246, 2.112)]
    for i in range(12):
        a = TAU * i / 12
        b.sector(f, loop, a - D(1.15), a + D(1.15), 2, "plate")
        for side in (-1, 1):
            for r in (2.17, 2.32, 2.45):
                fr = Frame((0, 0, RING_Z), (math.sin(a), -math.cos(a), 0), (math.cos(a), math.sin(a), 0), (0, 0, 1))
                b.box(f.cyl(r, a, side * 0.252), (0.055, 0.075, 0.016), "metal", 0.004, fr)
    # conduits along the inner face
    for z, rr in ((-0.17, 0.014), (-0.142, 0.008), (0.175, 0.012)):
        b.torus(f, z, 2.096, rr, 128, 3)
    hub(b, f)
    for deg in range(30, 390, 60):
        spoke(b, f, deg)
    for r, a in RING_BEACONS:
        fr = Frame((0, 0, RING_Z), (math.sin(a), -math.cos(a), 0), (math.cos(a), math.sin(a), 0), (0, 0, 1))
        b.box(f.cyl(2.506, a, 0), (0.06, 0.03, 0.075), "metal", 0.008, fr)
        b.box(f.cyl(2.522, a, 0), (0.025, 0.018, 0.03), "paint", 0.006, fr)
    return b


def hub(b, f):
    """Rotating drum that carries the spokes."""
    loop = [(-0.34, 0.34, "metal"), (-0.34, 0.50, "metal"), (-0.32, 0.535, "metal"), (-0.24, 0.535, "metal"),
            (-0.23, 0.50, "plate"), (-0.14, 0.50, "metal"), (-0.13, 0.56, "plate"), (0.13, 0.56, "metal"),
            (0.14, 0.50, "plate"), (0.23, 0.50, "metal"), (0.24, 0.535, "metal"), (0.32, 0.535, "metal"),
            (0.34, 0.50, "metal"), (0.34, 0.34, "mech"), (-0.34, 0.34, "mech")]
    b.lathe(f, loop, 64, "plate")
    for z0, z1 in ((-0.228, -0.142), (0.142, 0.228)):
        b.plating(f, 0.498, [RING_Z * 0 + z0, z1], 24, gap=0.01, t=0.012, kth=1)
    for i in range(12):
        deg = 30 * i + 15
        window_band(b, 0.556, deg, -0.095, 0.095, 0.10, f, frames=False, t=0.016)
        rbox(b, 0.565, deg + 15, 0.0, (0.05, 0.035, 0.25), "metal", 0.008, f)
    for z in (-0.28, 0.28):
        bolts(b, z, 0.54, 36, (0.028, 0.018, 0.055), frame=f)


def spoke(b, f, deg):
    a = D(deg)
    out = (math.cos(a), math.sin(a), 0)
    tan = (-math.sin(a), math.cos(a), 0)
    p = lambda r, t=0.0, z=0.0: (out[0] * r + tan[0] * t, out[1] * r + tan[1] * t, RING_Z + z)
    b.truss(p(0.58), p(2.06), 0.082, 8, 0.016, 0.0085, (0, 0, 1))
    b.tube([p(0.55), p(2.10)], 0.036, 8, "plate")
    for r in (0.90, 1.24, 1.58, 1.92):
        fr = Frame.axis(p(r), out, (0, 0, 1))
        b.lathe(fr, [(-0.022, 0.030), (-0.018, 0.048), (0.018, 0.048), (0.022, 0.030)], 12, "metal")
    for t in (-0.048, 0.048):
        b.tube([p(0.58, t, -0.045), p(2.06, t, -0.045)], 0.007, 5)
    frame = Frame((0, 0, 0), (math.sin(a), -math.cos(a), 0), out, (0, 0, 1))
    b.box(p(0.62), (0.24, 0.13, 0.25), "plate", 0.035, frame)
    b.box(p(0.70), (0.17, 0.08, 0.19), "metal", 0.02, frame)
    b.box(p(2.05), (0.27, 0.11, 0.30), "plate", 0.035, frame)
    b.box(p(1.975), (0.19, 0.07, 0.22), "metal", 0.018, frame)
    # lift car with windows
    b.box(p(1.42, 0.0, -0.062), (0.085, 0.17, 0.05), "plate", 0.018, frame)
    b.box(p(1.42, 0.0, -0.089), (0.055, 0.11, 0.006), "win", 0.001, frame, along=out, fit=True)


# ------------------------------------------------------------------------ dish
def dish(seed=5):
    b = Builder("dish", DISH_JOINT, seed)
    j = DISH_JOINT
    axis = norm((0, 0.55, 0.83))
    f = Frame.axis(add(j, mul(axis, 0.075)), axis)
    radius, depth = 0.37, 0.115
    curve = lambda r: depth * (r / radius) ** 2
    front = [(curve(radius * i / 8) + 0.014, radius * i / 8) for i in range(8, -1, -1)]
    back = [(curve(radius * i / 8) - 0.004, radius * i / 8) for i in range(9)]
    b.lathe(f, front, 48, "clean", u_off=0.3)
    b.lathe(f, back, 48, "clean", u_off=0.6)
    b.lathe(f, [(depth - 0.004, radius), (depth - 0.002, radius + 0.012), (depth + 0.014, radius + 0.012),
                (depth + 0.014, radius)], 48, "metal")
    for i in range(12):
        a = TAU * i / 12
        b.tube([f.cyl(0.04, a, -0.03), f.cyl(radius * 0.55, a, curve(radius * 0.55) - 0.02),
                f.cyl(radius * 0.97, a, curve(radius * 0.97) - 0.01)], 0.006, 4)
    b.torus(f, curve(radius * 0.62) - 0.02, radius * 0.62, 0.006, 36, 4)
    b.torus(f, curve(radius * 0.62) + 0.018, radius * 0.62, 0.0045, 36, 4)
    for i in range(3):
        a = TAU * i / 3 + 0.4
        b.tube([f.cyl(radius * 0.94, a, curve(radius * 0.94) + 0.01), f.cyl(0.022, a, 0.235)], 0.0055, 5)
    b.lathe(f, [(0.20, 0.0), (0.205, 0.034), (0.245, 0.034), (0.262, 0.016), (0.262, 0.0)], 16, "metal")
    b.lathe(f, [(0.012, 0.055), (0.035, 0.035), (0.075, 0.012), (0.10, 0.012), (0.10, 0.0)], 16, "paint")
    b.lathe(f, [(-0.06, 0.0), (-0.06, 0.055), (-0.045, 0.07), (-0.004, 0.07), (0.0, 0.03)], 20, "metal")
    b.lathe(Frame.axis(j, (1, 0, 0)), [(-0.07, 0.0), (-0.07, 0.03), (0.07, 0.03), (0.07, 0.0)], 16, "metal")
    b.strut(j, add(j, mul(axis, 0.04)), 0.028, 10)
    return b


# ----------------------------------------------------------------------- probe
def probe(seed=9):
    b = Builder("probe", PROBE_HOME, seed, density=1900.0)
    ox, oy, oz = PROBE_HOME
    f = Frame(PROBE_HOME)
    q = lambda x, y, z: (ox + x, oy + y, oz + z)
    # hexagonal bus with foil bands and inset equipment panels
    b.lathe(f, [(-0.098, 0.0), (-0.098, 0.040), (-0.090, 0.048), (-0.048, 0.048), (-0.044, 0.044),
                (-0.038, 0.048), (0.050, 0.048), (0.058, 0.040), (0.058, 0.0)], 6, "plate")
    for z, st in ((-0.070, "paint"), (0.036, "paint")):
        b.lathe(f, [(z - 0.011, 0.047), (z - 0.009, 0.0505), (z + 0.009, 0.0505), (z + 0.011, 0.047)], 6, st)
    for i in range(6):
        deg = 60 * i + 30
        if deg in (90, 270):
            rbox(b, 0.043, deg, -0.002, (0.034, 0.008, 0.052), "mech", 0.0025, f)
            rbox(b, 0.047, deg, 0.008, (0.020, 0.006, 0.020), "plate", 0.0018, f)
        else:
            rbox(b, 0.043, deg, -0.002, (0.032, 0.007, 0.058), "plate", 0.0022, f)
    for i in range(6):
        a = TAU * i / 6
        b.tube([f.cyl(0.049, a, -0.088), f.cyl(0.049, a, 0.048)], 0.0024, 5)
    # engine
    b.lathe(f, [(-0.122, 0.020), (-0.112, 0.026), (-0.098, 0.028)], 24, "metal")
    b.lathe(f, [(-0.122, 0.020), (-0.150, 0.030), (-0.172, 0.036), (-0.175, 0.038), (-0.175, 0.033)], 24, "metal")
    b.lathe(f, [(-0.175, 0.033), (-0.160, 0.028), (-0.140, 0.020), (-0.128, 0.012)], 24, "metal")
    b.lathe(f, [(-0.128, 0.0), (-0.128, 0.012)], 24, "metal", mat=ENGINE)
    for z, r in ((-0.163, 0.035), (-0.146, 0.0295), (-0.118, 0.025)):
        b.torus(f, z, r, 0.0022, 24, 5)
    for i in range(4):
        a = TAU * i / 4 + PI / 4
        b.tube([f.cyl(0.036, a, -0.098), f.cyl(0.030, a, -0.148)], 0.0022, 5)
        c = f.cyl(0.040, a, -0.094)
        b.lathe(Frame.axis(c, (math.cos(a), math.sin(a), -0.6)),
                [(0, 0.004), (0.012, 0.009), (0.012, 0.006), (0.003, 0.0)], 8, "metal")
    # sensor head
    b.lathe(f, [(0.058, 0.026), (0.074, 0.026), (0.078, 0.038), (0.114, 0.038), (0.120, 0.032),
                (0.120, 0.027), (0.106, 0.024), (0.106, 0.0)], 24, "plate")
    b.torus(f, 0.080, 0.039, 0.0026, 24, 5)
    b.torus(f, 0.113, 0.039, 0.0026, 24, 5)
    b.lathe(f, [(0.106, 0.019), (0.118, 0.017), (0.123, 0.012), (0.126, 0.0)], 24, "metal")
    for dx, dy, r in ((0.028, 0.030, 0.011), (-0.030, 0.027, 0.008), (0.0, -0.040, 0.009)):
        g = Frame(q(dx, dy, 0))
        b.lathe(g, [(0.066, 0.0), (0.066, r), (0.120, r), (0.126, r * 1.2), (0.132, r * 1.2), (0.132, r * 0.8),
                    (0.124, r * 0.7), (0.124, 0.0)], 14, "metal")
    b.strut(q(-0.018, -0.020, 0.116), q(-0.018, -0.020, 0.160), 0.0022, 6)
    b.strut(q(-0.018, -0.020, 0.160), q(-0.018, -0.020, 0.175), 0.0010, 4)
    b.box(q(0.040, -0.012, 0.090), (0.016, 0.022, 0.034), "mech", 0.003)
    # high gain antenna on top
    b.strut(q(0, 0.046, -0.040), q(0, 0.074, -0.046), 0.004, 8)
    g = Frame.axis(q(0, 0.078, -0.047), (0, 0.8, 0.6))
    b.lathe(g, [(0.012, 0.034), (0.005, 0.024), (0.001, 0.012), (0.0, 0.0)], 20, "clean")
    b.lathe(g, [(-0.004, 0.0), (-0.003, 0.012), (0.001, 0.024), (0.010, 0.0355), (0.013, 0.0355), (0.012, 0.034)],
            20, "metal")
    b.strut(g.p(0, 0, 0), g.p(0, 0, 0.024), 0.0014, 4)
    b.torus(g, 0.024, 0.004, 0.0018, 10, 4)
    # solar fins with yokes and framed cells
    for side in (-1, 1):
        b.strut(q(side * 0.044, 0, -0.010), q(side * 0.074, 0, -0.010), 0.0042, 8)
        b.box(q(side * 0.052, 0, -0.010), (0.010, 0.020, 0.028), "paint", 0.003)
        for z in (-0.066, 0.046):
            b.strut(q(side * 0.064, 0, -0.010), q(side * 0.076, 0, z), 0.0022, 5)
        for k in range(3):
            x = side * (0.103 + 0.055 * k)
            b.box(q(x, 0, -0.010), (0.051, 0.0045, 0.116), "solar", 0.0012, along=(0, 0, 1), fit=True)
            for z in (-0.0695, 0.0495):
                b.box(q(x, 0, z), (0.053, 0.0075, 0.0045), "metal", 0.0012)
            b.box(q(x - side * 0.0265, 0, -0.010), (0.0035, 0.0075, 0.123), "metal", 0.001)
            b.box(q(x, 0.0032, -0.010), (0.0018, 0.0016, 0.115), "metal", 0.0004)
        b.box(q(side * 0.2405, 0, -0.010), (0.005, 0.009, 0.125), "plate", 0.0015)
    return b


TAPER = [(-0.75, 1.08), (0.5, 1.02), (1.5, 0.90), (2.2, 0.82), (3.0, 0.72), (3.8, 0.66), (5.0, 0.62)]


def taper(z):
    """Radial scale of the forward spine: a steady narrowing towards the bow."""
    if z <= TAPER[0][0]:
        return 1.0
    for (z0, s0), (z1, s1) in zip(TAPER, TAPER[1:]):
        if z <= z1:
            return s0 + (s1 - s0) * (z - z0) / (z1 - z0)
    return TAPER[-1][1]


def dish_mount(b):
    # dish mast and yoke
    b.lathe(Frame.axis((0, 0.15, 3.45), (0, 1, 0)), [(0, 0.06), (0.05, 0.06), (0.07, 0.045), (0.23, 0.036),
                                                     (0.24, 0.048), (0.27, 0.048), (0.27, 0.0)], 20, "metal")
    for sx in (-1, 1):
        b.strut((sx * 0.08, 0.17, 3.30), (sx * 0.02, 0.40, 3.45), 0.008, 5)


def build():
    hull = Builder("hull", (0, 0, 0), 11)
    stern(hull)
    tank_section(hull)
    hub_core(hull)
    first = len(hull.verts)
    forward(hull)
    bow(hull)
    lines(hull)
    for i in range(first, len(hull.verts)):
        x, y, z = hull.verts[i]
        k = taper(z)
        hull.verts[i] = (x * k, y * k, z)
    dish_mount(hull)
    return {"hull": hull, "ring": ring(), "dish": dish(), "probe": probe()}
