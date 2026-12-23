"""Shared anatomy parts and motion for the sculpted animals (MIT).

Parts (paws, hooves, limbs, eyes, ears, tails) are separate ``solids.Solid``
objects fitted to a ``sculpt.Body`` skin. ``quad_pose`` drives the common
four-legged rig; every species passes its own numbers, so gait, rest pose,
feeding and attack differ. Author coordinates: metres, +Y up, +Z forward.
"""
from math import sin, cos, pi, tau, atan2
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from characters import two_bone
from sculpt import split
from solids import Solid, loft, lathe, tube, mirrored_ring, spline, tone

SIDES = (('L', -1), ('R', 1))
# clip speeds are fixed by characters.animate for every animal
WALK_SPEED, RUN_SPEED, WALK_TIME, RUN_TIME = .825, 1.22, 31 / 30, .7


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def bump(t, start, peak, end):
    """0 -> 1 -> 0 envelope."""
    return smooth((t - start) / (peak - start)) if t < peak else 1 - smooth((t - peak) / (end - peak))


# -- skeleton ----------------------------------------------------------------

def quad_bones(trunk, tail, front, back):
    """The shared quadruped hierarchy.

    trunk: dict of (head, tail) for pelvis spine neck head jaw; tail: three
    points; front/back: four joints of the right leg (x > 0).
    """
    bones = [('pelvis', *trunk['pelvis'], None), ('spine', *trunk['spine'], 'pelvis'),
             ('neck', *trunk['neck'], 'spine'), ('head', *trunk['head'], 'neck'),
             ('jaw', *trunk['jaw'], 'head'), ('tail', tail[0], tail[1], 'pelvis'),
             ('tail_tip', tail[1], tail[2], 'tail')]
    for pair, joints in (('front', front), ('back', back)):
        for side, s in SIDES:
            parent = 'spine' if pair == 'front' else 'pelvis'
            points = [(x * s, y, z) for x, y, z in joints]
            for name, a, b in zip(('upper', 'lower', 'foot'), points, points[1:]):
                bones.append(('%s_%s_%s' % (pair, side, name), a, b, parent))
                parent = '%s_%s_%s' % (pair, side, name)
    return bones


# -- coat --------------------------------------------------------------------

def paint_field(skin, field, paint, where=None):
    """Cut the skin along ``field == 0`` and paint the negative side."""
    skin = split(skin, field)
    values = field(np.array([tuple(skin.center(i)) for i in range(len(skin.faces))]))
    for i, (old, material) in enumerate(skin.tags):
        if values[i] < 0 and (where is None or where(skin.center(i), skin.normal(i))):
            skin.tags[i] = (paint, material)
    return skin


def cuts(skin, *planes):
    """Split along straight lines (field functions) so later paints are crisp."""
    for field in planes:
        skin = split(skin, field)
    return skin


def tidy(skin):
    """Drop flaps: faces that lie exactly on each other (decimation leftovers)."""
    keys = [tuple(sorted(tuple(round(c, 4) for c in skin.verts[i]) for i in f)) for f in skin.faces]
    count = {}
    for key in keys:
        count[key] = count.get(key, 0) + 1
    keep = [i for i, key in enumerate(keys) if count[key] == 1]
    skin.faces = [skin.faces[i] for i in keep]
    skin.tags = [skin.tags[i] for i in keep]
    return skin


# -- swept parts -------------------------------------------------------------

def _frames(points):
    result = []
    count = len(points)
    for i in range(count):
        d = (points[min(i + 1, count - 1)] - points[max(i - 1, 0)]).normalized()
        side = Vector((1, 0, 0)) - d * d.x
        if side.length < .3:
            side = Vector((0, 0, 1)) - d * d.z
        side.normalize()
        result.append((side, d.cross(side).normalized()))
    return result


