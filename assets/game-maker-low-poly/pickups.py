"""First-person pickups and attachments (MIT).

Metres, +Y up, +Z forward. Sizes, the ``mount``/``grip`` sockets and the
origin are the public contract; only the shapes are designed here.
"""
from math import pi, sin, cos, tau
from solids import Solid, box, extrude, lathe, loft, tube
from armory import (STEEL, STEEL2, SILVER, POLY, POLY2, BORE, RUBBER, TAN, TAN2, OLIVE, OLIVE2,
                    ORANGE, RED, BRASS, IVORY, CYAN, REDLIGHT, METAL, GLASS,
                    LIGHT, side, rail, band, scope)

WHITE, WHITE2 = '#e8e6de', '#c6c9c6'


def screw(at, axis, paint=SILVER, radius=.006, sign=1):
    """Screw head standing on a face; ``sign`` is the face direction."""
    head = lathe([(radius, -.003), (radius, .002), (radius * .55, .0038)], 6, paint, axis=axis, material=METAL)
    factors = [1, 1, 1]
    factors['XYZ'.index(axis)] = sign
    return head.scale(factors).move(at)


def knife(g):
    # Blade lies flat (thin in Y): clip point with a ground bevel on the edge side.
    y = .046
    outline = [(-.020, .030), (.020, .030), (.023, .060), (.027, .165), (.022, .214), (.004, .280),
               (-.009, .228), (-.021, .200), (-.022, .060)]
    spine = [(-.012, .040), (.009, .040), (.012, .160), (.008, .210), (.003, .245), (-.008, .214),
             (-.012, .180)]
    verts = [(x, y, z) for x, z in outline] + [(x, y + .0058, z) for x, z in spine] + \
            [(x, y - .0058, z) for x, z in spine]
    top = [9 + i for i in range(7)]
    bottom = [16 + i for i in range(7)]
    faces, paints = [], []
    links = [(0, 1, 1, 0), (1, 2, 2, 1), (2, 3, 2, None), (3, 4, 3, 2), (4, 5, 4, 3), (5, 6, 5, 4),
             (6, 7, 6, 5), (7, 8, 6, None), (8, 0, 0, 6)]
    for ring, flip in ((top, False), (bottom, True)):
        for a, b, i, j in links:
            face = [a, b, ring[i]] if j is None or i == j else [a, b, ring[i], ring[j]]
            faces.append(face[::-1] if flip else face)
            paints.append(SILVER if a in (1, 2, 3, 4) else STEEL2)
        faces.append(ring[::-1] if flip else ring)
        paints.append(STEEL)
    Solid(verts, faces, paints, METAL).recalc().into(g)
    # fuller
    for s in (-1, 1):
        extrude([(-.002, .060), (.003, .070), (.003, .155), (-.002, .175), (-.006, .150), (-.006, .075)],
                y + s * .0045, y + s * .0068, STEEL2, axis='Y', material=METAL).into(g)
    # guard, grip with finger grooves and pommel
    extrude([(-.048, .020), (-.030, .016), (.030, .016), (.048, .026), (.050, .040), (.038, .038),
             (.026, .031), (-.026, .031), (-.040, .034), (-.050, .032)], y - .0125, y + .0125, STEEL,
            axis='Y', bevel=.003, material=METAL).into(g)
    rows = [(-.122, .019, .020), (-.108, .016, .018), (-.090, .020, .023), (-.076, .0165, .0195),
            (-.058, .020, .0235), (-.044, .0165, .0195), (-.026, .020, .023), (-.010, .0165, .0195),
            (.010, .0185, .021), (.019, .0185, .021)]
    grip = loft([z for z, _, _ in rows],
                [[(cos(tau * (i + .5) / 8) * a * 1.03, y + sin(tau * (i + .5) / 8) * b) for i in range(8)]
                 for _, a, b in rows], POLY, axis='Z')
    grip.paint(OLIVE, lambda c, n: abs(n.x) > .75)
    grip.into(g)
    for z in (-.090, -.042):
        for s in (-1, 1):
            screw((0, y + s * .0195, z), 'Y', SILVER, .0055, s).into(g)
    pommel = side([(-.146, y - .016), (-.140, y - .022), (-.118, y - .022), (-.118, y + .022),
                   (-.140, y + .022), (-.146, y + .016)], .019, STEEL, bevel=.004, material=METAL)
    pommel.difference(lathe([(.006, -.05), (.006, .05)], 8, BORE, axis='Y').move((0, y, -.132))).into(g)
    g.socket('grip', (0, .045, -.07))


