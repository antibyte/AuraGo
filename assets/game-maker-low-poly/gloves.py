"""Sleeves and gloves of the first-person arms (MIT).

The ``fps-arms-v1`` bones, rest pose and arm motion are frozen; the meshes are
free. Both hands translate without rotating in every clip, so each glove is
modelled directly around the weapon hold described in ``armory``:

* bone side ``R`` is the trigger hand: palm on the back strap and +X flank,
  three fingers around the grip, index finger through the guard onto the
  trigger, thumb along the other flank.
* bone side ``L`` is the support hand: palm under the fore-end, fingers around
  its underside, thumb along the flank. It also carries magazines in its palm.
  The pistol clips re-pose its digit bones so it wraps the trigger hand.

Digit bones are only used as rigid carriers of the finger segments.
"""
from math import cos, sin, tau
from mathutils import Vector, Matrix
from solids import Solid, box, loft, superellipse
from armory import grip_axis

RIGHT_HAND = Vector((.12, -.07, .12))
LEFT_HAND = Vector((.12, -.01, .435))
ELBOW = {'R': Vector((.3, -.28, .12)), 'L': Vector((-.3, -.28, .12))}
SHOULDER = {'R': Vector((.32, -.25, -.18)), 'L': Vector((-.32, -.25, -.18))}

STYLES = {
    'arms-modern': dict(sleeve='#66704a', sleeve2='#4d5737', cuff='#3c442b', glove='#8a7050', palm='#5f4d36',
                        finger='#927754', joint='#6a5439', guard='#31383f', strap='#2a2f33', accent='#c8862f'),
    'arms-scifi': dict(sleeve='#2a323e', sleeve2='#232a34', cuff='#cfd4d8', glove='#2b333d', palm='#1f252d',
                       finger='#39434f', joint='#1b2027', guard='#d9dcde', strap='#8e9ba6', accent='#19b8c9'),
}

# -- hand layout (relative to the hand anchor) --------------------------------


def on_grip(x, y, dz):
    """Point given as offset from the raked grip axis, relative to the grip socket."""
    return Vector((x, y, grip_axis(y - .08) - grip_axis(-.08) + dz))


# knuckle, middle joint, end joint, tip
TRIGGER_HAND = {
    1: [on_grip(.031, .020, -.004), on_grip(.027, .019, .034), on_grip(.012, .018, .069), on_grip(-.008, .017, .068)],
    2: [on_grip(.031, -.019, -.004), on_grip(.029, -.021, .030), on_grip(.006, -.023, .043), on_grip(-.022, -.025, .034)],
    3: [on_grip(.031, -.039, -.004), on_grip(.029, -.041, .030), on_grip(.006, -.043, .043), on_grip(-.022, -.045, .033)],
    4: [on_grip(.030, -.058, -.006), on_grip(.028, -.059, .027), on_grip(.007, -.060, .040), on_grip(-.018, -.062, .033)],
    0: [on_grip(.022, .006, -.034), on_grip(-.006, .022, -.040), on_grip(-.027, .020, -.010), on_grip(-.028, .019, .022)],
}
TRIGGER_RADII = {0: .0112, 1: .0096, 2: .0098, 3: .0096, 4: .0086}

SUPPORT_HAND = {
    j: [Vector((-.042, .012, z)), Vector((-.013, .0185, z + .002)), Vector((.021, .019, z + .002)),
        Vector((.045, .044, z))]
    for j, z in ((1, .056), (2, .034), (3, .012), (4, -.010))
}
SUPPORT_HAND[0] = [Vector((-.048, .038, -.004)), Vector((-.050, .064, .022)), Vector((-.047, .072, .050)),
                   Vector((-.045, .074, .076))]
SUPPORT_RADII = {0: .0112, 1: .0098, 2: .0102, 3: .0096, 4: .0086}

# Pistol hold: the palm closes up to the trigger hand, the fingers wrap over it.
PALM_SHIFT = Vector((.030, 0, 0))


