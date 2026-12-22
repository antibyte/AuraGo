"""Gear train on a turned three-column stand, with hand crank and flyball governor (MIT).

Azimuths run in degrees from +X towards -Z. Every wheel is a multiple of the
driving wheel's speed, so one turn of that wheel closes the loop for all.
"""
from math import sin, cos, tau, radians
from geometry import Mesh
from solids import Solid, box, lathe, tube, tone
from gear_common import BRASS, BRASS_DARK, BRASS_LIGHT, COPPER, IRON_DARK, IRON_LIGHT, RED, RED_DARK, SILVER, STEEL, \
    rivet

MODULE = .03
TEETH = 24                                   # driving wheel
CAST, CAST_DARK, CAST_LIGHT, BED = '#34565c', '#243d42', '#477078', '#7a4f33'
UPPER, LOWER = (.735, .805), (.3, .37)       # the two gear levels
COLUMNS = (100, 227.5, 342.5)


def spot(azimuth, distance, y=0.0):
    a = radians(azimuth)
    return distance * cos(a), y, -distance * sin(a)


def mesh_phase(azimuth, teeth):
    """Phase that puts a gap of the partner where the driving wheel has a tooth."""
    share = (azimuth / (360 / TEETH)) % 1
    return azimuth + 180 - 360 / teeth * (.5 - share)


