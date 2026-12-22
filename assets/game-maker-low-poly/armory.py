"""First-person weapon bodies (MIT).

Weapon space: metres, +Y up, +Z to the muzzle, +X ejection side. The hands of
``fps-arms-v1`` are rigid, so every weapon offers the same two holds:

* grip: the pistol grip built by ``grip`` (centre at y -.08, z -.025, raked 16
  degrees, 33 x 54 mm, ending at y -.150). The trigger hand wraps exactly this.
* support (long weapons): a fore-end around z .29 whose underside is at y .010
  and whose half width is at most .034. Detachable magazines end at y -.158 to
  -.162, so the cupped support hand carries them in its palm on reload.

Iron sights and optics of long weapons use the sight line y = .14, pistols the lower
``PISTOL_LINE`` (socket ``sight``); the aim clips lift each kind to the same eye line.
"""
from math import pi, tan, radians, sin, cos, tau
from mathutils import Vector
from solids import Solid, box, extrude, lathe, loft, superellipse, tube

# Palette: dark steel, polymer, metal highlights and a few accents.
STEEL, STEEL2, SILVER = '#3d4852', '#66747f', '#a9bcc2'
POLY, POLY2, BORE, RUBBER = '#272d33', '#39424a', '#0d1114', '#1f2427'
TAN, TAN2, OLIVE, OLIVE2 = '#b39263', '#8c7049', '#66734a', '#4d5838'
WOOD, WOOD2, ORANGE, RED, BRASS = '#8d5b34', '#6b4226', '#d8782a', '#b8392c', '#c79a45'
IVORY, IVORY2, TEAL, PURPLE, AMBERPAINT = '#dbd5c4', '#b4ae9f', '#2e8a86', '#5f4691', '#d18b2c'
CYAN, AMBER, REDLIGHT, VIOLET = '#19b8c9', '#c96c0c', '#d01c10', '#7b3df0'
METAL, GLASS, LIGHT = 1, 2, 3

RAKE = tan(radians(16))
LINE, PISTOL_LINE = .140, .100
TRIGGER_HEAD = (0, -.045, .03)


def grip_axis(y):
    """Z of the grip axis at height y."""
    return -.025 + (y + .08) * RAKE


# -- shared pieces ------------------------------------------------------------

def side(outline, half, paint, bevel=.004, material=0, x=0):
    """Side profile (z, y) extruded to +-half with chamfered edges."""
    return extrude(outline, x - half, x + half, paint, axis='X', bevel=bevel, material=material).clean()


def rod(radius, z0, z1, y, paint, x=0, sides=10, material=METAL):
    return lathe([(radius, z0), (radius, z1)], sides, paint, axis='Z', material=material).move((x, y, 0))


def turned(profile, y, paint, x=0, sides=10, material=METAL):
    """Lathe along Z; profile points are (radius, z)."""
    return lathe(profile, sides, paint, axis='Z', material=material).move((x, y, 0))


def hollow(z0, z1, outer, inner, y, paint, x=0, sides=10, depth=.03):
    """Muzzle piece with a real, dark bore."""
    profile = [(0, z1 - depth), (inner, z1 - depth), (inner, z1), (outer, z1), (outer, z0), (0, z0)]
    return lathe(profile, sides, [BORE, BORE, paint, paint, paint], axis='Z',
                 material=[0, 0, METAL, METAL, METAL]).move((x, y, 0))


def band(z, radius, width, thick, y, paint, sides=10, material=METAL, x=0):
    """Closed ring around the Z axis (coil, clamp, collar)."""
    a, b = z - width / 2, z + width / 2
    return lathe([(radius, a), (radius + thick, a + width * .2), (radius + thick, b - width * .2), (radius, b)],
                 sides, paint, axis='Z', material=material, closed=True).move((x, y, 0))


def rail(z0, z1, y, half=.011, paint=STEEL, pitch=.02):
    """Accessory rail with real cross slots, one solid."""
    count = max(1, int((z1 - z0) / pitch))
    step = (z1 - z0) / count
    outline = [(z0, y), (z1, y)]
    for i in reversed(range(count)):
        a = z0 + i * step
        outline += [(a + step * .86, y + .006), (a + step * .72, y + .011), (a + step * .14, y + .011),
                    (a, y + .006), (a, y + .004)]
    outline.append((z0, y + .004))
    clean = [p for i, p in enumerate(outline) if p != outline[i - 1]]
    return extrude(clean, -half, half, paint, axis='X', material=METAL)


def recess(solid, outline, face_x, depth, paint=BORE, width=.0025, rim=STEEL2):
    """Sunken pocket (ejection port, slot, panel) on a face x = face_x."""
    pred = solid.region(outline, 'X', lambda c, n: n.x * face_x > 0 and abs(c.x - face_x) < .002)
    solid.inset(pred, width, depth=-depth, paint=paint, rim=rim)
    return solid


def grip(g, paint=POLY, panel=POLY2, cap=None):
    """The shared pistol grip with textured side panels."""
    rows = [(-.150, .0172, .0285), (-.141, .0165, .027), (-.105, .0160, .0262),
            (-.072, .0165, .027), (-.047, .0155, .0255), (-.018, .0170, .030)]
    rings = [superellipse(hw, hd, 10, .6, (0, grip_axis(y))) for y, hw, hd in rows]
    shape = loft([r[0] for r in rows], rings, paint, axis='Y')
    pads = lambda c, n: abs(n.x) > .9 and -.141 < c.y < -.047
    shape.inset(pads, .0045, depth=.0012, paint=panel, rim=paint, individual=True)
    shape.into(g)


def guard(g, paint=POLY, front=.076, half=.0085):
    """Trigger guard: one clean loop from the frame back into the grip."""
    extrude([(front, -.014), (front, -.072), (front - .012, -.090), (.012, -.092), (-.008, -.083),
             (-.004, -.074), (.014, -.083), (front - .017, -.082), (front - .009, -.069), (front - .009, -.014)],
            -half, half, paint, axis='X', bevel=.0022).into(g)


