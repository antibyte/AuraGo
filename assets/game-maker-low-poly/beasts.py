"""Sculpted animals (MIT). ``animal(entry)`` mirrors ``animals.animal``.

The dog (a young golden retriever) lives here as the worked example for
sculpt.py; the other species are in beasts_*.py on top of beast_kit.py. Bone names, hierarchy, clips and sockets match the old build.
"""
from math import sin, cos, pi, tau, radians
from mathutils import Vector, Matrix
import numpy as np
from geometry import Mesh
from characters import two_bone
from catalog import ANIMAL_ACTIONS
from sculpt import Body, split, ellipsoid_field, union, inside
from solids import Solid, loft, lathe, tube, superellipse, mirrored_ring, tone
from beasts_hunters import HUNTERS
from beasts_hoofed import HOOFED
from beasts_birds import BIRDS

COAT, CREAM, EAR, DARK = '#d8953f', '#f3dfb6', '#b06a2a', '#241c1d'
COLLAR, TAG, TONGUE, MOUTH = '#c5362c', '#f0bc3c', '#d96a72', '#6e2a30'
SIDES = (('L', -1), ('R', 1))


HEAD_AT, HEAD_SIZE = (0, .76, .40), 1.1
WIDE = 1.12          # final sideways scale of body and skeleton


def H(x, y, z):
    """Head-space point: enlarged about the skull base."""
    return tuple(c + (v - c) * HEAD_SIZE for v, c in zip((x, y, z), HEAD_AT))


def K(*radii):
    return tuple(r * HEAD_SIZE for r in radii)


def grow(part):
    return part.scale((HEAD_SIZE,) * 3, about=HEAD_AT)


def dog_bones():
    bones = [
        ('pelvis', (0, .55, -.30), (0, .57, -.05), None),
        ('spine', (0, .57, -.05), (0, .57, .21), 'pelvis'),
        ('neck', (0, .58, .22), (0, .745, .365), 'spine'),
        ('head', (0, .745, .365), (0, .745, .63), 'neck'),
        ('jaw', (0, .70, .455), (0, .672, .625), 'head'),
        ('tail', (0, .575, -.38), (0, .655, -.555), 'pelvis'),
        ('tail_tip', (0, .655, -.555), (0, .83, -.675), 'tail'),
    ]
    for pair in ('front', 'back'):
        for side, s in SIDES:
            key = pair + '_' + side
            if pair == 'front':
                joints = [(s * .102, .47, .235), (s * .116, .305, .165), (s * .122, .105, .215),
                          (s * .122, .037, .262)]
            else:
                joints = [(s * .10, .52, -.31), (s * .125, .335, -.215), (s * .128, .172, -.36),
                          (s * .128, .037, -.315)]
            parent = 'spine' if pair == 'front' else 'pelvis'
            joints = [(x * WIDE, y, z) for x, y, z in joints]
            for name, a, b in zip(('upper', 'lower', 'foot'), joints, joints[1:]):
                bones.append((key + '_' + name, a, b, parent))
                parent = key + '_' + name
    return bones


def dog_body():
    b = Body()
    # trunk: deep chest, tucked waist, round rump
    b.segment((0, .495, .19), (0, .505, -.02), (.138, .154), (.122, .136), 'spine')
    b.blob((0, .475, .225), (.12, .125, .10), 'spine', .05)
    b.segment((0, .525, -.02), (0, .548, -.23), (.112, .118), (.096, .095), ('spine', 'pelvis'), .06)
    b.segment((0, .545, -.23), (0, .535, -.35), (.118, .108), (.096, .084), 'pelvis', .05)
    # neck and skull (head masses are enlarged about the skull base: puppy charm)
    b.segment((0, .545, .21), (0, .745, .385), (.102, .118), (.086, .09), 'neck', .06)
    b.blob(H(0, .79, .418), K(.114, .104, .108), 'head', .035)
    b.blob(H(.052, .748, .455), K(.062, .055, .07), 'head', .03, mirror='head')
    b.segment(H(0, .748, .49), H(0, .742, .595), K(.068, .054), K(.052, .043), 'head', .022)
    b.blob(H(.040, .842, .474), K(.042, .024, .036), 'head', .035, mirror='head')
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        x = s * .112
        # shoulder and forearm
        b.blob((s * .09, .50, .215), (.064, .115, .086), key('front', 'upper'), .045)
        b.segment((s * .102, .47, .225), (s * .116, .31, .185), (.064, .074), (.051, .054), key('front', 'upper'), .035)
        b.segment((s * .116, .31, .185), (s * .122, .11, .215), .054, .046, key('front', 'lower'), .022)
        b.segment((s * .122, .11, .215), (s * .122, .058, .242), .046, .048, key('front', 'foot'), .015)
        # thigh, shin, hock, metatarsus
        b.segment((s * .092, .515, -.305), (s * .118, .36, -.245), (.07, .112), (.054, .072), key('back', 'upper'), .035)
        b.segment((s * .12, .345, -.235), (s * .128, .17, -.362), (.055, .064), (.036, .042), key('back', 'lower'), .022)
        b.segment((s * .128, .17, -.362), (s * .128, .058, -.33), (.036, .041), .041, key('back', 'foot'), .012)
    b.segment((0, .568, -.365), (0, .59, -.43), (.046, .05), (.04, .042), 'tail', .035)     # tail root
    b.carve(H(.063, .795, .522), K(.026, .027, .020), .014, mirror=True)       # shallow eye sockets
    return b