def grenade(g):
    # Segmented fragmentation body: rows of blocks separated by deep grooves.
    rows = [(0, .002), (.018, .002), (.028, .010), (.033, .014), (.030, .019), (.040, .027), (.0425, .042),
            (.037, .046), (.043, .050), (.0445, .068), (.039, .072), (.043, .076), (.040, .092),
            (.033, .096), (.035, .100), (.025, .112), (.016, .116), (0, .116)]
    dark = {2, 3, 6, 7, 9, 10, 12, 13}
    paints = [OLIVE2 if i in dark else OLIVE for i in range(len(rows) - 1)]
    body = lathe(rows, 12, paints)
    body.jitter(.025).into(g)
    for i in range(6):
        a = tau * (i + .25) / 6
        tube([(cos(a) * r, y, sin(a) * r) for r, y in ((.027, .014), (.0405, .040), (.0432, .062),
                                                       (.0398, .088), (.028, .104))],
             .0022, OLIVE2, sides=4, smooth=1).into(g)
    # fuse head, safety lever hugging the body, pin and pull ring
    lathe([(.0165, .112), (.0165, .128), (.012, .132), (.012, .146), (0, .148)], 8,
          [STEEL, STEEL, STEEL2, STEEL2], material=METAL).into(g)
    side([(-.0125, .136), (.0125, .136), (.0125, .150), (-.0125, .150)], .0115, STEEL2, bevel=.003,
         material=METAL).into(g)
    extrude([(-.004, .147), (.022, .152), (.038, .138), (.047, .104), (.050, .066), (.046, .040),
             (.0425, .041), (.0455, .068), (.0425, .102), (.034, .132), (.020, .144), (-.004, .140)],
            -.0085, .0085, SILVER, axis='Z', bevel=.0018, material=METAL).into(g)
    tube([(.006, .141, -.015), (.006, .141, .015)], .0032, SILVER, sides=6, material=METAL).into(g)
    ring = [(-.0175 - .0165 * cos(tau * i / 12), .138 + .0165 * sin(tau * i / 12), .0150 + .004 * cos(tau * i / 12))
            for i in range(12)]
    tube(ring, .0028, BRASS, sides=5, closed=True, material=METAL).into(g)
    tube([(-.004, .141, .014), (-.0015, .141, .0145), (.006, .141, .0135)], .0024, BRASS, sides=5,
         material=METAL).into(g)
    lathe([(.0405, .057), (.0462, .058), (.0462, .064), (.0405, .065)], 12, BRASS, closed=True).into(g)
    g.socket('grip', (0, .065, 0))