def trigger(g, paint=SILVER):
    g.bone = 'trigger'
    extrude([(.024, -.015), (.038, -.015), (.040, -.038), (.038, -.055), (.044, -.070), (.035, -.072),
             (.029, -.056), (.030, -.038)], -.0042, .0042, paint, axis='X', material=METAL, bevel=.0015).into(g)
    g.bone = 'weapon'


def rear_sight(g, z, base, paint=STEEL, half=.015, depth=.014, line=LINE):
    """U notch whose ears reach just above the sight line."""
    extrude([(-half, base), (half, base), (half * .85, line + .006), (.0048, line + .006), (.0048, line - .007),
             (-.0048, line - .007), (-.0048, line + .006), (-half * .85, line + .006)], z - depth / 2, z + depth / 2,
            paint, axis='Z', bevel=.0015, material=METAL).into(g)


def front_sight(g, z, base, paint=STEEL, dot=None, wings=True, line=LINE):
    side([(z - .012, base), (z + .012, base), (z + .003, line), (z - .003, line)], .0028, paint,
         bevel=.001, material=METAL).into(g)
    if wings:
        for s in (-1, 1):
            side([(z - .014, base - .004), (z + .014, base - .004), (z + .007, .137), (z - .007, .137)], .0022,
                 paint, bevel=.0008, material=METAL, x=s * .012).into(g)
    if dot:
        box((0, .136, z - .0045), (.0036, .0045, .003), dot, material=LIGHT).into(g)


def dot_sight(g, z, base, frame=STEEL, dot=REDLIGHT):
    """Open reflex hood with a post-mounted dot on the sight line (no pane)."""
    side([(z - .032, base - .002), (z + .030, base - .002), (z + .026, base + .014), (z - .028, base + .014)],
         .019, frame, bevel=.003, material=METAL).into(g)
    low = base + .012
    extrude([(-.025, low), (.025, low), (.027, .152), (.016, .168), (-.016, .168), (-.027, .152)],
            z - .011, z + .009, frame, axis='Z', material=METAL).difference(
        extrude([(-.019, .121), (.019, .121), (.021, .150), (.012, .161), (-.012, .161), (-.021, .150)],
                z - .03, z + .03, BORE, axis='Z')).into(g)
    box((0, (low + .138) / 2, z), (.0026, .140 - low, .0026), BORE).into(g)
    box((0, .140, z - .002), (.0052, .0052, .003), dot, material=LIGHT).into(g)
    for s in (-1, 1):
        lathe([(.006, 0), (.006, .004), (.003, .006)], 6, SILVER, axis='X', material=METAL).scale((s, 1, 1)).move(
            (s * .0175, base + .005, z + .012)).into(g)


def pins(g, spots, half, paint=SILVER, radius=.0038):
    """Cross pins / screw heads standing 1.5 mm proud on both flanks."""
    for z, y in spots:
        for s in (-1, 1):
            lathe([(radius, -.002), (radius, .0012), (radius * .5, .0022)], 6, paint, axis='X',
                  material=METAL).scale((s, 1, 1)).move((s * half, y, z)).into(g)


# -- conventional weapons -----------------------------------------------------

def magazine_box(g, outline, half, paint, plate, ribs=POLY2):
    """Magazine body from a side profile with a wider floor plate."""
    g.bone = 'magazine'
    body = side(outline, half, paint, bevel=.003, material=METAL)
    body.into(g)
    (bz0, by0), (bz1, by1) = sorted(sorted(outline, key=lambda p: p[1])[:2])
    by0, by1 = by0 - .002, by1 - .002
    side([(bz0 - .006, by0), (bz1 + .004, by1), (bz1 + .006, by1 + .012), (bz0 - .006, by0 + .012)],
         half + .0045, plate, bevel=.003).into(g)
    g.bone = 'weapon'