def regions():
    muzzle = ellipsoid_field(H(0, .722, .595), K(.08, .068, .108))
    bib = ellipsoid_field((0, .50, .335), (.082, .185, .125))
    belly = ellipsoid_field((0, .355, .02), (.085, .10, .30))
    socks = lambda p: p[:, 1] - .092
    return union(muzzle, bib, belly, socks)


def paw(x, z, front):
    """Rounded paw with three toe lobes, flat sole on the ground."""
    w = .054 if front else .05
    main = loft([z - .048, z - .018, z + .03, z + .052],
                [mirrored_ring([(0, 0), (w * f, 0), (w * f * 1.04, h * .45), (w * f * .7, h), (0, h * 1.08)])
                 for f, h in ((.7, .05), (1.0, .075), (1.04, .058), (.86, .042))], CREAM)
    for i, dx in enumerate((-.035, 0, .035)):
        length = .030 if i == 1 else .022
        main.add(loft([z + .034, z + .058 + length * .5, z + .062 + length],
                      [mirrored_ring([(0, 0), (.0135, 0), (.016, .016), (.010, h), (0, h * 1.1)])
                       if dx == 99 else
                       [(u, v) for u, v in ((-.012, 0), (.012, 0), (.0165, h * .55), (.008, h), (-.008, h),
                                            (-.0165, h * .55))]
                       for h in (.044, .034, .020)], CREAM).move((dx, 0, 0)))
    return main.move((x, 0, 0))


def ear(s):
    """Soft pendant ear: rolls over at the root, broad middle, rounded tip."""
    rows = [  # centre (x, y, z), half width, half thickness, outward normal
        ((.066, .868, .404), .028, .014, (.25, 1)),
        ((.106, .874, .409), .050, .018, (.55, .9)),
        ((.133, .842, .419), .064, .018, (1, .45)),
        ((.143, .786, .434), .069, .017, (1, .12)),
        ((.143, .730, .449), .059, .015, (1, 0)),
        ((.135, .688, .461), .037, .012, (1, -.15)),
        ((.127, .668, .468), .015, .007, (1, -.3)),
    ]
    section = ((1, 0), (.5, 1), (-.5, 1), (-1, 0), (-.5, -1), (.5, -1))
    verts, faces = [], []
    for (x, y, z), w, t, (nx, ny) in rows:
        out = Vector((nx, ny, 0)).normalized()
        across = Vector((.26, 0, .966))             # front edge turned a little outwards
        verts += [Vector((x, y, z)) + across * (w * u) + out * (t * v) for u, v in section]
    for i in range(len(rows) - 1):
        for k in range(6):
            a, b = i * 6 + k, i * 6 + (k + 1) % 6
            faces.append((a, b, b + 6, a + 6))
    faces += [tuple(range(5, -1, -1)), tuple(range(len(verts) - 6, len(verts)))]
    part = Solid(verts, faces, EAR).recalc()
    part.paint(tone(EAR, .84), lambda c, n: n.x < -.2)
    part.paint(tone(EAR, .92), lambda c, n: n.x > -.2 and c.y < .72)
    return part if s > 0 else part.mirrored()