def gear(at, teeth, phase, paint, level, spokes=0, bore=.03):
    """Spur gear lying flat between the two heights of ``level``."""
    low, high = level
    r = teeth * MODULE / 2
    outer, root = r + MODULE * .9, r - MODULE * 1.1
    pitch, start = tau / teeth, radians(phase)
    inner = root - .05 if spokes else bore
    edge, flank = tone(paint, .72), tone(paint, .86)

    def point(a, radius, y):
        return at[0] + radius * cos(a), y, at[2] - radius * sin(a)
    verts, faces, paints = [], [], []
    for y in level:
        for k in range(teeth):
            c = start + k * pitch
            verts += [point(c - .29 * pitch, root, y), point(c - .13 * pitch, outer, y),
                      point(c + .13 * pitch, outer, y), point(c + .29 * pitch, root, y)]
        verts += [point(start + (2 * k - .5) * pitch, inner, y) for k in range(teeth // 2)]
    block = teeth * 4 + teeth // 2
    for k in range(teeth // 2):
        rim = [(8 * k + j) % (teeth * 4) for j in range(9)]
        i0, i1 = teeth * 4 + k, teeth * 4 + (k + 1) % (teeth // 2)
        ring = rim + [i1, i0]
        faces += [[v + block for v in ring], ring[::-1], [i1, i0, i0 + block, i1 + block]]
        paints += [paint, edge, edge]
        for j, (a, b) in enumerate(zip(rim, rim[1:])):
            faces.append([a, b, b + block, a + block])
            paints.append(tone(paint, 1.1) if j % 4 == 1 else flank)
    wheel = Solid(verts, faces, paints, 1)
    middle, thick = (low + high) / 2, high - low
    for k in range(spokes):
        arm = box((inner / 2 + .01, middle, 0), (inner - .005, thick * .55, .036), tone(paint, .9), material=1)
        wheel.add(arm.rotate(start + tau * k / spokes).move((at[0], 0, at[2])))
    if spokes:
        wheel.add(lathe([(.075, low - .004), (.075, high + .014), (.05, high + .026)], 10, [flank, paint],
                        center=(at[0], 0, at[2]), material=1))
    return wheel


def shaft(at, low, high, r=.026):
    return lathe([(r, low), (r, high), (r * .6, high + .012)], 6, [SILVER, SILVER], center=(at[0], 0, at[2]),
                 material=1)


def frame(g, bearings):
    """Cast base, three turned columns and the open spider that carries the upper bearings."""
    lathe([(.66, 0), (.7, .025), (.7, .065), (.665, .092), (.56, .092), (.545, .072), (0, .072)], 16,
          [CAST_DARK, CAST, CAST, CAST_LIGHT, CAST_DARK, BED], material=[1, 1, 1, 1, 1, 0]).into(g)
    for k in range(6):
        rivet(spot(40 + 60 * k, .612, .092), (0, 1, 0), .024, BRASS).into(g)
    for azimuth in COLUMNS:
        x, _, z = spot(azimuth, .555)
        lathe([(.062, .085), (.062, .118), (.036, .14), (.03, .17), (.038, .345), (.03, .52), (.036, .56),
               (.06, .582), (.06, .612)], 6,
              [BRASS, BRASS, BRASS_DARK, CAST, CAST, BRASS_DARK, BRASS, BRASS], center=(x, 0, z), material=1).into(g)
        lathe([(.044, .65), (.044, .678), (.022, .69), (.018, .705), (0, .722)], 6,
              [BRASS, BRASS, BRASS_LIGHT, BRASS_LIGHT], center=(x, 0, z), material=1).into(g)
        arm = box((.27, .634, 0), (.42, .04, .08), CAST, material=1)
        arm.rotate(radians(azimuth)).into(g)
    lathe([(.445, .608), (.445, .655), (.63, .655), (.645, .643), (.645, .62), (.63, .608)], 16,
          [CAST_DARK, CAST_LIGHT, CAST, CAST, CAST, CAST_DARK], material=1, closed=True).into(g)
    lathe([(.11, .602), (.11, .664), (.075, .69), (.05, .7)], 10, [CAST_LIGHT, BRASS, BRASS], material=1).into(g)
    lathe([(.11, .066), (.11, .1), (.07, .125), (.045, .13)], 10, [BRASS_DARK, BRASS, BRASS], material=1).into(g)
    for p, below in bearings:
        lathe([(.07, .65), (.07, .674), (.045, .694)], 6, [BRASS_DARK, BRASS], center=(p[0], 0, p[2]),
              material=1).into(g)
        if below:
            lathe([(.06, .068), (.06, .1), (.04, .12)], 6, [BRASS_DARK, BRASS], center=(p[0], 0, p[2]),
                  material=1).into(g)


def governor(at):
    """Two brass balls on hinged arms, lifting a collar as they spin."""
    x, _, z = at
    out = shaft(at, .8, .965, .015)
    out.add(lathe([(.03, .948), (.03, .972), (0, .988)], 6, [BRASS, BRASS_LIGHT], center=(x, 0, z), material=1))
    out.add(lathe([(.034, .838), (.034, .858), (.02, .87)], 6, [COPPER, COPPER], center=(x, 0, z), material=1))
    for s in (-1, 1):
        ball = (x + s * .1, .893, z)
        out.add(tube([(x + s * .012, .96, z), ball], .0085, IRON_LIGHT, sides=4, material=1))
        out.add(tube([ball, (x + s * .024, .852, z)], .0075, IRON_LIGHT, sides=4, material=1))
        out.add(lathe([(0, -.036), (.026, -.024), (.036, 0), (.026, .024), (0, .036)], 6,
                      [BRASS_DARK, BRASS, BRASS, BRASS_LIGHT], center=ball, material=1))
    return out


def crank(at, azimuth):
    """Iron arm with a red turned grip on top of the pinion."""
    x, _, z = at
    reach = spot(azimuth, .17)
    out = lathe([(.046, .8), (.046, .85), (.026, .866)], 8, [BRASS, BRASS], center=(x, 0, z), material=1)
    arm = box((.085, .838, 0), (.21, .024, .044), IRON_LIGHT, material=1, bevel=.006)
    out.add(arm.rotate(radians(azimuth)).move((x, 0, z)))
    out.add(lathe([(.013, .845), (.013, .872), (.03, .88), (.037, .915), (.026, .945), (0, .953)], 7,
                  [IRON_DARK, RED_DARK, RED, RED, RED], center=(x + reach[0], 0, z + reach[2]),
                  material=[1, 0, 0, 0, 0]))
    return out


def gear_mechanism(entry):
    g = Mesh(entry['id'])
    lay, drive, spin = 35, 165, 288
    a, d, b = spot(lay, 18 * MODULE), spot(drive, 18 * MODULE), spot(spin, 16 * MODULE)
    frame(g, ((a, True), (d, True), (b, False)))
    # The driving wheel and the steel wheel below it sit on one arbor.
    g.moving_part('wheel', (0, .8, 0), 'rotate', (0, 1, 0))
    shaft((0, 0, 0), .1, .85, .032).into(g)
    gear((0, 0, 0), TEETH, 0, BRASS, UPPER, spokes=6).into(g)
    gear((0, 0, 0), TEETH, 0, STEEL, LOWER, spokes=5).into(g)
    lathe([(.052, .826), (.052, .856), (.03, .874), (0, .88)], 8, [IRON_LIGHT, IRON_LIGHT, SILVER], material=1).into(g)
    # The shared clip gives every node one turn. Partners run faster, so each
    # node of a chain adds one more turn: two nodes give twice, three thrice.
    g.moving_part('shaft_a', (a[0], .8, a[2]), 'rotate', (0, -1, 0))
    shaft(a, .1, .84).into(g)
    g.moving_part('gear_a', (a[0], .8, a[2]), 'rotate', (0, -1, 0), 'shaft_a')
    for level in (UPPER, LOWER):
        gear(a, 12, mesh_phase(lay, 12), COPPER, level).into(g)
        lathe([(.058, level[0] - .012), (.058, level[1] + .014), (.034, level[1] + .024)], 6, [BRASS_DARK, BRASS],
              center=(a[0], 0, a[2]), material=1).into(g)
    g.moving_part('shaft_d', (d[0], .8, d[2]), 'rotate', (0, -1, 0))
    shaft(d, .1, .84).into(g)
    g.moving_part('gear_d', (d[0], .8, d[2]), 'rotate', (0, -1, 0), 'shaft_d')
    gear(d, 12, mesh_phase(drive, 12), COPPER, UPPER).into(g)
    crank(d, 205).into(g)
    g.moving_part('shaft_b', (b[0], .8, b[2]), 'rotate', (0, -1, 0))
    shaft(b, .66, .8, .022).into(g)
    g.moving_part('hub_b', (b[0], .8, b[2]), 'rotate', (0, -1, 0), 'shaft_b')
    lathe([(.04, .7), (.04, .726), (.03, .738)], 6, [IRON_DARK, IRON_DARK], center=(b[0], 0, b[2]), material=1).into(g)
    g.moving_part('gear_b', (b[0], .8, b[2]), 'rotate', (0, -1, 0), 'hub_b')
    gear(b, 8, mesh_phase(spin, 8), STEEL, UPPER).into(g)
    governor(b).into(g)
    g.part = 'body'
    return g


DESIGNS = {'gear-mechanism': gear_mechanism}