def pistol(g):
    # frame (weapon): tang, dust cover with rail slots
    side([(-.068, .018), (-.052, -.004), (-.040, -.026), (.072, -.026), (.084, -.004), (.160, .002),
          (.165, .014), (.165, .044), (-.052, .044), (-.080, .030), (-.078, .022)], .0172, POLY, bevel=.004).into(g)
    rail(.090, .158, -.004, .012, POLY).scale((1, -1, 1), (0, -.001, 0)).into(g)
    grip(g, POLY, POLY2)
    guard(g, POLY)
    trigger(g, ORANGE)
    pins(g, [(-.030, .012), (.055, .010)], .0172)
    for s in (-1, 1):  # slide stop and magazine release
        side([(.000, .020), (.044, .024), (.044, .032), (.014, .032), (.000, .028)], .0025, STEEL2,
             bevel=.001, material=METAL, x=s * .0185).into(g)
    lathe([(.0065, 0), (.0065, .004), (.004, .006)], 8, STEEL2, axis='X', material=METAL).move(
        (.0155, -.036, .004)).into(g)
    # barrel: visible crown ahead of the slide
    hollow(.02, .179, .0135, .0082, .055, SILVER).into(g)
    rod(.0042, .12, .1745, .034, STEEL2).into(g)

    # slide (bolt)
    g.bone = 'bolt'
    slide = loft([-.078, -.070, .150, .172],
                 [[(-.0165, .036), (.0165, .036), (.0185, .042), (.0185, .069), (.0100, .081), (-.0100, .081), (-.0185, .069), (-.0185, .042)],
                  [(-.0175, .035), (.0175, .035), (.0195, .042), (.0195, .071), (.0110, .084), (-.0110, .084), (-.0195, .071), (-.0195, .042)],
                  [(-.0175, .035), (.0175, .035), (.0195, .042), (.0195, .071), (.0110, .084), (-.0110, .084), (-.0195, .071), (-.0195, .042)],
                  [(-.0165, .037), (.0165, .037), (.0180, .043), (.0180, .068), (.0095, .079), (-.0095, .079), (-.0180, .068), (-.0180, .043)]],
                 '#66727d', axis='Z', material=METAL)
    slide = slide.difference(box((0, .055, .17), (.028, .0285, .05), BORE))
    recess(slide, [(.010, .050), (.066, .050), (.066, .0665), (.010, .0665)], .0195, .006, BORE, .0016)
    for z0 in (-.066, -.055, -.044, -.033, .112, .123, .134):
        for s in (-1, 1):
            recess(slide, [(z0, .0455), (z0 + .006, .0455), (z0 + .012, .0665), (z0 + .006, .0665)], s * .0195,
                   .0024, BORE, .0010, '#55606a')
    slide.into(g)
    box((.0125, .0583, .038), (.008, .0125, .049), SILVER, bevel=.0015, material=METAL).into(g)  # chamber hood
    rear_sight(g, -.060, .081, POLY, .014, .013, PISTOL_LINE)
    front_sight(g, .152, .081, POLY, wings=False, line=PISTOL_LINE)
    box((0, .0945, .1475), (.0034, .0040, .003), ORANGE).into(g)
    g.bone = 'weapon'

    # magazine inside the grip
    g.bone = 'magazine'
    rows = [-.150, -.030]
    loft(rows, [superellipse(.0115, .018, 8, .55, (0, grip_axis(y))) for y in rows], STEEL2,
         axis='Y', material=METAL).into(g)
    zc = grip_axis(-.156)
    side([(zc - .033, -.163), (zc + .037, -.163), (zc + .038, -.152), (zc + .030, -.147), (zc - .030, -.147),
          (zc - .034, -.152)], .0195, POLY2, bevel=.003).into(g)
    side([(zc - .018, -.1615), (zc + .022, -.1615), (zc + .022, -.158), (zc - .018, -.158)], .0203, ORANGE,
         bevel=0).into(g)
    g.bone = 'weapon'


def smg(g):
    upper = side([(-.066, .026), (-.052, .096), (.196, .096), (.202, .088), (.202, .020), (-.050, .020)],
                 .027, STEEL, bevel=.006, material=METAL)
    recess(upper, [(.045, .056), (.118, .056), (.118, .084), (.045, .084)], .027, .008)
    upper.into(g)
    lower = side([(-.066, .002), (-.048, -.022), (.078, -.022), (.084, -.044), (.150, -.044), (.158, .000),
                  (.190, .006), (.190, .030), (-.066, .030)], .0225, POLY, bevel=.005)
    recess(lower, [(.094, -.032), (.142, -.032), (.146, -.002), (.092, -.002)], .0225, .003, POLY2, .002, POLY)
    recess(lower, [(.094, -.032), (.142, -.032), (.146, -.002), (.092, -.002)], -.0225, .003, POLY2, .002, POLY)
    lower.into(g)
    grip(g, POLY, POLY2)
    guard(g, POLY)
    trigger(g)
    pins(g, [(-.040, .014), (.170, .016)], .0225)
    for s in (-1, 1):  # fire selector
        side([(-.022, .010), (.012, .002), (.014, .008), (-.020, .018)], .0022, ORANGE, bevel=.0008,
             x=s * .0238).into(g)
    # ventilated shroud, the support hold
    shroud = loft([.190, .205, .355, .368],
                  [octagon(.029, .016, .090), octagon(.032, .010, .094), octagon(.032, .010, .094),
                   octagon(.026, .018, .086)], POLY, axis='Z')
    for s in (-1, 1):
        for z in (.220, .262, .304):
            recess(shroud, [(z, .048), (z + .026, .048), (z + .026, .068), (z, .068)], s * .032, .006, BORE,
                   .003, POLY2)
    shroud.into(g)
    side([(.358, .008), (.372, .008), (.374, .030), (.352, .030)], .012, ORANGE, bevel=.003).into(g)  # hand stop
    hollow(.362, .416, .019, .0095, .055, STEEL2).into(g)
    band(.372, .0185, .010, .0035, .055, STEEL).into(g)
    band(.404, .0185, .010, .0035, .055, STEEL).into(g)
    rail(-.050, .345, .092, .0105, STEEL).into(g)
    rear_sight(g, -.030, .100, POLY)
    front_sight(g, .325, .100, POLY)
    # wire stock: two rods, hinge block and butt pad
    side([(-.082, .014), (-.060, .014), (-.060, .098), (-.082, .098)], .030, POLY2, bevel=.006).into(g)
    for s in (-1, 1):
        tube([(s * .020, .078, -.064), (s * .020, .078, -.272)], .0062, STEEL2, sides=8, material=METAL).into(g)
    tube([(0, .030, -.064), (0, .026, -.10), (0, -.040, -.272)], .0065, STEEL2, sides=8, material=METAL).into(g)
    side([(-.285, -.064), (-.266, -.062), (-.262, .092), (-.278, .100), (-.286, .084)], .029, RUBBER,
         bevel=.005).into(g)
    g.bone = 'bolt'
    box((.0185, .070, .082), (.008, .026, .068), SILVER, bevel=.002, material=METAL).into(g)
    lathe([(.0055, 0), (.0055, .022), (.0095, .025), (.0095, .038), (.006, .042)], 8, [STEEL2, STEEL2, ORANGE, ORANGE],
          axis='X', material=METAL).move((.018, .072, .128)).into(g)
    g.bone = 'weapon'
    magazine_box(g, [(.092, .004), (.138, .004), (.140, -.146), (.094, -.146)], .0125, STEEL, POLY2)


def octagon(half, bottom, top, cut=.012):
    """Chamfered fore-end section (x, y)."""
    return [(-half + cut, bottom), (half - cut, bottom), (half, bottom + cut), (half, top - cut),
            (half - cut, top), (-half + cut, top), (-half, top - cut), (-half, bottom + cut)]