def tail():
    """Feathered tail as its own part: remeshing would swallow anything this thin."""
    path = [(0, .555, -.36), (0, .592, -.45), (0, .628, -.535), (0, .69, -.612), (0, .775, -.668), (0, .845, -.688)]
    part = tube(path, [.034, .035, .038, .038, .029, .006], COAT, sides=8, smooth=2, flat=1.25)
    part.cut((0, .762, -.66), (0, .92, -.39), None)
    part.paint(CREAM, lambda c, n: (c.y - .762) * .92 - (c.z + .66) * .39 > 0)
    part.jitter(.012)
    blend = lambda v: smooth((-v.z - .47) / .15)
    return part, [{'tail': 1 - blend(v), 'tail_tip': blend(v)} for v in part.verts]


def eye(skin, s):
    """Glossy eye seated in its shallow socket (a heavy lid reads as angry), with highlight."""
    point, _ = skin.hit((s * .30, .80, .86), Vector((-s * .24, -.006, -.335)))
    look = Vector((s * .46, .05, .88)).normalized()
    centre = point - look * .006
    side = look.cross(Vector((0, 1, 0))).normalized()
    up = side.cross(look).normalized()
    turn_to = Matrix((side, up, look)).transposed()
    ball = lathe([(0, -.014), (.030, -.006), (.032, .006), (.024, .018), (0, .024)], 12, DARK, axis='Z')
    ball.transform(turn_to, centre)
    glint = lathe([(0, 0), (.0095, .002), (0, .007)], 6, '#fbfbf5', axis='Z')
    glint.transform(turn_to, centre + look * .0195 + up * .011 - Vector((.006, 0, 0)))
    return ball.add(glint)


def jaw():
    """Lower jaw with tongue, tucked under the muzzle; opens on the jaw bone."""
    rows = [(.455, .030, .030, .712), (.52, .046, .030, .702), (.585, .040, .022, .699), (.622, .022, .013, .702)]
    part = loft([r[0] for r in rows],
                [superellipse(w, .006, 8, .8, (0, y), h) for z, w, h, y in rows], CREAM)
    part.paint(MOUTH, lambda c, n: n.y > .75)
    tongue = loft([.49, .56, .615, .635],
                  [superellipse(w, .006, 8, .9, (0, y)) for w, y in ((.02, .708), (.028, .709), (.022, .708),
                                                                      (.008, .705))], TONGUE)
    return part.add(tongue)


def nose():
    rows = [(.62, .030, .022, .758), (.648, .037, .029, .762), (.668, .026, .019, .765)]
    part = loft([r[0] for r in rows],
                [[(-w * .55, y - h), (w * .55, y - h), (w, y + h * .15), (w * .72, y + h), (-w * .72, y + h),
                  (-w, y + h * .15)] for z, w, h, y in rows], DARK)
    return part


def collar(skin):
    """Band fitted to the neck surface by ray casts, with a round tag."""
    base, top = Vector((0, .545, .21)), Vector((0, .745, .385))
    axis = (top - base).normalized()
    centre = base.lerp(top, .56)
    side = Vector((1, 0, 0))
    front = side.cross(axis).normalized()
    path = []
    for i in range(14):
        a = tau * i / 14
        out = side * sin(a) + front * cos(a)
        point, _ = skin.hit(centre + out * .5, -out)
        path.append(point + out * .006 if point else centre + out * .1)
    band = tube(path, .016, COLLAR, sides=6, flat=1.0, closed=True)
    lowest = min(path, key=lambda p: p.y - p.z * .3)
    ring = tube([lowest + Vector((0, -.012, .010)), lowest + Vector((0, -.030, .018))], .005, TAG, sides=5,
                material=1)
    tag = lathe([(0, -.006), (.022, -.005), (.022, .005), (0, .006)], 10, TAG, axis='Z',
                center=tuple(lowest + Vector((0, -.050, .020))), material=1)
    return band, ring.add(tag)


def dog(entry, method='quadriflow', faces=2000):
    g = Mesh(entry['id'])
    body = dog_body()
    skin = body.skin(faces, cell=.0085, method=method, smooth=4, paint=COAT, sigma=.020)
    cream = regions()
    skin = split(skin, cream)
    values = cream(np.array([tuple(skin.center(i)) for i in range(len(skin.faces))]))
    skin.paint(tone(COAT, .93), lambda c, n: n.y > .62 and c.z < .30 and c.y > .55)
    skin.tags = [(CREAM, 0) if v < 0 else tag for v, tag in zip(values, skin.tags)]
    skin.jitter(.012)
    skin.into(g)

    for side, s in SIDES:
        for pair, z in (('front', .245), ('back', -.322)):
            paw(s * (.122 if pair == 'front' else .128), z, pair == 'front').into(
                g, bone='%s_%s_foot' % (pair, side), weights=None)
        grow(ear(s)).into(g, bone='head')
        eye(skin, s).into(g, bone='head')
    plume, plume_weights = tail()
    plume.into(g, weights=plume_weights)
    grow(nose()).into(g, bone='head')
    grow(jaw()).into(g, bone='jaw')
    band, tag = collar(skin)
    band.into(g, bone='neck')
    tag.into(g, bone='neck')
    g.bone = None
    for part in g.parts.values():                # stocky retriever build
        part['vertices'] = [(x * WIDE, y, z) for x, y, z in part['vertices']]
    g.socket('mouth', (0, .695, .68), 'head')
    g.socket('back', (0, .68, -.02), 'spine')
    return g