def sweep(rings, sides=8):
    """Loft along a free path. rings: (point, side radius, depth radius, paint, weights).

    ``paint`` colours the band that starts at its ring.
    """
    points = [Vector(r[0]) for r in rings]
    verts, weights, faces, paints = [], [], [], []
    for (_, rx, rz, _, weight), p, (side, up) in zip(rings, points, _frames(points)):
        for k in range(sides):
            a = tau * (k + .5) / sides
            verts.append(p + side * (rx * cos(a)) + up * (rz * sin(a)))
            weights.append(dict(weight))
    for i in range(len(rings) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
            paints.append(rings[i][3])
    faces += [tuple(reversed(range(sides))), tuple(range(len(verts) - sides, len(verts)))]
    paints += [rings[0][3], rings[-2][3]]
    return Solid(verts, faces, paints, weights=weights).recalc_keep()


def _recalc_keep(self):
    """``recalc`` without losing the vertex weights (vertex order is unchanged)."""
    weights = self.weights
    self.recalc()
    self.weights = weights
    return self


Solid.recalc_keep = _recalc_keep


def limb(joints, rows, bones, sides=8):
    """A leg as one continuous surface over three bones.

    joints: the four rest joints (right side, mirrored by the caller through
    ``s``); rows: (segment, fraction, side radius, depth radius, paint[, dz])
    from the top down; bones: the three bone names.
    """
    rings = []
    for row in rows:
        segment, f, rx, rz, paint = row[:5]
        dz = row[5] if len(row) > 5 else 0
        p = Vector(joints[segment]).lerp(Vector(joints[segment + 1]), f) + Vector((0, 0, dz))
        weight = {bones[segment]: 1.0}
        near = min(.5, max(0, (.22 - f) / .44)) if segment else 0
        if near:
            weight = {bones[segment]: 1 - near, bones[segment - 1]: near}
        far = min(.5, max(0, (f - .78) / .44)) if segment < 2 else 0
        if far:
            weight = {bones[segment]: 1 - far, bones[segment + 1]: far}
        rings.append((p, rx, rz, paint, weight))
    return sweep(rings, sides)


def haunch(body, side, s, joints, top, stifle, hock, blend):
    """Hind quarter as part of the trunk skin: broad thigh, full stifle, tapering gaskin.

    joints: hip, knee and hock of the right leg; top/stifle/hock: (side, depth)
    radii at the hip, at the knee and two thirds down the gaskin.
    """
    hip, knee, heel = (Vector((x * s, y, z)) for x, y, z in joints)
    # The flesh sits behind the bone at the knee and ahead of the hock tendon.
    knee = knee + Vector((0, 0, -stifle[1] * .28))
    upper, lower = 'back_%s_upper' % side, 'back_%s_lower' % side
    body.segment(tuple(hip.lerp(knee, .08)), tuple(hip.lerp(knee, .92)), top, stifle, upper, blend)
    body.segment(tuple(knee), tuple(knee.lerp(heel, .62)), (stifle[0] * .9, stifle[1] * .84), hock, lower, blend * .6)


def shank(rows):
    """The part of a hind leg that shows below a haunch: starts inside the gaskin."""
    lower = [row for row in rows if row[0] > 1 or (row[0] == 1 and row[1] > .3)]
    first = lower[0]
    return [(1, .3, first[2] * .92, first[3] * .92, first[4])] + lower


def legs(g, front, back, front_rows, back_rows, sides=8):
    for pair, joints, rows in (('front', front, front_rows), ('back', back, back_rows)):
        for side, s in SIDES:
            points = [(x * s, y, z) for x, y, z in joints]
            names = ['%s_%s_%s' % (pair, side, n) for n in ('upper', 'lower', 'foot')]
            limb(points, rows, names, sides).into(g)


def brush(path, radii, paint, sides=8, flat=1.0, steps=2, root='pelvis', split_at=.5, band=.16,
          dorsal=None):
    """Tail-like sweep weighted over tail -> tail_tip. ``paint``: f(t) or a colour."""
    points = spline(path, steps)
    lengths = [0.0]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    rings = []
    for i, p in enumerate(points):
        t = lengths[i] / lengths[-1]
        x = t * (len(radii) - 1)
        k = min(int(x), len(radii) - 2)
        r = radii[k] + (radii[k + 1] - radii[k]) * (x - k)
        blend = smooth((t - split_at + band) / (2 * band))
        weight = {'tail': 1 - blend, 'tail_tip': blend}
        if root and t < .12:
            weight = {root: .5, 'tail': .5}
        next_t = lengths[min(i + 1, len(points) - 1)] / lengths[-1]
        colour = paint if isinstance(paint, str) else paint((t + next_t) / 2)
        rings.append((p, r, r * flat, colour, {k: v for k, v in weight.items() if v > .001}))
    part = sweep(rings, sides)
    if dorsal:                                  # (paint, last t): stripe along the top
        for i in range((len(rings) - 1) * sides):
            if sin(tau * (i % sides + 1) / sides) < -.6 and i // sides < dorsal[1] * (len(rings) - 1):
                part.tags[i] = (dorsal[0], 0)
    return part


def tufts(skin, spots, paint=None, width=.04, flat=.4):
    """Fur locks standing off the skin, mirrored to both sides.

    spots: (ray start, ray aim, growth vector, length); ``paint`` None takes
    the colour of the face the lock grows from.
    """
    tree = BVHTree.FromPolygons(skin.verts, skin.faces)
    result = Solid()
    for start, aim, grow, length in spots:
        origin = Vector(start)
        point, normal, index, _ = tree.ray_cast(origin, Vector(aim) - origin)
        if point is None:
            continue
        colour = paint or skin.tags[index][0]
        direction = (Vector(grow).normalized() + normal * .28).normalized()
        base = point - normal * width * .2
        lock = tube([base, base + direction * length * .55 - normal * width * .04, base + direction * length],
                    [width / 2, width * .34, width * .03], colour, sides=4, flat=flat)
        result.add(lock)
        result.add(lock.mirrored())
    return result


# -- feet --------------------------------------------------------------------

def paw(x, z, width, length, height, paint, toes=3, claw=None):
    """Rounded paw with toe lobes and a flat sole on the ground.

    ``z`` is the foot bone's tip; the paw reaches about ``.55 * length`` forward.
    """
    w, L, h = width / 2, length, height
    main = loft([-.46 * L, -.2 * L, .14 * L, .32 * L],
                [mirrored_ring([(0, 0), (w * f, 0), (w * f * 1.05, t * .48), (w * f * .72, t), (0, t * 1.08)])
                 for f, t in ((.68, h * .66), (.96, h), (1.0, h * .80), (.86, h * .58))], paint)
    step = 2 * w * .9 / toes
    for i in range(toes):
        dx = (i - (toes - 1) / 2) * step
        inner = 1 - abs(i - (toes - 1) / 2) / toes
        reach = .36 * L + .2 * L * inner + .004 * L * i
        r = step * .52
        toe = loft([.18 * L + .006 * L * i, reach, reach + .1 * L],
                   [[(-r * .72, 0), (r * .72, 0), (r, t * .55), (r * .5, t), (-r * .5, t), (-r, t * .55)]
                    for t in (h * .62, h * .48, h * .28)], paint)
        main.add(toe.move((dx, 0, 0)))
        if claw:
            main.add(tube([(dx, h * .24, reach + .075 * L), (dx, h * .17, reach + .17 * L),
                           (dx, .002, reach + .22 * L)], [r * .34, r * .2, r * .03], claw, sides=3))
    return main.move((x, 0, z))


def hoof(x, z, width, length, height, paint, cloven=False):
    """Hoof wall flaring to the ground; cloven hoofs show two toes."""
    parts = []
    halves = ((-width * .25, width * .25), (width * .25, width * .25)) if cloven else ((0, width / 2),)
    gap = width * .035
    for centre, half in halves:
        rings, stations = [], []
        for f, scale, forward in ((0, 1.1, .1), (.3, 1.04, .07), (1.0, .8, -.05)):
            rx, rz = (half - gap if cloven else half) * scale, length / 2 * scale
            stations.append(f * height)
            rings.append([(centre + rx * u, forward * length + rz * v) for u, v in
                          ((-.55, -1), (.55, -1), (1, -.35), (.95, .45), (.45, 1.05), (-.45, 1.05),
                           (-.95, .45), (-1, -.35))])
        parts.append(loft(stations, rings, paint, axis='Y'))
    result = parts[0]
    for other in parts[1:]:
        result.add(other)
    return result.move((x, 0, z))


# -- face --------------------------------------------------------------------

def _facing(look):
    side = look.cross(Vector((0, 1, 0))).normalized()
    up = side.cross(look).normalized()
    return side, up, Matrix((side, up, look)).transposed()


def eye(skin, start, aim, look, radius, ball='#1d1718', iris=None, pupil=None, sink=.3, glint=True):
    """Glossy eye seated where the ray start -> aim meets the skin (right side).

    Returns the pair of eyes. ``iris`` gives an iris ring around a dark pupil
    (``pupil``: (width, height) as fraction of the radius).
    """
    point, _ = skin.hit(start, Vector(aim) - Vector(start))
    assert point is not None, 'eye ray misses the skin'
    look = Vector(look).normalized()
    centre = point - look * radius * sink
    result = Solid()
    for s in (1, -1):
        d = Vector((look.x * s, look.y, look.z))
        c = Vector((centre.x * s, centre.y, centre.z))
        side, up, turn_to = _facing(d)
        k = radius / .032
        orb = lathe([(0, -.014 * k), (.030 * k, -.006 * k), (.032 * k, .006 * k), (.023 * k, .018 * k),
                     (0, .022 * k)], 12, iris or ball, axis='Z')
        orb.transform(turn_to, c)
        result.add(orb)
        tip = .022 * k
        if iris:
            w, h = pupil or (.45, .45)
            dot = lathe([(0, -.005 * k), (.032 * k, 0), (0, .0052 * k)], 8, ball, axis='Z')
            dot.scale((w, h, 1)).transform(turn_to, c + d * (tip - .001 * k))
            result.add(dot)
            tip += .0035 * k
        if glint:
            light = lathe([(0, 0), (.0095 * k, .002 * k), (0, .007 * k)], 6, '#fbfbf5', axis='Z')
            corner = up * radius * .34 + Vector((radius * .2, 0, 0))
            light.transform(turn_to, c + d * (tip - .005 * k) + corner)
            result.add(light)
    return result


def ear(base, tip, width, thick, front, outer, inner, shape='point', curl=.12, lean=0):
    """Cupped ear from base to tip; ``front`` is where the inner side looks."""
    base, tip = Vector(base), Vector(tip)
    axis = tip - base
    forward = Vector(front)
    forward = (forward - axis.normalized() * forward.dot(axis.normalized())).normalized()
    across = axis.normalized().cross(forward).normalized()
    profile = {'point': (.86, 1.0, .84, .6, .33, .05), 'leaf': (.42, .8, 1.0, .9, .6, .12),
               'round': (.82, 1.0, 1.02, .93, .72, .36)}[shape]
    section = ((-1, 0), (-.55, -1), (.55, -1), (1, 0), (.6, -.12), (-.6, -.12))
    verts, faces, paints = [], [], []
    for i, f in enumerate(profile):
        t = i / (len(profile) - 1)
        centre = base + axis * t + forward * (curl * axis.length * t * t) + across * (lean * axis.length * t * t)
        verts += [centre + across * (width / 2 * f * u) + forward * (thick * (.4 + .6 * f) * v)
                  for u, v in section]
    for i in range(len(profile) - 1):
        for k in range(6):
            a, b = i * 6 + k, i * 6 + (k + 1) % 6
            faces.append((a, b, b + 6, a + 6))
            paints.append(inner if k == 4 else outer)
    faces += [(5, 4, 3, 2, 1, 0), tuple(range(len(verts) - 6, len(verts)))]
    paints += [outer, outer]
    return Solid(verts, faces, paints).recalc()


def nose(centre, width, height, depth, paint):
    """Faceted nose leather, broad on top."""
    x, y, z = centre
    w, h = width / 2, height / 2
    rows = [(-.5, .78, .8), (.12, 1.0, 1.0), (.5, .7, .72)]
    return loft([z + depth * d for d, _, _ in rows],
                [[(x - w * fw * .5, y - h * fh), (x + w * fw * .5, y - h * fh), (x + w * fw, y + h * fh * .2),
                  (x + w * fw * .7, y + h * fh), (x - w * fw * .7, y + h * fh), (x - w * fw, y + h * fh * .2)]
                 for _, fw, fh in rows], paint)


def jaw(rows, paint, inside_paint='#6e2a30', skin=None, lap=.006):
    """Lower jaw. rows: (z, half width, depth, top y) from the throat forwards.

    With ``skin`` the mouth is closed: every row is raised or lowered until its
    top sits ``lap`` inside the underside of the muzzle.
    """
    if skin:
        seated, shift = [], 0.0
        for z, w, d, y in rows:
            point, _ = skin.hit((0, y - d * 3, z), (0, 1, 0))
            if point and abs(point.y + lap - y) < d * 3:
                shift = point.y + lap - y
            seated.append((z, w, d, y + shift))
        rows = seated
    part = loft([r[0] for r in rows],
                [[(-w * .5, y - d), (w * .5, y - d), (w, y - d * .45), (w * .9, y), (0, y + .002),
                  (-w * .9, y), (-w, y - d * .45)] for z, w, d, y in rows], paint)
    part.paint(inside_paint, lambda c, n: n.y > .75)
    return part


def horn(path, radii, paint, tip=None, sides=7, smooth_steps=3, flat=1.0):
    part = tube(path, radii, paint, sides=sides, smooth=smooth_steps, flat=flat)
    if tip:
        count = (len(part.verts) // sides) - 1
        for i in range(len(part.faces)):
            if i // sides >= count * .72 and i < count * sides or i == len(part.faces) - 1:
                part.tags[i] = (tip, 0)
    return part


# -- skinning in numpy (ground contact of posed models) ----------------------

class Skin:
    """Linear blend skinning of the built mesh, identical to the exported rig."""

    def __init__(self, g, bones):
        verts, weights = [], []
        for part in g.parts.values():
            verts += part['vertices']
            weights += part['weights']
        self.verts = np.array(verts, float)
        self.rest = {n: (Vector(a), Vector(b)) for n, a, b, p in bones}
        self.table = {}
        for name in self.rest:
            index = [i for i, w in enumerate(weights) if name in w]
            if index:
                self.table[name] = (np.array(index), np.array([weights[i][name] for i in index]))
        total = np.zeros(len(verts))
        for index, amount in self.table.values():
            total[index] += amount
        self.total = np.maximum(total, 1e-9)

    def pose(self, points):
        result = np.zeros_like(self.verts)
        for name, (index, amount) in self.table.items():
            a, b = self.rest[name]
            item = points[name]
            head, tail = item[0], item[1]
            direction = b - a
            if len(item) > 2:
                whole = item[2]
                rotation = (whole @ direction).rotation_difference(tail - head).to_matrix() @ whole
            else:
                rotation = direction.rotation_difference(tail - head).to_matrix()
            moved = (self.verts[index] - np.array(a)) @ np.array(rotation).T + np.array(head)
            result[index] += moved * amount[:, None]
        return result / self.total[:, None]

    def low(self, points, bones=None):
        """Lowest posed height, optionally of the vertices led by ``bones``."""
        height = self.pose(points)[:, 1]
        if bones:
            amount = np.zeros(len(self.verts))
            for name in bones:
                if name in self.table:
                    index, w = self.table[name]
                    amount[index] += w
            height = height[amount > .6]
        return float(height.min()) if height.size else 0.0

    def belly(self):
        """Lowest rest height of the trunk (where a lying animal rests)."""
        amount = np.zeros(len(self.verts))
        for name in ('spine', 'pelvis'):
            if name in self.table:
                index, w = self.table[name]
                amount[index] += w
        return float(self.verts[amount > .7][:, 1].min())


# -- motion ------------------------------------------------------------------

def turn(points, names, pivot, angle, axis='X'):
    if not angle:
        return
    matrix = Matrix.Rotation(angle, 3, axis)
    for n in names:
        a, b = points[n]
        points[n] = (pivot + matrix @ (a - pivot), pivot + matrix @ (b - pivot))


HEAD = ('neck', 'head', 'jaw')
WALK_PHASE = {'back_L': 0, 'front_L': .25, 'back_R': .5, 'front_R': .75}


def quad_pose(skin, p):
    """Pose function for a quadruped from the species numbers ``p``.

    walk/run: (cycles per clip, stance fraction, lift height, phases);
    lie: {'front'/'back': (ankle x factor, ankle y, ankle z from the hip,
    foot swing angle, bend vector), neck, head, tail, sink};
    eat: (head angle per neck angle, front crouch, mouth height);
    tail: (idle wag, idle beats, walk wag, run raise, idle raise).
    """
    belly = skin.belly()

    def pose(bones, action, t):
        rest = {n: (Vector(a), Vector(b)) for n, a, b, parent in bones}
        phase = t * tau
        moving = action in ('walk', 'run')
        h = rest['front_R_upper'][0].y            # shoulder joint height: the size unit
        front_z, back_z = rest['front_R_upper'][0].z, rest['back_R_upper'][0].z
        lie_f = lie_b = 0.0
        if action == 'rest_idle':
            lie_f = lie_b = 1.0
        elif action in ('rest_down', 'rest_up'):
            u = t if action == 'rest_down' else 1 - t
            order = p['lie'].get('first', 'front')
            early, late = smooth(u / .72), smooth((u - .28) / .72)
            lie_f, lie_b = (early, late) if order == 'front' else (late, early)

        lift_f = lift_b = shift = neck = head = jaw = yaw_head = wag = raise_tail = tip = breath = 0.0
        idle_wag, idle_beats, walk_wag, run_raise, idle_raise = p['tail']
        look = p.get('look', .16)
        if action == 'idle':
            breath = p.get('breath', .007) * h * sin(phase * 2)
            yaw_head = look * sin(phase)
            neck = .035 * sin(phase * 2 + 1)
            head = .06 * sin(phase)
            jaw = p.get('pant', 0) * (1 + .4 * sin(phase * 4))
            wag = idle_wag * sin(phase * idle_beats)
            tip = idle_wag * .8 * sin(phase * idle_beats - 1.1)
            raise_tail = idle_raise * sin(phase)
        elif action == 'walk':
            cycles = p['walk'][0]
            nod = phase * 2 * cycles
            lift_f = -p.get('walk_drop', .022) * h + .011 * h * cos(nod)
            lift_b = -p.get('walk_drop', .022) * h + .011 * h * cos(nod + .9)
            neck = p.get('walk_neck', .07) + .045 * cos(nod + .6)
            head = -.04 - .04 * cos(nod + .6)
            wag = walk_wag * sin(phase * cycles)
            tip = walk_wag * sin(phase * cycles - .9)
        elif action == 'run':
            cycles = p['run'][0]
            beat = phase * cycles
            bounce, rock = p.get('run_bounce', .055), p.get('run_pitch', .09)
            drop = p.get('run_drop', .045)
            lift_f = h * (-drop + bounce * sin(beat - 1.1)) - rock * h * .5 * sin(beat + 1.6)
            lift_b = h * (-drop + bounce * sin(beat - 1.1)) + rock * h * .5 * sin(beat + 1.6)
            neck = p.get('run_neck', .25) - .13 * sin(beat + 1.6)
            head = -p.get('run_neck', .25) * .6 + .08 * sin(beat + 1.6)
            jaw = p.get('run_jaw', .12)
            wag = walk_wag * .5 * sin(beat)
            raise_tail = run_raise + .16 * sin(beat - .6)
            tip = .2 * sin(beat - 1.4)
        elif action == 'attack':
            crouch, lunge = bump(t, 0, .28, .50), bump(t, .30, .52, .95)
            style = p.get('attack', 'pounce')
            if style == 'pounce':
                lift_f = h * (-.16 * crouch + .07 * lunge)
                lift_b = h * (-.11 * crouch + .11 * lunge)
                shift = h * (-.10 * crouch + .30 * lunge)
                neck = .25 * crouch - .05 * lunge
                head = -.14 * crouch - .15 * lunge
                jaw = .5 * bump(t, .18, .45, .58) + .25 * bump(t, .58, .66, .8)
                raise_tail = .3 * lunge
            elif style == 'gore':
                toss = bump(t, .45, .6, .85)
                lift_f = h * (-.14 * crouch - .09 * lunge)
                shift = h * (-.14 * crouch + .26 * lunge)
                neck = .42 * crouch + .30 * lunge - .72 * toss
                head = .3 * crouch - .35 * toss
                jaw = .35 * toss
                raise_tail = .5 * (crouch + lunge)
            else:                                   # maul: rear up and swipe
                up = bump(t, .05, .42, .92)
                lift_f = h * .78 * up
                lift_b = -h * .10 * up
                shift = -h * .08 * up
                neck = .28 * up
                head = .22 * up
                jaw = .8 * bump(t, .25, .45, .8)
            wag = .1 * sin(phase * 3)
        elif action == 'jump':
            crouch = bump(t, 0, .18, .34) + .8 * bump(t, .72, .84, 1.0)
            air = sin(pi * min(1, max(0, (t - .22) / .56)))
            tilt = sin(tau * min(1, max(0, (t - .22) / .56)))
            base = h * (-.17 * crouch + p.get('jump', .55) * air)
            lift_f = base + h * .12 * tilt
            lift_b = base - h * .12 * tilt
            neck, jaw = .12 * crouch, .2 * air * p.get('pant', 0) * 8
            raise_tail = .35 * air
        elif action == 'kick':
            load, k = bump(t, 0, .25, .5), bump(t, .28, .5, .82)
            lift_f = -h * (.04 * load + .07 * k)
            lift_b = h * (-.07 * load + .17 * k)
            neck, head = .25 * load + .45 * k, -.15 * k
            raise_tail = .8 * k
            yaw_head = .25 * bump(t, .1, .35, .7)
        elif action == 'hit':
            k = sin(pi * min(1, t * 1.15))
            shift = -.09 * h * k
            lift_f, lift_b = .045 * h * k, -.07 * h * k
            neck, head, jaw = -.28 * k, -.18 * k, .4 * k
            yaw_head = .25 * k
            raise_tail = .45 * k
        elif action.startswith('turn'):
            lift_f = lift_b = -.02 * h * sin(pi * t)
            yaw_head = (-1 if action == 'turn_left' else 1) * .3 * sin(pi * t)
            wag = walk_wag * sin(phase * 2)
        elif action == 'death':
            k = bump(t, 0, .2, .55)
            neck = -.35 * k + p.get('dead_neck', .25) * smooth((t - .45) / .4)
            head, jaw = -.1 * k, .45 * k + .2 * smooth(t * 1.5)
        elif action == 'eat':
            lift_f = -p['eat'][1] * h
            yaw_head = .05 * sin(phase * 2)

        lie = max(lie_f, lie_b)
        down = p['lie'].get('sink', .012) * h - belly
        sniff = action == 'rest_idle'
        if lie:
            lift_f = down * lie_f + (.004 * h * sin(phase * 2) if sniff else 0)
            lift_b = down * lie_b
            neck = p['lie']['neck'] * lie + (.05 * sin(phase) if sniff else 0)
            head = p['lie']['head'] * lie + (.04 * sin(phase * 2) if sniff else 0)
            yaw_head = look * 1.3 * sin(phase) if sniff else 0
            jaw = .05 * sin(phase * 4) ** 2 if sniff else 0
            raise_tail = p['lie']['tail'] * lie
            wag = idle_wag * .5 * sin(phase * 2) if sniff else 0
            tip = p['lie'].get('tip', 0) * lie + (idle_wag * sin(phase * 2 - 1) if sniff else 0)

        # -- trunk (rigid, pitched so both ends reach their lift) --
        pitch = atan2(lift_b - lift_f, front_z - back_z)
        middle = Vector((0, rest['spine'][0].y, (front_z + back_z) / 2))
        offset = Vector((0, (lift_f + lift_b) / 2, shift))
        matrix = Matrix.Rotation(pitch, 3, 'X')

        def carried(point):
            return middle + matrix @ (point - middle) + offset

        points = {n: (carried(a), carried(b)) for n, (a, b) in rest.items()}
        if breath:
            a, b = points['spine']
            points['spine'] = (a, b + Vector((0, breath, 0)))
            for n in HEAD:
                points[n] = tuple(q + Vector((0, breath, 0)) for q in points[n])

        def head_chain(neck_angle, head_angle):
            turn(points, HEAD, points['neck'][0].copy(), neck_angle)
            turn(points, ('head', 'jaw'), points['head'][0].copy(), head_angle)

        if action == 'eat':
            ratio, _, height = p['eat']
            mouth = Vector(p['mouth']) - rest['head'][0]
            best = 0.0
            base = {n: points[n] for n in HEAD}
            low, high = 0.0, 2.6
            stem = (rest['neck'][1] - rest['neck'][0]).length * p.get('eat_lean', .25)
            for _ in range(22):
                best = (low + high) / 2
                points.update(base)
                head_chain(best, best * ratio)
                # where the muzzle tip is now (rigid with the head bone)
                direction = (rest['head'][1] - rest['head'][0]).rotation_difference(
                    points['head'][1] - points['head'][0]).to_matrix()
                # never swing the neck past the vertical and back under the chest
                if (points['head'][0] + direction @ mouth).y > height and \
                        points['neck'][1].z - points['neck'][0].z > stem:
                    low = best
                else:
                    high = best
            points.update(base)
            neck = best + .035 * sin(phase * 4)
            head = best * ratio + .07 * sin(phase * 4)
            jaw = .10 + .12 * sin(phase * 6) ** 2
            wag = idle_wag * .5 * sin(phase * 2)
        head_chain(neck, head)
        if lie:                                 # chin and horns stay above ground
            for _ in range(30):
                if skin.low(points, ('head', 'jaw')) >= -.004:
                    break
                turn(points, HEAD, points['neck'][0].copy(), -.05)
        turn(points, HEAD, points['neck'][0].copy(), yaw_head, 'Y')
        turn(points, ('jaw',), points['jaw'][0].copy(), jaw)
        root = points['tail'][0].copy()
        turn(points, ('tail', 'tail_tip'), root, raise_tail)
        turn(points, ('tail', 'tail_tip'), root, wag, 'Y')
        joint = points['tail_tip'][0].copy()
        turn(points, ('tail_tip',), joint, tip, 'Y')
        turn(points, ('tail_tip',), joint, p['lie'].get('curl', 0) * lie, 'Y')
        # a tail never sinks into the ground: lift the root, then the tip
        if action != 'death' and 'tail' in skin.table:
            for bones_, pivot in ((('tail', 'tail_tip'), root), (('tail_tip',), None)):
                for _ in range(40):
                    if skin.low(points, bones_) >= -.004:
                        break
                    turn(points, bones_, pivot or points['tail_tip'][0].copy(), .05)

        # -- legs --
        for key in WALK_PHASE:
            front = key.startswith('front')
            side = 1 if key.endswith('R') else -1
            hip, knee = rest[key + '_upper']
            ankle, toe = rest[key + '_foot']
            foot = toe - ankle
            hip_now = carried(hip)
            paw_at, curl = toe.copy(), 0.0
            sole = Vector((0, -toe.y, p['tip'][0 if front else 1]))
            if moving:
                walk = action == 'walk'
                cycles, stance, lift, phases = p['walk' if walk else 'run']
                speed, period = (WALK_SPEED, WALK_TIME) if walk else (RUN_SPEED, RUN_TIME)
                half = speed * stance * period / cycles / 2
                q = (t * cycles - phases[key]) % 1
                swing_curl = p['curl'][0 if front else 1]
                if q < stance:
                    u = q / stance
                    travel = half * (1 - 2 * u)
                    curl = .55 * swing_curl * smooth((u - .72) / .28)   # heel lifts first
                else:
                    u = (q - stance) / (1 - stance)
                    travel = -half + 2 * half * smooth(u)
                    paw_at.y += lift * h * (.7 if walk else 1) * sin(pi * u) ** .9
                    curl = (.55 * swing_curl * (1 - smooth(u / .35)) + swing_curl * sin(pi * u)
                            - .2 * bump(u, .6, .85, 1.0))
                paw_at.z += travel
                follow = .42 if front else .22
                hip_now.z += travel * follow
                hip_now.y -= (.016 if front else .01) * h * abs(travel) / half
            elif action == 'attack':
                lunge, crouch = bump(t, .30, .52, .95), bump(t, 0, .28, .50)
                style = p.get('attack', 'pounce')
                if style == 'pounce' and front:
                    paw_at += Vector((0, h * .36 * bump(t, .30, .46, .62), h * .48 * lunge))
                    curl = .9 * bump(t, .30, .44, .62)
                elif style == 'maul' and front:
                    up = bump(t, .05, .42, .92)
                    swipe = bump(t, .42, .56, .72) if side > 0 else 0
                    paw_at += Vector((side * h * (.06 * up - .18 * swipe), h * (.92 * up - .3 * swipe),
                                      h * (.12 * up + .3 * swipe)))
                    curl = .9 * up
            elif action == 'jump':
                air = sin(pi * min(1, max(0, (t - .22) / .56)))
                lift_now = lift_f if front else lift_b
                paw_at.y += max(0, lift_now) + h * .16 * air
                paw_at.z += h * (.2 if front else -.24) * air * (1 if t < .55 else .4)
                curl = (p['curl'][0] if front else p['curl'][1] * .7) * air
            elif action == 'kick' and not front:
                k = bump(t, .28, .5, .82)
                paw_at += Vector((0, h * .62 * k, -h * .52 * k))
                curl = 1.1 * k
            elif action.startswith('turn'):
                step = (t * 2 + (0 if key in ('back_L', 'front_R') else .5)) % 1
                raised = max(0, sin(tau * step)) * sin(pi * t)
                paw_at.y += .09 * h * raised
                curl = .5 * raised
            if curl > 0:
                paw_at += sole - Matrix.Rotation(curl, 3, 'X') @ sole
            foot_now = Matrix.Rotation(curl, 3, 'X') @ foot
            target = paw_at - foot_now
            bend = Vector((0, 0, -1 if front else 1))
            weight = lie_f if front else lie_b
            if weight:
                xf, ay, az, swing, lie_bend = p['lie']['front' if front else 'back']
                flat = Vector((hip.x * xf, ay, hip.z + az))
                target = target.lerp(flat, weight)
                foot_now = Matrix.Rotation(swing * weight, 3, 'X') @ foot
                bend = bend.lerp(Vector((lie_bend[0] * side, lie_bend[1], lie_bend[2])), weight)
            wanted = target.copy()
            for _ in range(4 if weight else 1):
                elbow, target = two_bone(hip_now, wanted, (knee - hip).length, (ankle - knee).length, bend)
                points[key + '_upper'] = (hip_now, elbow)
                points[key + '_lower'] = (elbow, target)
                points[key + '_foot'] = (target, target + foot_now)
                if weight:                      # folded legs rest on the ground, not in it
                    low = skin.low(points, (key + '_foot', key + '_lower', key + '_upper'))
                    if low >= -.004:
                        break
                    wanted.y -= low

        # -- whole body moves --
        whole = None
        if action.startswith('turn'):
            angle = (-1 if action == 'turn_left' else 1) * pi / 2 * smooth(t)
            turn(points, list(points), Vector((0, 0, 0)), angle, 'Y')
            whole = Matrix.Rotation(angle, 3, 'Y')
        if action == 'death':
            fall = smooth((t - .12) / .55) ** 1.4
            settle = bump(t, .66, .74, .9)
            for key in WALK_PHASE:
                front = key.startswith('front')
                joint = points[key + '_upper'][0].copy()
                turn(points, [key + '_upper', key + '_lower', key + '_foot'], joint,
                     fall * (-.42 if front else .34) * (1.25 if key.endswith('R') else .75))
                # the upper legs fold in towards the ground side
                if key.endswith('R'):
                    turn(points, [key + '_upper', key + '_lower', key + '_foot'], joint, -.22 * fall, 'Z')
            whole = Matrix.Rotation(pi / 2 * fall, 3, 'Z')
            turn(points, list(points), Vector((0, h * .7, 0)), pi / 2 * fall, 'Z')
            posed = {n: (a, b, whole) for n, (a, b) in points.items()}
            low = skin.low(posed)
            # rest on the ground all the way down, with a small bounce on impact
            drop = Vector((h * .14 * fall, (-low - .006) * smooth(t / .14) + h * .02 * settle, 0))
            points = {n: (a + drop, b + drop) for n, (a, b) in points.items()}
        if whole:
            points = {n: (a, b, whole) for n, (a, b) in points.items()}
        return points

    return pose