def rifle(g):
    upper = side([(-.072, .030), (-.064, .092), (.166, .092), (.172, .084), (.172, .028), (-.060, .028)],
                 .0255, STEEL, bevel=.006, material=METAL)
    recess(upper, [(.032, .048), (.112, .048), (.112, .076), (.032, .076)], .0255, .008)
    upper.into(g)
    lower = side([(-.072, .010), (-.052, -.022), (.074, -.024), (.078, -.050), (.152, -.052), (.156, .000),
                  (.172, .012), (.172, .036), (-.072, .036)], .022, STEEL, bevel=.005, material=METAL)
    for s in (-1, 1):
        recess(lower, [(.090, -.038), (.140, -.040), (.144, -.006), (.090, -.004)], s * .022, .0035, STEEL2,
               .002, STEEL)
    lower.into(g)
    grip(g, POLY, POLY2)
    guard(g, STEEL, half=.0075)
    trigger(g)
    pins(g, [(-.045, .012), (.160, .016), (.004, .006)], .022)
    for s in (-1, 1):
        side([(-.030, .004), (.006, .016), (.010, .010), (-.026, -.004)], .0022, TAN, bevel=.0008,
             x=s * .0232).into(g)
    # handguard (tan) with mounting slots; the support hand sits at z .29
    hand = loft([.166, .180, .430, .448],
                [octagon(.029, .016, .092), octagon(.033, .010, .095), octagon(.033, .010, .095),
                 octagon(.026, .020, .088)], TAN, axis='Z')
    for s in (-1, 1):
        for z in (.198, .256, .314, .372):
            recess(hand, [(z, .043), (z + .040, .043), (z + .040, .061), (z, .061)], s * .033, .006, BORE,
                   .003, TAN2)
    hand.into(g)
    band(.172, .030, .016, .011, .052, STEEL2, sides=8).into(g)
    rail(-.060, .442, .089, .0105).into(g)
    # barrel, gas block and muzzle brake
    rod(.0125, .40, .565, .055, STEEL2).into(g)
    side([(.470, .040), (.502, .040), (.496, .092), (.474, .092)], .014, STEEL, bevel=.003, material=METAL).into(g)
    rod(.0055, .440, .478, .078, STEEL2).into(g)
    brake = hollow(.556, .612, .020, .010, .055, STEEL, sides=8)
    for s in (-1, 1):
        for z in (.570, .590):
            brake = brake.difference(box((s * .02, .055, z), (.02, .016, .009), BORE))
    brake.into(g)
    dot_sight(g, .10, .100)
    front_sight(g, .425, .098)
    rear_sight(g, -.045, .098)
    # buffer tube and adjustable stock
    rod(.0165, -.205, -.064, .055, STEEL2).into(g)
    band(-.078, .017, .014, .006, .055, STEEL).into(g)
    stock = side([(-.352, .082), (-.205, .086), (-.160, .072), (-.160, .038), (-.236, .030), (-.330, -.062),
                  (-.352, -.064)], .0215, TAN, bevel=.007)
    stock = stock.difference(extrude([(-.320, .022), (-.262, .022), (-.318, -.030)], -.05, .05, TAN2, axis='X',
                                     bevel=.006))
    stock.into(g)
    side([(-.368, -.066), (-.346, -.070), (-.346, .088), (-.362, .090), (-.370, .074)], .0245, RUBBER,
         bevel=.005).into(g)
    side([(-.330, .074), (-.215, .078), (-.222, .094), (-.318, .092)], .018, TAN2, bevel=.005).into(g)
    g.bone = 'bolt'
    box((.0172, .062, .070), (.009, .024, .074), SILVER, bevel=.002, material=METAL).into(g)
    side([(.000, .064), (.030, .064), (.034, .078), (.000, .078)], .016, STEEL2, bevel=.003, material=METAL,
         x=.030).into(g)
    g.bone = 'weapon'
    g.bone = 'magazine'
    mag = side([(.090, .006), (.146, .006), (.149, -.055), (.159, -.105), (.176, -.146), (.124, -.158),
                (.108, -.112), (.096, -.055)], .013, STEEL2, bevel=.003, material=METAL)
    for s in (-1, 1):
        recess(mag, [(.112, -.058), (.130, -.058), (.146, -.128), (.128, -.130)], s * .013, .0022, STEEL,
               .0018, STEEL2)
    mag.into(g)
    side([(.114, -.162), (.182, -.150), (.183, -.139), (.114, -.148)], .0172, TAN, bevel=.003).into(g)
    g.bone = 'weapon'


def shell(g, z, y, x, paint=RED):
    lathe([(.0098, -.026), (.0098, -.014), (.0092, -.012), (.0092, .022), (.0055, .026)], 8,
          [BRASS, BRASS, paint, paint], axis='Y', material=[METAL, METAL, 0, 0]).move((x, y, z)).into(g)


