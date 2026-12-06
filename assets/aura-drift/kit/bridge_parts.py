"""Aura Drift bridge parts: helpers shared by the eight spanning structures (MIT, AuraGo contributors).

Frame of every bridge: the base stands on y=0, the road runs along X underneath and the span runs
along Z. ``HALF`` is the model distance from the centre to the inner pier face; the runtime scales
Z so that this face stands ``AD.BRIDGE_MARGIN`` metres outside the road edge. Nothing hangs below
``SPRING`` between the piers, because every camera of the game drives under the deck.
"""

import math

from .shapes import extrude_z, loft, sphere, strut, transform, xf

HALF = 15.5      # centre to the inner pier face (model metres)
PIER = 5.0       # pier depth along the span
END = HALF + PIER
CLEAR = 13.5     # underside of the deck
SPRING = 12.2    # lowest point of any arch between the piers
DECK = 1.4       # deck thickness
TOP = CLEAR + DECK


def elevation(profile, x0, x1):
    """Extrude a bridge elevation drawn in the (z, y) plane along X from x0 to x1."""
    return transform(extrude_z(profile, -x1, -x0), xf(rot=(0, -90, 0)))


def block(x0, x1, z0, z1, y0, y1, gx=0.0, gz=0.0):
    """Pier-shaped block: the rectangle x0..x1, z0..z1 at y1, widened by gx / gz at y0."""
    ring = lambda ax, az, y: [(x0 - ax, y, z0 - az), (x1 + ax, y, z0 - az), (x1 + ax, y, z1 + az), (x0 - ax, y, z1 + az)]
    return loft([ring(gx, gz, y0), ring(0.0, 0.0, y1)])


def arch_wall(z0, z1, spring, crown, y_top, steps=12, open0=None, open1=None):
    """(z, y) elevation of the wall above an elliptical arch.

    The arch opens between open0 and open1 (default: the whole wall); outside the opening the
    underside stays flat at ``spring``, so the wall can sit on the piers.
    """
    a0, a1 = (z0, z1) if open0 is None else (open0, open1)
    pts = [(z0, spring)] if a0 > z0 else []
    for k in range(steps + 1):
        u = 2.0 * k / steps - 1.0
        pts.append((a0 + (a1 - a0) * k / steps, spring + (crown - spring) * math.sqrt(max(0.0, 1.0 - u * u))))
    if a1 < z1:
        pts.append((z1, spring))
    return pts + [(z1, y_top), (z0, y_top)]


def arcade(z0, z1, y0, spring, crown, y_top, count, pier=1.0, steps=6):
    """(z, y) elevation of a row of ``count`` arches on piers, from the base y0 up to y_top."""
    pitch = (z1 - z0) / count
    pts = []
    for i in range(count):
        a = z0 + pitch * i + pier / 2.0
        b = z0 + pitch * (i + 1) - pier / 2.0
        pts.append((a, y0))
        for k in range(steps + 1):
            u = 2.0 * k / steps - 1.0
            pts.append((a + (b - a) * k / steps, spring + (crown - spring) * math.sqrt(max(0.0, 1.0 - u * u))))
        pts.append((b, y0))
    pts.append((z1, y0))
    pts.append((z1, y_top))
    pts.append((z0, y_top))
    return pts


def piers(p, colour, depth=7.0, y1=CLEAR, plinth=None, cap=None, courses=0, course=None):
    """Two mirrored piers from the ground to y1, with an optional plinth, cap and stone courses."""
    for sign in (-1, 1):
        z0, z1 = sorted((sign * HALF, sign * END))
        zc = (z0 + z1) / 2.0
        p.add(block(-depth / 2.0, depth / 2.0, z0, z1, 0.0, y1), None, colour, grad=0.45)
        if plinth:
            p.add(block(-depth / 2.0 - 0.6, depth / 2.0 + 0.6, z0 - 0.6, z1 + 0.6, 0.0, 0.9), None, plinth, grad=0.3)
        if cap:
            p.add(block(-depth / 2.0 - 0.4, depth / 2.0 + 0.4, z0 - 0.35, z1 + 0.35, y1 - 0.55, y1), None, cap, grad=0.2)
        for k in range(courses):
            y = y1 * (k + 1) / (courses + 1)
            p.add(block(-depth / 2.0 - 0.07, depth / 2.0 + 0.07, z0 - 0.07, z1 + 0.07, y - 0.13, y + 0.13), None, course, grad=0.0)


def deck(p, colour, depth=8.0, over=0.6, y0=CLEAR, thick=DECK):
    """The slab that carries the walkway, from pier to pier."""
    p.add(block(-depth / 2.0, depth / 2.0, -END - over, END + over, y0, y0 + thick), None, colour, grad=0.2)


def railing(p, x, y, z0, z1, colour, post=1.2, gap=3.0, r=0.09):
    """Post-and-rail fence in the plane x, standing on y."""
    n = max(2, int(round((z1 - z0) / gap)))
    for k in range(n + 1):
        z = z0 + (z1 - z0) * k / n
        p.add(strut((x, y, z), (x, y + post, z), r, 4), None, colour, grad=0.1)
    for h, w in ((post, 1.25), (post * 0.5, 0.85)):
        p.add(strut((x, y + h, z0), (x, y + h, z1), r * w, 4), None, colour, grad=0.0)


def truss(p, x, y0, y1, z0, z1, panels, colour, r=0.16):
    """Warren truss in the plane x: bottom chord at y0, top chord at y1, zig-zag diagonals."""
    step = (z1 - z0) / panels
    for k in range(panels):
        za, zb = z0 + step * k, z0 + step * (k + 1)
        p.add(strut((x, y0, za), (x, y1, (za + zb) / 2.0), r, 4), None, colour, grad=0.1)
        p.add(strut((x, y1, (za + zb) / 2.0), (x, y0, zb), r, 4), None, colour, grad=0.1)
    p.add(strut((x, y0, z0), (x, y0, z1), r * 1.3, 4), None, colour, grad=0.0)
    p.add(strut((x, y1, z0 + step / 2.0), (x, y1, z1 - step / 2.0), r * 1.3, 4), None, colour, grad=0.0)
    return [z0 + step * (k + 0.5) for k in range(panels)]


def lamp(p, pos, mat="glow_warm", r=0.3):
    """Small emissive ball (lantern, beacon, warning light)."""
    p.add_flat(sphere(r, 6, 3), xf(pos), "#ffffff", mat)


def brace_ring(p, y, half_x, zc, half_z, colour, r=0.12):
    """Rectangular ring of four struts around a pier axis at height y."""
    for a, b in (((-half_x, y, zc - half_z), (half_x, y, zc - half_z)), ((half_x, y, zc - half_z), (half_x, y, zc + half_z)),
                 ((half_x, y, zc + half_z), (-half_x, y, zc + half_z)), ((-half_x, y, zc + half_z), (-half_x, y, zc - half_z))):
        p.add(strut(a, b, r, 4), None, colour, grad=0.0)