def medkit(g):
    # Hard shell case: rounded body, lid seam, corner bumpers, latches, folding handle.
    def plate(hw, hh, cut):
        return [(-hw + cut, .14 - hh), (hw - cut, .14 - hh), (hw, .14 - hh + cut), (hw, .14 + hh - cut),
                (hw - cut, .14 + hh), (-hw + cut, .14 + hh), (-hw, .14 + hh - cut), (-hw, .14 - hh + cut)]
    body = loft([-.103, -.088, .009, .0125, .0215, .025, .088, .103],
                [plate(.168, .122, .040), plate(.182, .138, .045), plate(.182, .138, .045),
                 plate(.176, .132, .042), plate(.176, .132, .042), plate(.182, .138, .045),
                 plate(.182, .138, .045), plate(.168, .122, .040)], WHITE, axis='Z')
    body.paint(POLY2, lambda c, n: .0105 < c.z < .0235)
    body.into(g)
    # red corner bumpers
    for sx in (-1, 1):
        for sy in (-1, 1):
            bumper = extrude([(.186, .076), (.190, .100), (.190, .112), (.158, .144), (.146, .144), (.116, .140),
                              (.116, .128), (.146, .128), (.174, .100), (.174, .076)],
                             -.108, .108, RED, axis='Z', bevel=.006).clean()
            bumper.scale((sx, sy, 1)).move((0, .14, 0)).into(g)
    # front: raised badge with a cross cut from one outline
    lathe([(.082, .098), (.082, .108), (.076, .111)], 16, [POLY2, POLY2], axis='Z').move((0, .140, 0)).into(g)
    lathe([(.072, .106), (.072, .1125), (.069, .1135)], 16, WHITE2, axis='Z').move((0, .140, 0)).into(g)
    cross = [(-.018, -.054), (.018, -.054), (.018, -.018), (.054, -.018), (.054, .018), (.018, .018),
             (.018, .054), (-.018, .054), (-.018, .018), (-.054, .018), (-.054, -.018), (-.018, -.018)]
    extrude([(x, y + .140) for x, y in cross], .110, .119, '#1f8f5c', axis='Z', bevel=.0025).into(g)
    # latches over the seam on top, hinge bar at the bottom
    for x in (-.110, .110):
        box((x, .272, .017), (.052, .022, .064), STEEL2, bevel=.005, material=METAL).into(g)
        box((x, .268, .050), (.036, .040, .016), SILVER, bevel=.004, material=METAL).into(g)
        box((x, .004, .017), (.060, .014, .040), STEEL, bevel=.004, material=METAL).into(g)
    # handle with collars
    for x in (-.072, .072):
        box((x, .280, -.030), (.034, .024, .040), POLY, bevel=.006).into(g)
    tube([(-.072, .286, -.030), (-.070, .322, -.030), (-.046, .328, -.030), (.046, .328, -.030),
          (.070, .322, -.030), (.072, .286, -.030)], .0105, POLY2, sides=8, smooth=1).into(g)
    box((0, .328, -.030), (.078, .026, .030), RUBBER, bevel=.009).into(g)
    # back: two straps and a label plate
    for x in (-.075, .075):
        box((x, .14, -.103), (.030, .250, .008), WHITE2, bevel=.003).into(g)
    box((0, .16, -.104), (.070, .046, .008), RED, bevel=.003).into(g)
    # status light on the front
    box((.120, .070, .1035), (.038, .020, .008), POLY, bevel=.002).into(g)
    box((.120, .070, .108), (.024, .009, .004), '#2fd46a', material=LIGHT).into(g)


def ammo_box(g):
    # Steel ammunition can: pressed flanks, overhanging lid, end latch, carry handle.
    body = box((0, .133, 0), (.352, .262, .188), OLIVE).bevel(.014)
    for face in (1, -1):
        press = body.region([(-.145, .045), (.145, .045), (.145, .205), (-.145, .205)], 'Z',
                            lambda c, n, f=face: n.z * f > .9)
        body.inset(press, .010, depth=-.006, paint=OLIVE, rim=OLIVE2)
    body.into(g)
    # pressed ribs, yellow identification band with stencilled rounds
    for s in (1, -1):
        for y in (.094, .160):
            box((0, y, s * .0895), (.250, .016, .006), OLIVE, bevel=.0025).into(g)
    box((0, .127, .0905), (.262, .032, .008), BRASS, bevel=.002).into(g)
    for i in range(5):
        x = -.085 + i * .020
        lathe([(.0052, -.011), (.0052, .005), (.0036, .009), (.0008, .0125)], 6, POLY, axis='Y').move(
            (x, .127, .0946)).into(g)
    box((.062, .127, .0945), (.080, .010, .003), POLY).into(g)
    lid = box((0, .283, 0), (.372, .042, .208), OLIVE2).bevel(.012)
    top = lid.region([(-.150, -.072), (.150, -.072), (.150, .072), (-.150, .072)], 'Y', lambda c, n: n.y > .9)
    lid.inset(top, .012, depth=.004, paint=OLIVE, rim=OLIVE2)
    lid.into(g)
    box((0, .260, 0), (.360, .010, .196), POLY2).into(g)   # gasket line under the lid
    for x in (-.140, .140):
        box((x, .006, 0), (.040, .019, .200), OLIVE2, bevel=.005).into(g)
    # end latch (+X) and hinge (-X)
    box((.182, .250, 0), (.016, .040, .090), STEEL, bevel=.004, material=METAL).into(g)
    side([(-.030, .190), (.030, .190), (.036, .262), (-.036, .262)], .0065, STEEL2, bevel=.003,
         material=METAL, x=.184).into(g)
    tube([(.190, .197, -.040), (.190, .197, .040)], .0075, SILVER, sides=6, material=METAL).into(g)
    for z in (-.060, .060):
        box((-.184, .264, z), (.014, .046, .032), STEEL, bevel=.003, material=METAL).into(g)
        tube([(-.187, .266, z - .022), (-.187, .266, z + .022)], .0068, STEEL2, sides=6, material=METAL).into(g)
    # folding carry handle on the lid
    for x in (-.085, .085):
        box((x, .306, 0), (.028, .018, .046), STEEL, bevel=.004, material=METAL).into(g)
    tube([(-.085, .310, 0), (-.074, .328, 0), (.074, .328, 0), (.085, .310, 0)], .0085, STEEL2,
         sides=8, material=METAL).into(g)
    tube([(-.045, .328, 0), (.045, .328, 0)], .0115, RUBBER, sides=8).into(g)