def shotgun(g):
    receiver = side([(-.076, .000), (-.056, -.022), (.150, -.022), (.176, .010), (.176, .090), (.150, .100),
                     (-.050, .100), (-.076, .080)], .027, STEEL, bevel=.007, material=METAL)
    recess(receiver, [(.022, .046), (.120, .046), (.120, .080), (.022, .080)], .027, .008)
    receiver.into(g)
    grip(g, WOOD2, WOOD)
    guard(g, STEEL)
    trigger(g, BRASS)
    pins(g, [(-.040, .012), (.140, .000), (.150, .060)], .027)
    # barrel, magazine tube under it, clamp
    hollow(.150, .734, .0165, .0112, .055, STEEL, sides=12, depth=.04).into(g)
    rod(.0150, .150, .655, .0225, STEEL2).into(g)
    turned([(.0185, .640), (.0185, .672), (.012, .684), (0, .686)], .0225, SILVER).into(g)
    band(.600, .0150, .026, .009, .040, STEEL).into(g)
    # perforated heat shield, guarded front post and ghost ring
    ring = [(-.0240, .046), (-.0240, .064), (-.015, .0815), (.015, .0815), (.0240, .064), (.0240, .046),
            (.0150, .046), (.0150, .062), (.009, .069), (-.009, .069), (-.0150, .062), (-.0150, .046)]
    shield = extrude(ring, .420, .640, STEEL2, axis='Z', material=METAL, bevel=.0018)
    for i in range(5):
        z = .448 + i * .042
        for x, n in ((.0240, 1), (-.0240, -1)):
            recess(shield, [(z - .011, .0525), (z + .011, .0525), (z + .011, .0605), (z - .011, .0605)],
                   x, .004, BORE, .0015, STEEL2)
        shield = shield.difference(box((0, .082, z), (.014, .016, .022), BORE))
    shield.clean().into(g)
    band(.690, .0158, .030, .0065, .055, STEEL).into(g)
    front_sight(g, .690, .072, STEEL)
    lathe([(.0036, -.004), (.0036, .004)], 8, BRASS, axis='Z', material=METAL).move((0, .1385, .684)).into(g)
    side([(-.052, .096), (.004, .096), (-.004, .112), (-.046, .112)], .018, STEEL, bevel=.003,
         material=METAL).into(g)
    rear_sight(g, -.030, .108, STEEL, .019, .022)
    # wooden pump with grip rings, the support hold
    rows = [(.222, .026), (.232, .033)]
    for i in range(5):
        z = .244 + i * .028
        rows += [(z, .033), (z + .008, .0285), (z + .016, .033)]
    rows += [(.388, .033), (.398, .026)]
    pump = loft([z for z, _ in rows],
                [octagon(h, .010 + (.033 - h), .072 - (.033 - h), .013) for _, h in rows], WOOD, axis='Z')
    pump.paint(WOOD2, lambda c, n: abs(n.z) > .3)
    pump.into(g)
    band(.406, .0156, .016, .006, .0225, STEEL2).into(g)
    # stock: comb, wrist and recoil pad
    stock = side([(-.070, .088), (-.150, .066), (-.345, .070), (-.345, -.072), (-.305, -.072), (-.180, .000),
                  (-.070, .004)], .0225, WOOD, bevel=.009)
    stock.into(g)
    side([(-.367, -.074), (-.340, -.078), (-.340, .076), (-.360, .078), (-.368, .060)], .026, RUBBER,
         bevel=.006).into(g)
    side([(-.332, -.0725), (-.320, -.066), (-.320, .0705), (-.332, .0705)], .0236, WOOD2, bevel=.002).into(g)
    # side saddle with spare shells on the off side
    side([(-.040, .030), (.085, .030), (.085, .058), (-.040, .058)], .006, POLY, bevel=.002, x=-.031).into(g)
    for i in range(4):
        shell(g, -.022 + i * .030, .048, -.043)
    g.bone = 'bolt'
    box((.0185, .066, .074), (.009, .032, .090), SILVER, bevel=.003, material=METAL).into(g)
    g.bone = 'weapon'
    # short box magazine (the rig reloads a magazine): shells show in its windows
    g.bone = 'magazine'
    mag = side([(.090, .000), (.152, .000), (.158, -.146), (.092, -.146)], .018, POLY, bevel=.004)
    for s in (-1, 1):
        for y in (-.050, -.085, -.120):
            recess(mag, [(.101, y - .010), (.146, y - .010), (.146, y + .010), (.101, y + .010)], s * .018,
                   .003, RED, .0022, BRASS)
    mag.into(g)
    side([(.086, -.162), (.162, -.162), (.164, -.146), (.086, -.146)], .0225, STEEL2, bevel=.004,
         material=METAL).into(g)
    g.bone = 'weapon'