def _wrap(y):
    axis_z = -.04 + .287 * (y - .005)
    return [Vector((x, y, axis_z + dz)) for x, dz in ((-.002, .052), (.024, .069), (.056, .067), (.080, .046))]


PISTOL_HOLD = {j: _wrap(y) for j, y in ((1, -.017), (2, -.036), (3, -.055), (4, -.074))}
PISTOL_HOLD[0] = [None, Vector((-.020, .062, .024)), Vector((.004, .064, .047)), Vector((.008, .066, .073))]


def _frame(a, b, c, d):
    u = (b - a).normalized()
    n = (b - a).cross(d - c)
    n = (n - u * n.dot(u)).normalized()
    return Matrix((u, n, u.cross(n))).transposed()


def pistol_digits(rest, blend):
    """Rest-space (head, tail, rotation) of the support-hand digit bones.

    ``rest`` maps bone name to (head, tail); ``blend`` 0 is the fore-end hold,
    1 the two-handed pistol hold.
    """
    result = {}

    def place(name, turn, source, target):
        head, tail = rest[name]
        moved = target + turn @ (head - source)
        turn = Matrix.Identity(3).to_quaternion().slerp(turn.to_quaternion(), blend).to_matrix()
        head_now = head.lerp(moved, blend)
        result[name] = (head_now, head_now + turn @ (tail - head), turn)

    shift = Matrix.Identity(3)
    place('digit_0_L', shift, LEFT_HAND, LEFT_HAND + PALM_SHIFT)
    for j in range(5):
        old = [LEFT_HAND + p for p in SUPPORT_HAND[j]]
        new = [None if p is None else LEFT_HAND + p for p in PISTOL_HOLD[j]]
        if j == 0:   # thumb: only the free end turns, its base rides with the palm
            turn = _frame(new[1], new[2], new[2], new[3]) @ _frame(old[1], old[2], old[2], old[3]).transposed()
            place('digit_0_L_tip', turn, old[1], new[1])
            continue
        turn = _frame(new[0], new[1], new[2], new[3]) @ _frame(old[0], old[1], old[2], old[3]).transposed()
        place(f'digit_{j}_L', turn, old[0], new[0])
        turn = _frame(new[1], new[2], new[2], new[3]) @ _frame(old[1], old[2], old[2], old[3]).transposed()
        place(f'digit_{j}_L_tip', turn, old[1], new[1])
    return result


# -- mesh ---------------------------------------------------------------------

def sweep(rows, sides, paint, caps=True):
    """Tube through ``rows`` of (centre, radius, weights[, paint]) with smooth transported frames."""
    points = [Vector(r[0]) for r in rows]
    tangents = []
    for i in range(len(points)):
        a, b = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
        tangents.append((b - a).normalized())
    side = tangents[0].orthogonal().normalized()
    verts, weights, faces, paints = [], [], [], []
    for i, (row, t) in enumerate(zip(rows, tangents)):
        if i:
            side = tangents[i - 1].rotation_difference(t) @ side
        up = t.cross(side).normalized()
        for k in range(sides):
            a = tau * (k + .5) / sides
            verts.append(points[i] + side * (row[1] * cos(a)) + up * (row[1] * sin(a)))
            weights.append(dict(row[2]))
    for i in range(len(rows) - 1):
        for k in range(sides):
            faces.append((i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides,
                          (i + 1) * sides + k))
            paints.append(rows[i][3] if len(rows[i]) > 3 else paint)
    if caps:
        faces += [tuple(reversed(range(sides))), tuple(range(len(verts) - sides, len(verts)))]
        paints += [rows[0][3] if len(rows[0]) > 3 else paint, rows[-2][3] if len(rows[-2]) > 3 else paint]
    return Solid(verts, faces, paints, 0, weights).recalc_weighted()


def bound(solid, bone, material=None):
    """Give every vertex of a plain solid the same bone or weight table."""
    weights = bone if isinstance(bone, dict) else {bone: 1}
    solid.weights = [dict(weights) for _ in solid.verts]
    if material is not None:
        solid.tags = [(p, material) for p, _ in solid.tags]
    return solid