def energy_cell(g):
    # Hexagonal power cell: glowing core caged by three ribs between heavy caps.
    def cap(rows, paints):
        return lathe(rows, 6, paints, material=METAL).rotate(pi / 6)
    cap([(0, .016), (.074, .016), (.092, .030), (.092, .056), (.076, .066), (0, .066)],
        [STEEL, STEEL, POLY2, STEEL, STEEL]).into(g)
    cap([(0, .186), (.076, .186), (.092, .196), (.092, .218), (.070, .230), (0, .230)],
        [STEEL, STEEL, POLY2, STEEL, STEEL]).into(g)
    core = [(0, .056), (.052, .056), (.058, .070), (.058, .092), (.050, .096), (.050, .106), (.058, .110),
            (.058, .142), (.050, .146), (.050, .156), (.058, .160), (.058, .182), (.052, .196), (0, .196)]
    paints = [STEEL2, CYAN, CYAN, STEEL2, STEEL2, STEEL2, CYAN, STEEL2, STEEL2, STEEL2, CYAN, CYAN, STEEL2]
    lathe(core, 12, paints, material=[LIGHT if p == CYAN else METAL for p in paints]).into(g)
    for i in range(3):
        a = tau * i / 3 + pi / 2
        rib = extrude([(.060, .050), (.090, .044), (.092, .090), (.078, .100), (.078, .152), (.092, .162),
                       (.090, .200), (.060, .196)], -.017, .017, ORANGE, axis='Z', bevel=.005)
        rib.rotate(a).into(g)
    # positive contact with collar and guard posts
    lathe([(.046, .226), (.046, .234), (.028, .236), (.028, .247), (.018, .250), (0, .250)], 10,
          [POLY, POLY, BRASS, BRASS, BRASS], material=METAL).into(g)
    for i in range(3):
        a = tau * i / 3 - pi / 2
        box((cos(a) * .060, .232, sin(a) * .060), (.018, .016, .018), STEEL2, bevel=.004, material=METAL).into(g)


def armor_plate(g):
    # Curved shooter's cut plate in its carrier: webbing, name tape, drag handle.
    bend = lambda x: -.022 * (x / .15) ** 2

    def slab(front, back, inner, paint, edge):
        verts, faces, paints = [], [], []
        xs = [-.150, -.130, -.092, -.078, -.040, 0, .040, .078, .092, .130, .150]

        def limits(x):
            ax = abs(x)
            low = 0 if ax <= .130 else .020 * (ax - .130) / .020
            if ax <= .078:
                high = .400
            elif ax <= .092:
                high = .400 - .055 * (ax - .078) / .014
            else:
                high = .345 - .075 * (ax - .092) / .058
            return low + inner, high - inner
        xs = [x * (1 - inner / .15) for x in xs]
        for x in xs:
            low, high = limits(x)
            for y, z in ((low, front), ((low + high) / 2, front), (high, front), (high, back),
                         ((low + high) / 2, back), (low, back)):
                verts.append((x, y, z + bend(x)))
        for i in range(len(xs) - 1):
            for j in range(6):
                a, b = i * 6 + j, i * 6 + (j + 1) % 6
                faces.append((a, b, b + 6, a + 6))
                paints.append(edge if j in (2, 5) else paint)
        faces.append(tuple(range(6)))
        faces.append(tuple(range(len(verts) - 6, len(verts)))[::-1])
        paints += [edge, edge]
        return Solid(verts, faces, paints).recalc()

    slab(.016, -.012, 0, '#5c6644', '#3d452e').into(g)
    slab(.024, .010, .016, '#717c52', '#5c6644').into(g)

    def strip(y, height, x0, x1, z, paint, thick=.008, material=0):
        count = 8
        verts, faces = [], []
        for i in range(count + 1):
            x = x0 + (x1 - x0) * i / count
            verts += [(x, y, z + bend(x)), (x, y + height, z + bend(x)),
                      (x, y + height, z - thick + bend(x)), (x, y, z - thick + bend(x))]
        for i in range(count):
            for j in range(4):
                a, b = i * 4 + j, i * 4 + (j + 1) % 4
                faces.append((a, b, b + 4, a + 4))
        faces += [(3, 2, 1, 0), tuple(range(count * 4, count * 4 + 4))]
        return Solid(verts, faces, paint, material).recalc()

    for y in (.062, .122, .182):
        strip(y, .030, -.128, .128, .0285, '#48513a').into(g)
        for x in (-.085, -.028, .028, .085):
            box((x, y + .015, .0285 + bend(x)), (.007, .034, .006), '#8d9867').into(g)
    strip(.250, .052, -.062, .062, .0285, POLY2).into(g)
    strip(.268, .016, -.040, .040, .0325, ORANGE).into(g)
    # drag handle and shoulder straps with buckles
    tube([(-.040, .392, .002), (-.032, .424, .000), (.032, .424, .000), (.040, .392, .002)], .007,
         POLY, sides=6).into(g)
    for x in (-.062, .062):
        box((x, .385, .006), (.026, .052, .034), '#48513a', bevel=.004).into(g)
        box((x, .372, .022), (.034, .016, .012), SILVER, bevel=.003, material=METAL).into(g)
    # back: trauma pad with a tan label strip
    strip(.060, .220, -.108, .108, -.008, RUBBER, .012).into(g)
    strip(.150, .040, -.050, .050, -.0195, TAN, .004).into(g)