def sniper(g):
    body = side([(-.082, .010), (-.058, -.022), (.160, -.022), (.205, .008), (.205, .082), (.190, .090),
                 (-.064, .090), (-.082, .072)], .025, TAN, bevel=.006)
    recess(body, [(-.040, .052), (.095, .052), (.095, .080), (-.040, .080)], .025, .008)
    body.into(g)
    grip(g, POLY, POLY2)
    guard(g, POLY)
    trigger(g)
    pins(g, [(-.052, .014), (.165, .012), (.150, .066)], .025)
    hand = loft([.196, .212, .430, .452],
                [octagon(.029, .014, .070), octagon(.033, .010, .074), octagon(.033, .010, .074),
                 octagon(.022, .022, .068)], TAN, axis='Z')
    for s in (-1, 1):
        recess(hand, [(.232, .030), (.400, .030), (.416, .054), (.232, .054)], s * .033, .005, TAN2,
               .004, TAN)
    hand.into(g)
    rail(-.064, .200, .086, .012).into(g)
    # fluted heavy barrel and muzzle brake
    turned([(.0215, .200), (.0215, .245), (.0170, .262), (.0130, .778)], .055, STEEL2, sides=12).into(g)
    for i in range(6):
        a = tau * (i + .5) / 6
        tube([(cos(a) * .0165, .055 + sin(a) * .0165, .285), (cos(a) * .0128, .055 + sin(a) * .0128, .740)],
             .0034, STEEL, sides=4, material=METAL).into(g)
    brake = hollow(.756, .828, .0235, .0095, .055, STEEL, sides=8)
    for s in (-1, 1):
        for z in (.773, .797):
            brake = brake.difference(box((s * .024, .055, z), (.026, .018, .012), BORE))
    brake.into(g)
    # optic on the sight line
    scope(g, .14, -.062, .300)
    for z in (.028, .172):
        band(z, .0185, .018, .0065, .14, STEEL2).into(g)
        side([(z - .012, .094), (z + .012, .094), (z + .008, .123), (z - .008, .123)], .011, STEEL2,
             bevel=.002, material=METAL).into(g)
    # skeleton stock with cheek rest and monopod toe
    stock = side([(-.076, .078), (-.140, .078), (-.180, .094), (-.346, .094), (-.346, -.090), (-.300, -.092),
                  (-.190, -.018), (-.076, -.012)], .022, TAN, bevel=.007)
    stock = stock.difference(extrude([(-.300, .040), (-.158, .040), (-.150, .024), (-.200, .004), (-.300, -.048)],
                                     -.05, .05, TAN2, axis='X', bevel=.007))
    stock.into(g)
    side([(-.366, -.094), (-.340, -.098), (-.340, .098), (-.360, .100), (-.368, .082)], .0255, RUBBER,
         bevel=.006).into(g)
    side([(-.314, .088), (-.188, .088), (-.196, .112), (-.304, .110)], .019, POLY, bevel=.007).into(g)
    # deployed bipod
    side([(.404, -.004), (.446, -.004), (.446, .020), (.404, .020)], .018, STEEL, bevel=.004,
         material=METAL).into(g)
    for s in (-1, 1):
        tube([(s * .012, .004, .425), (s * .066, -.072, .442)], .0085, STEEL, sides=6, material=METAL).into(g)
        tube([(s * .060, -.063, .440), (s * .128, -.158, .462)], .0062, SILVER, sides=6, material=METAL).into(g)
        side([(.446, -.170), (.480, -.170), (.476, -.152), (.450, -.152)], .013, RUBBER, bevel=.003,
             x=s * .130).into(g)
    g.bone = 'bolt'
    rod(.0115, -.048, .086, .066, SILVER, x=.0115, sides=8).into(g)
    tube([(.018, .066, -.018), (.046, .062, -.020), (.060, .036, -.026), (.064, .020, -.030)], .0058,
         SILVER, sides=6, material=METAL).into(g)
    lathe([(0, -.014), (.009, -.011), (.0128, 0), (.009, .011), (0, .014)], 8, POLY).move((.066, .012, -.031)).into(g)
    g.bone = 'weapon'
    magazine_box(g, [(.092, .000), (.152, .000), (.154, -.146), (.096, -.146)], .0135, STEEL, POLY2)


def scope(g, y, z0, z1, ring=True):
    """Telescopic sight along Z from eyepiece (z0) to objective (z1)."""
    length = z1 - z0
    at = lambda t: z0 + length * t
    body = [(0, at(.045)), (.0205, at(.045)), (.0225, z0), (.0275, z0 + .006), (.0275, at(.17)), (.0185, at(.24)),
            (.0185, at(.70)), (.0335, at(.82)), (.0340, z1), (.0285, z1), (.0260, at(.955)), (0, at(.955))]
    paints = [GLASS_DARK, STEEL, STEEL, POLY2, STEEL, STEEL, STEEL, POLY2, POLY2, BORE, '#24586b']
    materials = [GLASS, METAL, METAL, METAL, METAL, METAL, METAL, METAL, METAL, 0, GLASS]
    lathe(body, 12, paints, axis='Z', material=materials).move((0, y, 0)).into(g)
    z = at(.47)
    side([(z - .026, y - .022), (z + .026, y - .022), (z + .020, y + .022), (z - .020, y + .022)], .0215,
         STEEL, bevel=.006, material=METAL).into(g)
    lathe([(.0115, 0), (.0115, .026), (.009, .029)], 10, [POLY2, ORANGE], axis='Y', material=METAL).move(
        (0, y + .018, z)).into(g)
    lathe([(.0115, 0), (.0115, .024), (.009, .027)], 10, [POLY2, STEEL2], axis='X', material=METAL).scale(
        (-1, 1, 1)).move((-.017, y, z)).into(g)
    if ring:
        band(at(.09), .0262, length * .05, .0045, y, POLY, sides=12, material=0).into(g)


GLASS_DARK = '#16323f'


# -- science fiction ----------------------------------------------------------

def energy_pistol(g):
    side([(-.072, .020), (-.050, -.008), (-.040, -.026), (.072, -.026), (.092, .000), (.128, .004),
          (.158, .026), (.158, .042), (-.068, .042)], .0178, IVORY, bevel=.005).into(g)
    grip(g, POLY, TEAL)
    guard(g, IVORY, half=.0078)
    trigger(g, TEAL)
    pins(g, [(-.036, .014), (.100, .020)], .0178, TEAL, .0055)
    # emitter: barrel, glowing coils and three prongs
    rod(.0105, .06, .200, .060, STEEL2).into(g)
    for z in (.150, .172):
        band(z, .0125, .013, .0085, .060, CYAN, material=LIGHT).into(g)
    hollow(.186, .216, .0185, .0095, .060, STEEL).into(g)
    for angle in (90, 210, 330):
        a = radians(angle)
        cx, cy = cos(a) * .033, .060 + sin(a) * .033
        tube([(cx * .55, .060 + sin(a) * .018, .120), (cx, cy, .150), (cx, cy, .190),
              (cx * .72, .060 + sin(a) * .024, .222)], [.0085, .0070, .0058, .0032], IVORY, sides=5,
             smooth=2, material=0).into(g)
    g.bone = 'bolt'
    stations = [-.086, -.066, -.020, .060, .112, .134]
    shapes = [(.015, .046, .076), (.022, .036, .086), (.025, .036, .090), (.025, .038, .088),
              (.021, .038, .082), (.014, .042, .072)]
    hull = loft(stations, [octagon(h, a, b, .012) for h, a, b in shapes], IVORY, axis='Z')
    hull.cut((0, .053, 0), (0, 1, 0))
    hull.paint(TEAL, lambda c, n: c.y < .053 and abs(n.y) < .9)
    hull.into(g)
    for s in (-1, 1):
        side([(-.046, .059), (.048, .059), (.060, .074), (-.040, .074)], .004, STEEL, bevel=.001,
             material=METAL, x=s * .0235).into(g)
        for i in range(3):
            side([(-.036 + i * .028, .0630), (-.018 + i * .028, .0630), (-.014 + i * .028, .0700),
                  (-.032 + i * .028, .0700)], .0022, CYAN, bevel=0, material=LIGHT, x=s * .0268).into(g)
    side([(-.084, .076), (-.030, .080), (.050, .084), (.030, .0912), (-.066, .0902)], .0085, TEAL, bevel=.0025).into(g)
    rear_sight(g, -.050, .088, IVORY2, .013, .012, PISTOL_LINE)
    front_sight(g, .098, .080, IVORY2, wings=False, line=PISTOL_LINE)
    box((0, .0945, .0935), (.0034, .0040, .003), CYAN, material=LIGHT).into(g)
    g.bone = 'weapon'
    g.bone = 'magazine'
    rows = [-.150, -.030]
    loft(rows, [superellipse(.0115, .018, 8, .55, (0, grip_axis(y))) for y in rows], TEAL, axis='Y').into(g)
    zc = grip_axis(-.156)
    side([(zc - .032, -.163), (zc + .036, -.163), (zc + .040, -.154), (zc + .030, -.147), (zc - .030, -.147),
          (zc - .035, -.154)], .0196, STEEL, bevel=.004, material=METAL).into(g)
    side([(zc - .022, -.160), (zc + .026, -.160), (zc + .026, -.152), (zc - .022, -.152)], .0206, CYAN,
         bevel=0, material=LIGHT).into(g)
    g.bone = 'weapon'