def animal(entry):
    species = SPECIES[entry['design']]
    if callable(species):                       # species module: builds everything itself
        return species(entry)
    build, bones, pose = species
    actions = list(ANIMAL_ACTIONS) + ['jump', 'attack']
    return build(entry), bones(), actions, pose


# -- motion ------------------------------------------------------------------

def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def bump(t, start, peak, end):
    """0 -> 1 -> 0 envelope."""
    return smooth((t - start) / (peak - start)) if t < peak else 1 - smooth((t - peak) / (end - peak))


def turn(points, names, pivot, angle, axis='X'):
    matrix = Matrix.Rotation(angle, 3, axis)
    for n in names:
        a, b = points[n]
        points[n] = (pivot + matrix @ (a - pivot), pivot + matrix @ (b - pivot))


HEAD = ('neck', 'head', 'jaw')
# how far the skin reaches around the (start, end) joint of a bone
FLESH = {'pelvis': (.15, .15), 'spine': (.15, .15), 'neck': (.14, .12), 'head': (.18, .07),
         'jaw': (.05, .03), 'tail': (.06, .05), 'tail_tip': (.05, .02)}
# foot phase offsets (fraction of the cycle)
WALK = {'back_L': 0, 'front_L': .25, 'back_R': .5, 'front_R': .75}
RUN = {'back_L': 0, 'back_R': .09, 'front_R': .47, 'front_L': .56}