def _recalc_weighted(self):
    weights = self.weights
    self.recalc()
    self.weights = weights
    return self


Solid.recalc_weighted = _recalc_weighted


def finger(g, path, radius, bones, style, armoured):
    """Two rigid glove segments with swelling knuckles and a rounded tip."""
    k, a, b, tip = path
    r = radius
    first, second = bones
    w = {first: 1}
    sweep([(k, r * 1.08, w), (k.lerp(a, .3), r * .98, w), (k.lerp(a, .82), r * .95, w), (a, r * 1.05, w),
                 (a + (a - k).normalized() * r * .55, r * .62, w)], 6, style['finger']).into(g)
    w = {second: 1}
    end = (tip - b).normalized()
    sweep([(a - (b - a).normalized() * r * .25, r * .8, w, style['joint']),
           (a.lerp(b, .2), r * 1.0, w), (a.lerp(b, .7), r * .9, w), (b, r * 1.02, w, style['joint']),
           (b.lerp(tip, .55), r * .93, w, style['palm']),
           (tip, r * .84, w, style['palm']), (tip + end * r * .7, r * .42, w, style['palm'])],
          6, style['finger']).into(g)


def plate(g, start, end, outward, lift, width, thick, bone, paint, material=1, soft=True):
    """Low armour plate lying along a finger segment on its outer side."""
    along = (end - start).normalized()
    out = (outward - along * outward.dot(along)).normalized()
    side = along.cross(out)
    matrix = Matrix((side, out, along)).transposed()
    length = (end - start).length
    shape = box((0, 0, 0), (width, thick, length * .66), paint, bevel=min(thick, width) * .3 if soft else 0, material=material)
    shape.transform(matrix, (start + end) / 2 + out * lift)
    bound(shape, bone).into(g)


def trigger_glove(g, style, armoured):
    anchor = RIGHT_HAND
    hand = 'hand_R'
    ring = [(.0185, .010), (.0182, -.018), (.012, -.0295), (-.006, -.0302), (-.012, -.043), (.010, -.053),
            (.034, -.043), (.042, -.018), (.040, .006), (.030, .012)]
    rows = [(.034, .80, -.014), (.022, 1.0, -.004), (-.015, 1.0, 0), (-.050, 1.0, 0), (-.068, .84, .002),
            (-.076, .58, .004)]
    rings = []
    for y, scale, shift in rows:
        zc = on_grip(0, y, 0).z
        rings.append([(anchor.x + .008 + (x - .008) * scale, anchor.z + zc - .016 + (z + .016) * scale)
                      for x, z in ring])
    palm = loft([anchor.y + y for y, _, _ in rows], rings, style['glove'], axis='Y')
    palm.paint(style['palm'], lambda c, n: n.x < -.3 or n.z < -.85)
    bound(palm, hand).into(g)
    for j, path in TRIGGER_HAND.items():
        path = [anchor + p for p in path]
        finger(g, path, TRIGGER_RADII[j], (f'digit_{j}_R', f'digit_{j}_R_tip'), style, armoured)
        if j:
            out = Vector((1, 0, .25))
            plate(g, path[0] - (path[1] - path[0]) * .25, path[0] + (path[1] - path[0]) * .45, out,
                  TRIGGER_RADII[j] * 1.02, .0145, .0065, f'digit_{j}_R', style['guard'])
            if armoured and j > 1:
                plate(g, path[0].lerp(path[1], .45), path[1], out, TRIGGER_RADII[j] * .98, .013, .005,
                      f'digit_{j}_R', style['guard'], soft=False)
    # back-of-hand panel
    a = anchor + on_grip(.040, -.020, -.034)
    b = anchor + on_grip(.042, -.020, -.004)
    plate(g, a - (b - a) * .25, b + (b - a) * .2, Vector((1, .1, -.1)), .0025, .050, .008, hand,
          style['guard' if armoured else 'glove'], 1 if armoured else 0)
    if armoured:
        for y in (-.006, -.036):
            strip = box((0, 0, 0), (.004, .0045, .032), style['accent'], material=3)
            strip.move(anchor + on_grip(.0485, y, -.019))
            bound(strip, hand).into(g)