def plasma_rifle(g):
    shellbody = loft([-.104, -.072, .020, .150, .196],
                     [octagon(.018, .020, .082), octagon(.031, -.008, .098, .016), octagon(.033, -.016, .102, .016),
                      octagon(.030, -.004, .098, .016), octagon(.024, .014, .090)], IVORY, axis='Z')
    shellbody.cut((0, .030, 0), (0, 1, 0))
    shellbody.paint(PURPLE, lambda c, n: c.y < .030 and abs(n.z) < .7)
    for s in (-1, 1):
        recess(shellbody, [(-.030, .044), (.085, .044), (.102, .066), (-.016, .066)], s * .033, .0055,
               VIOLET, .004, PURPLE)
    shellbody.tags = [(p, LIGHT if p == VIOLET else m) for p, m in shellbody.tags]
    shellbody.into(g)
    grip(g, POLY, PURPLE)
    guard(g, IVORY2)
    trigger(g, IVORY2)
    pins(g, [(-.050, .012), (.130, .016)], .0305, PURPLE, .0062)
    # fore-end (support hold) with cooling slots
    hand = loft([.188, .204, .368, .392],
                [octagon(.027, .016, .088), octagon(.033, .010, .092), octagon(.033, .010, .092),
                 octagon(.023, .022, .086)], IVORY2, axis='Z')
    for s in (-1, 1):
        for z in (.222, .262, .302, .342):
            recess(hand, [(z, .034), (z + .014, .034), (z + .026, .068), (z + .012, .068)], s * .033, .006,
                   BORE, .0022, PURPLE)
    hand.into(g)
    band(.196, .030, .018, .014, .052, PURPLE, sides=8, material=0).into(g)
    # accelerator: glowing core between two long prongs, with coils
    rod(.0112, .37, .540, .055, VIOLET, material=LIGHT).into(g)
    for z in (.425, .475, .525):
        band(z, .0165, .022, .0125, .055, STEEL, sides=10).into(g)
        band(z, .0285, .008, .0028, .055, PURPLE, sides=10, material=0).into(g)
    side([(.360, .080), (.540, .086), (.590, .072), (.584, .096), (.530, .112), (.360, .108)], .012, IVORY,
         bevel=.004).into(g)
    side([(.360, .002), (.530, .000), (.584, .016), (.590, .038), (.540, .024), (.360, .030)], .012, IVORY,
         bevel=.004).into(g)
    turned([(.0125, .535), (.019, .548), (.019, .562), (.007, .578), (0, .578)], .055, STEEL2).into(g)
    # top spine and optic
    side([(-.070, .090), (.190, .090), (.170, .110), (-.050, .110)], .016, PURPLE, bevel=.005).into(g)
    dot_sight(g, .10, .108, STEEL, CYAN)
    front_sight(g, .378, .104, STEEL, wings=False)
    # looped stock
    stock = side([(-.090, .092), (-.230, .104), (-.350, .086), (-.360, -.040), (-.318, -.084), (-.270, -.082),
                  (-.160, -.002), (-.090, .004)], .023, IVORY, bevel=.010)
    stock = stock.difference(extrude([(-.312, .050), (-.190, .056), (-.160, .034), (-.200, .012), (-.286, -.046),
                                      (-.316, -.022)], -.05, .05, PURPLE, axis='X', bevel=.009))
    stock.into(g)
    side([(-.367, -.038), (-.346, -.052), (-.340, .086), (-.362, .080)], .026, RUBBER, bevel=.006).into(g)
    for s in (-1, 1):
        side([(-.300, .066), (-.180, .074), (-.182, .082), (-.300, .074)], .0024, VIOLET, bevel=0, material=LIGHT,
             x=s * .0232).into(g)
    g.bone = 'bolt'
    for s in (-1, 1):
        side([(-.060, .072), (.006, .072), (.018, .088), (-.050, .088)], .005, STEEL2, bevel=.0015,
             material=METAL, x=s * .0315).into(g)
    g.bone = 'weapon'
    g.bone = 'magazine'
    cell = side([(.088, .000), (.150, .000), (.168, -.140), (.108, -.148)], .017, STEEL, bevel=.005,
                material=METAL)
    for s in (-1, 1):
        recess(cell, [(.108, -.030), (.140, -.030), (.152, -.122), (.120, -.124)], s * .017, .003, VIOLET,
               .003, PURPLE)
    cell.tags = [(p, LIGHT if p == VIOLET else m) for p, m in cell.tags]
    cell.into(g)
    side([(.100, -.162), (.176, -.156), (.176, -.136), (.104, -.142)], .022, PURPLE, bevel=.005).into(g)
    g.bone = 'weapon'