def dog_pose(bones, action, t):
    rest = {n: (Vector(a), Vector(b)) for n, a, b, p in bones}
    phase = t * tau
    moving = action in ('walk', 'run')
    lie = 0.0
    if action == 'rest_idle':
        lie = 1.0
    elif action == 'rest_down':
        lie = smooth(t)
    elif action == 'rest_up':
        lie = smooth(1 - t)

    # -- trunk --
    lift, shift, pitch_front, pitch_back = 0.0, 0.0, 0.0, 0.0
    neck, head, jaw, wag, raise_tail = 0.0, 0.0, 0.0, 0.0, 0.0
    breath = 0.0
    if action == 'idle':
        breath = .004 * sin(phase * 2)
        head = .06 * sin(phase)
        neck = .03 * sin(phase + 1)
        jaw = .13 + .05 * sin(phase * 4)          # happy pant
        wag = .42 * sin(phase * 3)
    elif action == 'walk':
        lift = -.022 + .009 * cos(phase * 2)
        neck = .10 + .05 * cos(phase * 2 + .6)
        head = -.06 - .04 * cos(phase * 2 + .6)
        jaw = .08
        wag = .30 * sin(phase)
    elif action == 'run':
        lift = -.035 + .045 * sin(phase - 1.1)
        pitch_front = .10 * sin(phase + 1.6)
        pitch_back = -.09 * sin(phase + 1.6)
        neck = .30 - .14 * sin(phase + 1.6)
        head = -.20 + .08 * sin(phase + 1.6)
        jaw = .25 + .08 * sin(phase)
        wag = .16 * sin(phase)
        raise_tail = -.55 + .2 * sin(phase - .6)
    elif action == 'eat':
        down = 1.0
        pitch_front = .24 * down
        lift = -.035
        neck = 1.20 + .03 * sin(phase * 4)
        head = -.50 + .06 * sin(phase * 4)
        jaw = .20 + .17 * sin(phase * 6)
        wag = .25 * sin(phase * 2)
    elif action == 'attack':
        crouch, lunge = bump(t, 0, .28, .50), bump(t, .30, .52, .95)
        lift = -.07 * crouch + .035 * lunge
        shift = -.05 * crouch + .16 * lunge
        pitch_front = .14 * crouch - .10 * lunge
        neck = .25 * crouch - .05 * lunge
        head = -.10 * crouch - .15 * lunge
        jaw = .75 * bump(t, .18, .45, .58) + .25 * bump(t, .58, .66, .8)
        wag = .1 * sin(phase * 3)
        raise_tail = .3
    elif action == 'jump':
        crouch = bump(t, 0, .18, .34) + .8 * bump(t, .72, .84, 1.0)
        air = sin(pi * min(1, max(0, (t - .22) / .56)))
        lift = -.09 * crouch + .28 * air
        pitch = -.30 * sin(tau * min(1, max(0, (t - .22) / .56)))
        pitch_front, pitch_back = pitch, pitch
        neck, jaw = .12 * crouch, .25 * air
        raise_tail = .35 * air
    elif action == 'hit':
        k = sin(pi * min(1, t * 1.15))
        shift, lift = -.06 * k, -.025 * k
        pitch_front = -.12 * k
        neck, head, jaw = -.30 * k, -.20 * k, .45 * k
        raise_tail = .6 * k
    elif action.startswith('turn'):
        lift = -.015 * sin(pi * t)
        head = -.05 * sin(pi * t)
        wag = .2 * sin(phase * 2)
    elif action == 'death':
        k = bump(t, 0, .2, .55)
        neck, head, jaw = -.35 * k + .28 * smooth((t - .45) / .4), -.1 * k, .5 * k + .22 * smooth(t * 1.5)
    if lie:
        sniff = action == 'rest_idle'
        lift = -.312 * lie + (.004 * sin(phase * 2) if sniff else 0)
        neck = .10 * lie + (.05 * sin(phase) if sniff else 0)
        head = -.10 * lie
        jaw = .10 * lie + (.05 * sin(phase * 4) if sniff else 0)
        wag = .5 * sin(phase * 2) if sniff else 0
        raise_tail = -1.45 * lie

    offset = Vector((0, lift, shift))
    points = {n: (a + offset, b + offset) for n, (a, b) in rest.items()}
    mid = rest['spine'][0] + offset
    front_names = ('spine',) + HEAD
    turn(points, front_names, mid, pitch_front)
    turn(points, ('pelvis', 'tail', 'tail_tip'), mid, pitch_back)
    if breath:
        a, b = points['spine']
        points['spine'] = (a, b + Vector((0, breath, 0)))
        for n in HEAD:
            points[n] = tuple(p + Vector((0, breath, 0)) for p in points[n])
    # neck, head and jaw chain
    turn(points, HEAD, points['neck'][0].copy(), neck)
    turn(points, ('head', 'jaw'), points['head'][0].copy(), head)
    turn(points, ('jaw',), points['jaw'][0].copy(), jaw)
    # tail: lifts around its root, wags with the tip trailing
    root = points['tail'][0].copy()
    turn(points, ('tail', 'tail_tip'), root, raise_tail)
    turn(points, ('tail', 'tail_tip'), root, wag, 'Y')
    joint = points['tail_tip'][0].copy()
    turn(points, ('tail_tip',), joint, .5 * wag if action != 'idle' else .45 * sin(phase * 3 - .9), 'Y')

    # -- legs --
    for key in WALK:
        front = key.startswith('front')
        hip, knee = rest[key + '_upper']
        ankle, toe = rest[key + '_foot']
        foot = toe - ankle
        trunk = 'spine' if front else 'pelvis'
        anchor = rest['spine' if front else 'pelvis'][0]
        matrix = Matrix.Rotation(pitch_front if front else pitch_back, 3, 'X')
        hip_now = mid + matrix @ (hip + offset - mid)
        paw_at, curl, follow = toe.copy(), 0.0, 0.0
        if moving:
            walk = action == 'walk'
            stance, speed, period = (.56, .825, 1.0333) if walk else (.34, 1.22, .7)
            half = speed * stance * period / 2
            q = (t - (WALK if walk else RUN)[key]) % 1
            if q < stance:
                u = q / stance
                travel = half * (1 - 2 * u)
                curl = .75 * smooth((u - .72) / .28)          # heel lifts before the paw leaves
            else:
                u = (q - stance) / (1 - stance)
                travel = -half + 2 * half * smooth(u)
                paw_at.y += (.075 if walk else .13) * sin(pi * u) ** .9
                curl = .75 * (1 - smooth(u / .35)) + 1.0 * sin(pi * u) - .25 * bump(u, .6, .85, 1.0)
            paw_at.z += travel
            follow = .42 if front else .22
            hip_now.z += travel * follow
            hip_now.y -= (.012 if front else .008) * abs(travel) / half
        elif action == 'attack':
            lunge, crouch = bump(t, .30, .52, .95), bump(t, 0, .28, .50)
            if front:
                paw_at += Vector((0, .10 * bump(t, .30, .46, .62), .15 * lunge))
                curl = .9 * bump(t, .30, .44, .62)
                hip_now.z += .03 * lunge
        elif action == 'jump':
            air = sin(pi * min(1, max(0, (t - .22) / .56)))
            paw_at.y += lift + .10 * air if lift > 0 else 0
            paw_at.z += (.10 if front else -.12) * air * (1 if t < .55 else .4)
            curl = (1.1 if front else .6) * air
        elif action.startswith('turn'):
            shift_at = (t * 2 + (0 if key in ('back_L', 'front_R') else .5)) % 1
            paw_at.y += .05 * max(0, sin(tau * shift_at)) * sin(pi * t)
        elif action == 'hit':
            paw_at.z -= .02 * sin(pi * t)
        foot_now = Matrix.Rotation(curl, 3, 'X') @ foot
        # roll over the toe tips, not the joint: the tip of a planted paw stays put
        tip = Vector((0, -toe.y, .078))
        if curl > 0:
            paw_at += tip - Matrix.Rotation(curl, 3, 'X') @ tip
        target = paw_at - foot_now
        bend = (0, 0, -1) if front else (0, 0, 1)
        if lie:
            x = hip.x
            if front:
                flat_elbow = Vector((x * 1.18, .050, .235))
                flat_toe = Vector((x * 1.05, toe.y, .515))
                flat_hip = hip + Vector((0, lift, 0))
            else:
                flat_hip = hip + Vector((x * .15, lift + .02, 0))
                flat_elbow = Vector((x * 1.75, .085, -.155))
                flat_toe = Vector((x * 1.72, toe.y, -.195))
            foot_flat = Matrix.Rotation(0 if front else -.55, 3, 'X') @ foot
            flat_ankle = flat_toe - foot_flat
            middle = (hip_now.lerp(flat_hip, lie))
            elbow, target = two_bone(hip_now, target, (knee - hip).length, (ankle - knee).length, bend)
            elbow = elbow.lerp(flat_elbow, lie)
            elbow.y = max(elbow.y, .05)
            target = target.lerp(flat_ankle, lie)
            foot_now = foot_now.lerp(foot_flat, lie)
            points[key + '_upper'] = (middle, elbow)
            points[key + '_lower'] = (elbow, target)
        else:
            elbow, target = two_bone(hip_now, target, (knee - hip).length, (ankle - knee).length, bend)
            points[key + '_upper'] = (hip_now, elbow)
            points[key + '_lower'] = (elbow, target)
        points[key + '_foot'] = (target, target + foot_now)

    # -- whole body moves --
    # The third item tells pose_matrices how the whole body is rotated, so paws
    # and ears turn with it instead of keeping their old heading.
    whole = None
    if action.startswith('turn'):
        yaw = (-1 if action == 'turn_left' else 1) * pi / 2 * smooth(t)
        turn(points, list(points), Vector((0, 0, 0)), yaw, 'Y')
        whole = Matrix.Rotation(yaw, 3, 'Y')
    if action == 'death':
        fall = smooth((t - .12) / .55) ** 1.4
        settle = bump(t, .66, .74, .9)
        # legs slacken: front reaching, hind trailing
        for key in WALK:
            front = key.startswith('front')
            joint = points[key + '_upper'][0].copy()
            turn(points, [key + '_upper', key + '_lower', key + '_foot'], joint,
                 fall * (-.45 if front else .35) * (1.25 if key.endswith('R') else .75))
        whole = Matrix.Rotation(pi / 2 * fall, 3, 'Z')
        turn(points, list(points), Vector((0, .44, 0)), pi / 2 * fall, 'Z')
        # keep resting on the ground all the way down (joint height minus flesh)
        rest_on = min(min(a.y - FLESH.get(n, (.05, .05))[0], b.y - FLESH.get(n, (.05, .05))[1])
                      for n, (a, b) in points.items())
        drop = Vector((.10 * fall, -rest_on * smooth(t / .25) + .012 * settle, 0))
        for n, (a, b) in list(points.items()):
            points[n] = (a + drop, b + drop)
    if whole:
        points = {n: (a, b, whole) for n, (a, b) in points.items()}
    return points


# design -> (model, bones, pose function)
SPECIES = {'dog': (dog, dog_bones, dog_pose), **HUNTERS, **HOOFED, **BIRDS}