def support_glove(g, style, armoured):
    anchor = LEFT_HAND
    palm_bone = 'digit_0_L'
    ring = [(-.038, .056), (-.052, .052), (-.064, .026), (-.058, .000), (-.038, -.012), (-.024, -.002),
            (-.030, .014), (-.037, .030), (-.0365, .046)]
    rows = [(-.030, .62), (-.020, .90), (.000, 1.0), (.050, 1.0), (.064, .88), (.071, .62)]
    rings = [[(anchor.x - .046 + (x + .046) * s, anchor.y + .022 + (y - .022) * s) for x, y in ring]
             for _, s in rows]
    palm = loft([anchor.z + z for z, _ in rows], rings, style['glove'], axis='Z')
    palm.paint(style['palm'], lambda c, n: n.x > .5 and n.y > -.3)
    bound(palm, palm_bone).into(g)
    for j, path in SUPPORT_HAND.items():
        path = [anchor + p for p in path]
        finger(g, path, SUPPORT_RADII[j], (f'digit_{j}_L', f'digit_{j}_L_tip'), style, armoured)
        if j:
            out = Vector((-.45, -1, 0))
            plate(g, path[0] - (path[1] - path[0]) * .15, path[0].lerp(path[1], .65), out,
                  SUPPORT_RADII[j] * 1.0, .0145, .0065, f'digit_{j}_L', style['guard'])
            if armoured:
                plate(g, path[1].lerp(path[2], .1), path[2].lerp(path[1], .1), Vector((0, -1, 0)),
                      SUPPORT_RADII[j] * .94, .013, .005, f'digit_{j}_L_tip', style['guard'], soft=False)
    plate(g, anchor + Vector((-.064, .022, -.020)), anchor + Vector((-.064, .022, .052)), Vector((-1, -.25, 0)),
          .001, .030, .008, palm_bone, style['guard' if armoured else 'glove'], 1 if armoured else 0)
    if armoured:
        for y in (.012, .034):
            strip = box((0, 0, 0), (.0045, .004, .050), style['accent'], material=3)
            strip.move(anchor + Vector((-.0685, y, .016)))
            bound(strip, palm_bone).into(g)