def reflex_sight(g):
    # Mount clamp, electronics body and a hooded window with its dot.
    side([(-.040, .000), (.040, .000), (.040, .012), (-.040, .012)], .0265, STEEL, bevel=.003,
         material=METAL).into(g)
    side([(-.040, .009), (.040, .009), (.036, .026), (.016, .030), (-.034, .030), (-.040, .024)], .0305,
         POLY, bevel=.0036).into(g)
    hood = extrude([(-.0325, .024), (.0325, .024), (.0325, .070), (.022, .0915), (-.022, .0915), (-.0325, .070)],
                   -.004, .026, STEEL, axis='Z', material=METAL, bevel=.0025)
    hood = hood.difference(extrude([(-.025, .032), (.025, .032), (.025, .068), (.017, .083), (-.017, .083),
                                    (-.025, .068)], -.03, .05, BORE, axis='Z'))
    hood.into(g)
    extrude([(-.0265, .030), (.0265, .030), (.0265, .069), (.018, .0845), (-.018, .0845), (-.0265, .069)],
            .009, .012, '#35798a', axis='Z', material=GLASS).into(g)
    box((0, .056, .008), (.0055, .0055, .003), REDLIGHT, material=LIGHT).into(g)
    for s in (-1, 1):
        screw((s * .0265, .006, .022), 'X', SILVER, .0065, s).into(g)
        screw((s * .0265, .006, -.022), 'X', SILVER, .0065, s).into(g)
        side([(-.030, .016), (-.010, .016), (-.012, .025), (-.028, .025)], .0022, ORANGE, bevel=.0008,
             x=s * .0308).into(g)
    box((0, .032, -.022), (.030, .008, .016), STEEL2, bevel=.002, material=METAL).into(g)
    # adjustment dials, battery cap and hood screws
    lathe([(.0105, 0), (.0105, .009), (.0085, .012)], 10, [STEEL2, ORANGE], axis='X', material=METAL).scale(
        (-1, 1, 1)).move((-.0265, .018, -.004)).into(g)
    lathe([(.0075, 0), (.0075, .006), (.0055, .008)], 8, [STEEL2, SILVER], axis='Y', material=METAL).move(
        (0, .0895, .010)).into(g)
    for s in (-1, 1):
        screw((s * .0325, .050, .011), 'X', SILVER, .0045, s).into(g)
        side([(-.002, .030), (.024, .030), (.020, .040), (.002, .040)], .0018, STEEL2, bevel=.0006,
             material=METAL, x=s * .0332).into(g)


def scope_prop(g):
    scope(g, .035, -.120, .123)
    rail(-.070, .060, -.012, .0125, STEEL2).into(g)
    for z in (-.052, .040):
        band(z, .0185, .020, .0068, .035, STEEL2).into(g)
        side([(z - .014, -.004), (z + .014, -.004), (z + .009, .018), (z - .009, .018)], .012, STEEL2,
             bevel=.0025, material=METAL).into(g)
        screw((.012, .004, z), 'X', SILVER, .0045, 1).into(g)