def heavy_blaster(g):
    body = side([(-.118, .030), (-.084, -.014), (-.040, -.024), (.170, -.024), (.214, .004), (.214, .100),
                 (.180, .112), (-.084, .112), (-.118, .088)], .040, AMBERPAINT, bevel=.010)
    recess(body, [(-.060, -.002), (.160, -.002), (.160, .016), (-.060, .016)], .040, .004, POLY, .003, POLY2)
    recess(body, [(-.060, -.002), (.160, -.002), (.160, .016), (-.060, .016)], -.040, .004, POLY, .003, POLY2)
    body.into(g)
    grip(g, POLY, POLY2)
    guard(g, POLY, half=.009)
    trigger(g, ORANGE)
    # side capacitor drums with glowing windows
    for s in (-1, 1):
        profile = [(0, -.088), (.030, -.088), (.043, -.072), (.043, -.030), (.034, -.022), (.034, .006),
                   (.043, .014), (.043, .060), (.034, .068), (.034, .096), (.043, .104), (.043, .140),
                   (.028, .160), (0, .160)]
        paints = [STEEL, STEEL, STEEL, POLY2, AMBER, POLY2, STEEL, POLY2, AMBER, POLY2, STEEL, STEEL, STEEL]
        materials = [LIGHT if p == AMBER else METAL for p in paints]
        lathe(profile, 10, paints, axis='Z', material=materials).move((s * .074, .062, 0)).into(g)
        tube([(s * .074, .062, .150), (s * .074, .052, .200), (s * .038, .046, .228)], .0105, POLY,
             sides=6, smooth=3).into(g)
    # fore-end (support hold)
    hand = loft([.208, .224, .358, .376],
                [octagon(.029, .016, .098), octagon(.034, .010, .104), octagon(.034, .010, .104),
                 octagon(.028, .016, .100)], POLY, axis='Z')
    for s in (-1, 1):
        for z in (.240, .282, .324):
            recess(hand, [(z, .040), (z + .022, .040), (z + .022, .082), (z, .082)], s * .034, .006, BORE,
                   .003, POLY2)
    hand.into(g)
    # three-barrel cluster with clamp discs and glow coil
    turned([(0, .372), (.074, .372), (.082, .383), (.082, .404), (.070, .414), (0, .414)], .055, STEEL,
           sides=10).into(g)
    for angle in (90, 210, 330):
        a = radians(angle)
        x, y = cos(a) * .038, .055 + sin(a) * .038
        hollow(.39, .684, .0215, .0130, y, STEEL2, x=x, sides=8, depth=.05).into(g)
        band(.668, .0205, .020, .0065, y, STEEL, sides=8, x=x).into(g)
    rod(.026, .40, .600, .055, AMBER, material=LIGHT).into(g)
    turned([(0, .500), (.060, .500), (.068, .510), (.068, .528), (.060, .538), (0, .538)], .055, STEEL,
           sides=10).into(g)
    turned([(0, .596), (.050, .596), (.064, .606), (.064, .622), (.052, .630), (0, .630)], .055, AMBERPAINT,
           sides=10, material=0).into(g)
    # cooling fins, optic, forward sight
    for i in range(5):
        z = -.076 + i * .026
        side([(z, .106), (z + .014, .106), (z + .006, .130), (z - .008, .130)], .028, POLY2, bevel=.003).into(g)
    side([(.060, .106), (.180, .106), (.170, .118), (.068, .118)], .024, STEEL, bevel=.004,
         material=METAL).into(g)
    dot_sight(g, .126, .112, STEEL, REDLIGHT)
    front_sight(g, .352, .100, STEEL)
    # braced stock
    stock = side([(-.110, .096), (-.330, .096), (-.350, .070), (-.350, -.072), (-.306, -.084), (-.190, -.006),
                  (-.096, .000)], .030, POLY, bevel=.010)
    stock = stock.difference(extrude([(-.306, .046), (-.150, .046), (-.170, .018), (-.210, .010), (-.306, -.040)],
                                     -.06, .06, POLY2, axis='X', bevel=.008))
    stock.into(g)
    side([(-.368, -.076), (-.342, -.082), (-.342, .100), (-.362, .100), (-.370, .080)], .036, RUBBER,
         bevel=.008).into(g)
    side([(-.320, .088), (-.150, .088), (-.162, .110), (-.310, .110)], .026, AMBERPAINT, bevel=.008).into(g)
    g.bone = 'bolt'
    side([(.010, .050), (.076, .050), (.090, .070), (.022, .070)], .007, SILVER, bevel=.002, material=METAL,
         x=.0435).into(g)
    g.bone = 'weapon'
    g.bone = 'magazine'
    block = side([(.078, -.010), (.166, -.010), (.172, -.140), (.084, -.140)], .030, STEEL, bevel=.008,
                 material=METAL)
    for s in (-1, 1):
        for y in (-.052, -.090):
            recess(block, [(.096, y - .011), (.154, y - .011), (.154, y + .011), (.096, y + .011)], s * .030,
                   .0035, AMBER, .003, POLY2)
    block.tags = [(p, LIGHT if p == AMBER else m) for p, m in block.tags]
    block.into(g)
    side([(.074, -.162), (.176, -.162), (.180, -.136), (.074, -.136)], .036, POLY, bevel=.007).into(g)
    g.bone = 'weapon'


DESIGNS = {
    'pistol': pistol, 'smg': smg, 'rifle': rifle, 'shotgun': shotgun, 'sniper': sniper,
    'energy-pistol': energy_pistol, 'plasma-rifle': plasma_rifle, 'heavy-blaster': heavy_blaster,
}