def arm(g, side, style, armoured):
    """One continuous sleeve from the shoulder into the glove."""
    shoulder, elbow = SHOULDER[side], ELBOW[side]
    upper, fore = 'arm_' + side, 'fore_' + side
    if side == 'R':
        anchor, hand = RIGHT_HAND, 'hand_R'
        wrist = anchor + Vector((.047, -.056, -.033))
        inner = anchor + Vector((.024, -.030, -.040))
    else:
        anchor, hand = LEFT_HAND, 'digit_0_L'
        wrist = anchor - (LEFT_HAND - elbow).normalized() * .084
        inner = anchor + Vector((-.047, .012, -.010))
    at = lambda t: elbow.lerp(wrist, t) + Vector((0, 0, -.012 * sin(t * 3.1416)))
    a = {upper: 1}

    def w(t):
        """Forearm weights: the gloves only translate, so the sleeve hands over
        to the hand bone towards the wrist and the cuff never leaves the glove."""
        share = round(min(1, max(0, t / .80)), 3)
        return {fore: 1 - share, hand: share} if share < 1 else {hand: 1}
    sleeve, dark = style['sleeve'], style['sleeve2']
    rows = [(shoulder, .050, a), (shoulder.lerp(elbow, .12), .074, a), (shoulder.lerp(elbow, .45), .064, a),
            (shoulder.lerp(elbow, .68), .058, a, dark), (shoulder.lerp(elbow, .76), .066, a),
            (shoulder.lerp(elbow, .86), .055, {upper: .82, fore: .18}, dark), (elbow, .064, {upper: .5, fore: .5}),
            (at(.10), .053, {upper: .18, fore: .70, hand: .12}, dark), (at(.17), .061, w(.17)), (at(.27), .053, w(.27), dark), (at(.34), .057, w(.34)),
            (at(.55), .048, w(.55)), (at(.64), .050, w(.64), dark), (at(.69), .0455, w(.69)), (at(.74), .049, w(.74), dark),
            (at(.76), .043, w(.76))]
    sweep(rows, 10, sleeve).into(g)
    # cuff, strap and the glove's wrist, blending onto the hand
    cuff = [(at(.735), .046, w(.735)), (at(.750), .0505, w(.750)), (at(.800), .0495, w(.800), style['strap']),
            (at(.815), .0485, w(.815)), (at(.835), .042, w(.835))]
    sweep(cuff, 10, style['cuff']).into(g)
    neck = [(at(.79), .0360, w(.79)), (at(.87), .0340, w(.87)), (at(.92), .0352, w(.92), style['strap']),
            (at(.985), .0345, w(.985), style['strap']), (wrist, .0315, w(1)), (wrist.lerp(inner, .5), .030, w(1)),
            (inner, .024, w(1))]
    sweep(neck, 8, style['glove']).into(g)
    # buckle / wrist unit on top of the strap
    top = at(.955)
    along = (wrist - elbow).normalized()
    up = Vector((0, 1, 0)) - along * along.y
    up.normalize()
    matrix = Matrix((along.cross(up), up, along)).transposed()
    if not armoured:
        buckle = box((0, 0, 0), (.026, .011, .022), style['guard'], bevel=.003, material=1)
        buckle.transform(matrix, top + up * .036)
        bound(buckle, hand).into(g)
        # shoulder pocket patch and elbow reinforcement
        mid = at(.42)
        patch = box((0, 0, 0), (.052, .012, .085), dark, bevel=.004).transform(matrix, mid + up * .0495)
        bound(patch, w(.42)).into(g)
        tab = box((0, 0, 0), (.030, .006, .022), style['accent'], bevel=.002).transform(matrix, mid + up * .0565)
        bound(tab, w(.42)).into(g)
    else:
        bracer = [(at(.20), .050, w(.20)), (at(.24), .066, w(.24)), (at(.36), .065, w(.36), style['strap']), (at(.39), .0605, w(.39)),
                  (at(.43), .064, w(.43)), (at(.64), .056, w(.64), style['strap']), (at(.68), .046, w(.68))]
        sweep(bracer, 8, style['guard']).into(g)
        for lean in (-.55, .55):
            direction = (up + along.cross(up) * lean).normalized()
            line = [(at(t) + direction * r, .0046, w(t)) for t, r in ((.245, .0625), (.36, .0615), (.43, .0610),
                                                                    (.62, .0535))]
            glow = sweep(line, 4, style['accent'])
            glow.tags = [(p, 3) for p, _ in glow.tags]
            glow.into(g)
        unit = box((0, 0, 0), (.036, .014, .040), style['guard'], bevel=.005, material=1)
        unit.transform(matrix, top + up * .036)
        bound(unit, hand).into(g)
        lamp = box((0, 0, 0), (.018, .004, .016), style['accent'], material=3).transform(matrix, top + up * .0445)
        bound(lamp, hand).into(g)
        elbow_cap = [(shoulder.lerp(elbow, .80), .058, a), (shoulder.lerp(elbow, .92), .072, a),
                     (elbow, .074, {upper: .5, fore: .5}), (at(.08), .069, w(.08)), (at(.14), .056, w(.14))]
        sweep(elbow_cap, 8, style['guard']).into(g)


def build(g, design):
    style, armoured = STYLES[design], design == 'arms-scifi'
    for side in 'LR':
        arm(g, side, style, armoured)
    trigger_glove(g, style, armoured)
    support_glove(g, style, armoured)