def suppressor(g):
    y = .025
    profile = [(0, -.055), (.009, -.055), (.009, -.095), (.019, -.095), (.019, -.072), (.0305, -.066),
               (.035, -.056), (.035, -.040), (.0315, -.036), (.0315, .058), (.035, .062), (.035, .086),
               (.031, .095), (.013, .095), (.009, .089), (.009, .060), (0, .060)]
    paints = [BORE, BORE, STEEL2, STEEL2, STEEL2, STEEL, STEEL, STEEL, TAN, TAN, STEEL, STEEL, STEEL,
              SILVER, BORE, BORE]
    materials = [0, 0] + [METAL] * 12 + [0, 0]
    lathe(profile, 16, paints, axis='Z', material=materials).move((0, y, 0)).into(g)
    for z in (-.022, .006, .034):
        band(z, .0305, .012, .0032, y, TAN2, sides=16).into(g)
    band(.052, .0312, .006, .0026, y, ORANGE, sides=16).into(g)
    # knurled rings on the mount collar
    for i in range(3):
        band(-.0527 + i * .0050, .0348, .0030, .0020, y, STEEL2, sides=16).into(g)


def shield_generator(g):
    # Deployable emitter: splayed feet, octagonal drum, glowing dome inside four arcing horns.
    lathe([(0, .030), (.200, .030), (.238, .056), (.238, .130), (.206, .160), (.150, .172), (0, .172)], 8,
          [STEEL, STEEL, '#31465e', STEEL, STEEL, STEEL], material=METAL).rotate(pi / 8).into(g)
    for i in range(4):
        a = i * pi / 2 + pi / 4
        foot = extrude([(.170, .050), (.214, .096), (.402, .036), (.411, .003), (.346, .003), (.196, .040)],
                       -.040, .040, POLY2, axis='Z', bevel=.008)
        foot.rotate(a).into(g)
        box((.380, .006, 0), (.080, .012, .100), RUBBER, bevel=.004).rotate(a).into(g)
    for i in range(4):
        a = i * pi / 2
        horn = extrude([(.190, .100), (.262, .110), (.306, .200), (.300, .300), (.240, .395), (.150, .440),
                        (.140, .416), (.206, .370), (.242, .292), (.244, .212), (.214, .160), (.180, .160)],
                       -.034, .034, IVORY, axis='Z', bevel=.010)
        horn.rotate(a).into(g)
        box((.150, .424, 0), (.034, .026, .050), STEEL2, bevel=.006, material=METAL).rotate(a).into(g)
        lathe([(.017, 0), (.017, .010), (.009, .016)], 8, CYAN, axis='X', material=LIGHT).scale((-1, 1, 1)).move(
            (.150, .420, 0)).rotate(a).into(g)
        box((.303, .250, 0), (.014, .100, .026), ORANGE, bevel=.004).rotate(a).into(g)
    lathe([(.150, .166), (.176, .170), (.176, .192), (.150, .200)], 16, ORANGE, closed=True).into(g)
    dome = [(0, .170), (.152, .170), (.158, .212), (.140, .272), (.102, .320), (.052, .346), (0, .354)]
    lathe(dome, 12, ['#12616c', '#147e8a', '#1797a6', CYAN, CYAN, CYAN],
          material=[0, GLASS, GLASS, LIGHT, LIGHT, LIGHT]).into(g)
    for i in range(4):
        a = i * pi / 2 + pi / 4
        tube([(cos(a) * r, y, sin(a) * r) for r, y in ((.158, .180), (.163, .216), (.145, .276), (.106, .326),
                                                       (.055, .355), (.020, .362))],
             .0085, STEEL, sides=6, material=METAL).into(g)
    lathe([(.036, .344), (.036, .366), (.022, .378), (0, .380)], 8, [STEEL, STEEL2, STEEL2], material=METAL).into(g)
    # control panel on the front face of the drum
    box((0, .098, .222), (.130, .060, .022), POLY, bevel=.006).into(g)
    box((-.026, .104, .2345), (.050, .022, .006), CYAN, material=LIGHT).into(g)
    for x in (.020, .044):
        box((x, .100, .2345), (.014, .014, .008), ORANGE if x < .03 else SILVER, bevel=.002).into(g)


DESIGNS = {
    'knife': knife, 'grenade': grenade, 'medkit': medkit, 'ammo-box': ammo_box, 'energy-cell': energy_cell,
    'armor-plate': armor_plate, 'reflex-sight': reflex_sight, 'scope': scope_prop, 'suppressor': suppressor,
    'shield-generator': shield_generator,
}
