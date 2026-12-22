"""Sculpted chicken and songbird with folding wings (MIT).

The wings are modelled folded along the flanks (the rest pose). Spreading
rotates each rigid half into the horizontal and slides the hand out to the end
of the arm, so the same feathers form a real wing in the flying clips.
"""
from math import sin, cos, pi, tau, atan2
from mathutils import Vector, Matrix
from geometry import Mesh
from catalog import ANIMAL_ACTIONS
from characters import two_bone
from sculpt import Body, ellipsoid_field, union
from solids import Solid, tube, extrude, lathe, tone
import beast_kit as kit
from beast_kit import SIDES, HEAD, smooth, bump, turn


# -- parts -------------------------------------------------------------------

def bird_bones(trunk, tail, leg, wing, hand):
    bones = [('pelvis', *trunk['pelvis'], None), ('spine', *trunk['spine'], 'pelvis'),
             ('neck', *trunk['neck'], 'spine'), ('head', *trunk['head'], 'neck'),
             ('jaw', *trunk['jaw'], 'head'), ('tail', tail[0], tail[1], 'pelvis'),
             ('tail_tip', tail[1], tail[2], 'tail')]
    for side, s in SIDES:
        points = [(x * s, y, z) for x, y, z in leg]
        parent = 'pelvis'
        for name, a, b in zip(('upper', 'lower', 'foot'), points, points[1:]):
            bones.append(('back_%s_%s' % (side, name), a, b, parent))
            parent = 'back_%s_%s' % (side, name)
    for side, s in SIDES:
        bones.append(('wing_' + side, *[(x * s, y, z) for x, y, z in wing], 'spine'))
        bones.append(('wing_tip_' + side, *[(x * s, y, z) for x, y, z in hand], 'wing_' + side))
    return bones


def plate(rows, paint, thickness, wrap=None):
    """Feathered blade: rows of (centre, half chord); lens section, flat along X.

    ``paint``: f(row index, sector) -> colour; sector 0..2 run down the outer
    face from the leading (upper) edge. ``wrap``: f(y, z, from y) -> flank x,
    bends the blade round the body so no edge stands off it.
    """
    section = ((1, 0), (.45, 1), (-.45, .8), (-1, 0), (-.45, -.55), (.45, -.55))
    verts, faces, paints = [], [], []
    for centre, half in rows:
        c = Vector(centre)
        for u, v in section:
            bow, rise = 0.0, half * u
            if wrap:
                here, edge = wrap(c.y, c.z, c.y), wrap(c.y + half * u, c.z, c.y)
                if here is not None and edge is not None:
                    bow = max(-c.x * .9, min(0.0, edge[0] - here[0]))
                    # an edge past the outline of the body lies down on top of it
                    rise = edge[1] - c.y
            verts.append(c + Vector((bow + thickness / 2 * v, rise, 0)))
    for i in range(len(rows) - 1):
        for k in range(6):
            a, b = i * 6 + k, i * 6 + (k + 1) % 6
            faces.append((a, b, b + 6, a + 6))
            paints.append(paint(i, k if k < 3 else 5 - k))
    faces += [tuple(range(5, -1, -1)), tuple(range(len(verts) - 6, len(verts)))]
    paints += [paint(0, 1), paint(len(rows) - 2, 1)]
    return Solid(verts, faces, paints).recalc()


def feather(root, tip, width, thick, paint, normal, end=None):
    """Lens-shaped quill from root to a rounded tip."""
    root, tip = Vector(root), Vector(tip)
    axis = tip - root
    n = Vector(normal)
    n = (n - axis.normalized() * n.dot(axis.normalized())).normalized()
    across = axis.normalized().cross(n).normalized()
    verts, faces, paints = [], [], []
    profile = ((0, .35), (.3, .85), (.62, 1.0), (.86, .76), (1.0, .14))
    for t, w in profile:
        c = root + axis * t
        verts += [c + across * (width / 2 * w), c + n * (thick * w), c - across * (width / 2 * w),
                  c - n * (thick * .6 * w)]
    for i in range(len(profile) - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a, b, b + 4, a + 4))
            paints.append(end if end and i >= 2 else paint)
    faces += [(3, 2, 1, 0), tuple(range(len(verts) - 4, len(verts)))]
    paints += [paint, end or paint]
    return Solid(verts, faces, paints).recalc()


def wing(skin, arm_rows, hand_rows, colours, size, primaries=True):
    """Folded right wing as (arm solid, hand solid). rows: (z, y, half chord)."""
    cover, flight, tip_ = colours

    def seat(z, y, half, lift):
        point, _ = skin.hit((size * 40, y, z), (-1, 0, 0))
        x = point.x if point else None
        return x, (z, y, half, lift)

    def flank(y, z, start):
        # the flank at (y, z); above or below the body, at its outline
        for i in range(25):
            height = y + (start - y) * i / 24
            point, _ = skin.hit((size * 40, height, z), (-1, 0, 0))
            if point:
                return point.x, height
        return None

    def place(rows, lift):
        found = [seat(z, y, half, lift) for z, y, half in rows]
        last = next(x for x, _ in found if x is not None)
        result = []
        for x, (z, y, half, out) in found:
            last = x if x is not None else last * .7
            result.append(((last + out, y, z), half))
        return result
    arm = plate(place(arm_rows, size * .15), lambda i, k: cover if k < 2 or i < 1 else flight, size * .2,
                wrap=flank)
    placed = place(hand_rows, size * .3)
    hand = plate(placed, lambda i, k: flight if k < 2 and i < len(placed) - 3 else tip_, size * .14,
                 wrap=flank)
    if not primaries:
        return arm, hand
    # separated primaries give the trailing tip its ragged edge
    (end, half) = placed[-2]
    end = Vector(end)
    for dy, length, dx in ((.5, .95, .03), (-.05, 1.25, 0), (-.6, .85, -.03)):
        hand.add(feather(end + Vector((dx * size, dy * half, .3 * size)),
                         end + Vector((dx * size * 2, dy * half * 1.1, -length * size)), size * .6, size * .07,
                         tip_, (1, 0, 0)))
    return arm, hand


def feet(g, leg, radius, colour, claw, toes, back):
    """Scaly shanks are the foot bone; three front toes and one behind."""
    hock, toe = Vector(leg[2]), Vector(leg[3])
    for side, s in SIDES:
        foot = 'back_%s_foot' % side
        a, b = Vector((hock.x * s, hock.y, hock.z)), Vector((toe.x * s, toe.y, toe.z))
        tube([a + (a - b) * .08, a.lerp(b, .5), b], [radius * 1.25, radius, radius * 1.15], colour,
             sides=6).into(g, bone=foot)
        for dx, dz in ((-.62, .78), (0, 1.0), (.62, .78), (0, -.62)):
            length = toes if dz > 0 else back
            direction = Vector((dx * s, 0, dz)).normalized()
            end = Vector((b.x, radius * .5, b.z)) + direction * length
            knuckle = Vector((b.x, b.y * .6, b.z)).lerp(end, .5) + Vector((0, radius * .7, 0))
            tube([b, knuckle, end], [radius, radius * .8, radius * .55], colour, sides=5).into(g, bone=foot)
            tube([end - direction * radius * .3, end + direction * radius * 1.7 + Vector((0, -radius * .42, 0))],
                 [radius * .46, radius * .06], claw, sides=4).into(g, bone=foot)


def beak(g, base, length, width, height, upper, lower, drop=.18):
    x, y, z = base
    top = tube([(0, y + height * .08, z), (0, y + height * .04, z + length * .55),
                (0, y - height * drop, z + length)], [width / 2, width * .3, width * .03], upper, sides=6,
               smooth=2, flat=height / width)
    top.into(g, bone='head')
    tube([(0, y - height * .3, z - length * .05), (0, y - height * .28, z + length * .4),
          (0, y - height * .24, z + length * .74)], [width * .36, width * .2, width * .03], lower,
         sides=6, flat=.62).into(g, bone='jaw')


# -- motion ------------------------------------------------------------------

def _wing_turn(s):
    """Rotation that takes a folded wing (length -Z, chord -Y) out to the side."""
    folded = Matrix(((0, 0, -1), (0, -1, 0), (s, 0, 0))).transposed()
    spread = Matrix(((s, 0, 0), (0, 0, -1), (0, -1, 0))).transposed()
    return spread @ folded.transposed()


def bird_pose(skin, p):
    belly = skin.belly()

    def pose(bones, action, t):
        rest = {n: (Vector(a), Vector(b)) for n, a, b, parent in bones}
        phase = t * tau
        size = rest['back_R_upper'][0].y                   # hip height: the size unit
        moving = action in ('walk', 'run')
        flying = action in ('fly', 'glide', 'takeoff', 'land')
        lie = 0.0
        if action == 'rest_idle':
            lie = 1.0
        elif action in ('rest_down', 'rest_up'):
            lie = smooth(t if action == 'rest_down' else 1 - t)

        lift = shift = pitch = neck = head = jaw = look = wag = fan = 0.0
        spread = flap = lag = sweep = 0.0
        air = 0.0                                          # 0 on the ground .. 1 flight height
        legs_tuck = 0.0
        hop = 0.0
        beats = p.get('beats', 3)
        if action == 'idle':
            # quick glances with holds in between
            steps = (0, .55, .55, -.25, -.6, 0, 0)
            x = t * (len(steps) - 1)
            i = min(int(x), len(steps) - 2)
            look = steps[i] + (steps[i + 1] - steps[i]) * smooth((x - i) * 3)
            neck = .05 * sin(phase * 2)
            wag = .12 * sin(phase * 3)
            fan = .08 * sin(phase * 2)
            lift = .012 * size * sin(phase * 2)
        elif moving:
            walk = action == 'walk'
            cycles, stance, rise, phases = p['walk' if walk else 'run']
            beat = phase * cycles
            if p['hop']:
                q = (t * cycles) % 1
                hop = sin(pi * max(0, q - stance) / (1 - stance)) if q >= stance else 0
                lift = size * (p['jump'] * (1 if walk else 1.4) * hop - .07 * (1 - hop))
                pitch = .08 * sin(beat) + (.12 if not walk else 0)
                fan = .2 * hop
                spread = .0 if walk else .28 * hop
                flap = .5 * hop
            else:
                lift = size * (-.04 + .03 * cos(beat * 2))
                pitch = .04 if walk else .2
                wag = .1 * sin(beat)
                # the head stays put while the body passes, then darts forward
                s = (t * cycles * 2) % 1
                bob = .5 - s / .7 if s < .7 else -.5 + smooth((s - .7) / .3)
                neck = p['bob'] * (bob if walk else bob * .4)
                head = -neck * .85
                if not walk:
                    neck += .35
                    head -= .3
                    spread, flap = .22, .25 + .2 * sin(beat * 2)
        elif action == 'eat':
            peck = max(bump((t * 2) % 1, .08, .42, .72), 0)
            pitch = p['eat'][0] + .10 * peck
            lift = -size * .1
            neck = p['eat'][1] * (.45 + .55 * peck)
            head = -p['eat'][2] * (.45 + .55 * peck)
            jaw = .35 * bump((t * 2) % 1, .25, .4, .55)
            fan = .15
        elif action == 'flap':
            spread = min(1.0, bump(t, 0, .16, 1.0) * 3)
            flap = .75 * sin(phase * beats)
            lag = .5 * sin(phase * beats - 1.0)
            lift = size * (.06 - .06 * cos(phase * beats)) * min(1, spread)
            neck, head, jaw = -.25 * spread, .2 * spread, .3 * bump(t, .25, .45, .65)
            pitch = -.18 * spread
            fan = .25 * spread
        elif action == 'fly':
            spread, air, legs_tuck = 1.0, 1.0, 1.0
            flap = .80 * sin(phase * beats)
            lag = .55 * sin(phase * beats - 1.0)
            lift = -size * .12 * sin(phase * beats)
            pitch, neck, head = .16, .12, -.2
            fan = -.05
        elif action == 'glide':
            spread, air, legs_tuck = 1.0, 1.0, 1.0
            flap = .14 + .05 * sin(phase)
            lag = .06 + .04 * sin(phase - .7)
            lift = size * .05 * sin(phase)
            pitch, neck, head = .08, .08, -.1
            sweep = .12
        elif action in ('takeoff', 'land'):
            u = t if action == 'takeoff' else 1 - t
            crouch = bump(u, 0, .16, .34)
            spread = smooth((u - .08) / .2)
            air = smooth((u - .24) / .76)
            legs_tuck = smooth((u - .42) / .4)
            flap = .85 * sin(phase * 4 + (0 if action == 'takeoff' else pi)) * spread
            lag = .5 * sin(phase * 4 - 1.0) * spread
            lift = -size * .3 * crouch
            pitch = -.35 * bump(u, .14, .4, .9) + .16 * smooth((u - .7) / .3)
            fan = .3 * bump(u, .2, .6, 1.0) + .1 * spread
            neck = .1 * spread
        elif action == 'hit':
            k = sin(pi * min(1, t * 1.15))
            shift, lift = -size * .3 * k, size * .16 * k
            pitch, neck, head, jaw = -.3 * k, -.4 * k, -.15 * k, .5 * k
            spread, flap = .7 * k, .5 * sin(phase * 3) * k
            fan = .3 * k
        elif action.startswith('turn'):
            look = (-1 if action == 'turn_left' else 1) * .45 * sin(pi * t)
            lift = -size * .04 * sin(pi * t)
        elif action == 'death':
            k = bump(t, 0, .2, .55)
            neck = -.4 * k + .5 * smooth((t - .45) / .4)
            jaw = .5 * k + .2 * smooth(t * 1.5)
            spread = .75 * bump(t, .0, .22, .9) + .18 * smooth((t - .6) / .3)
            flap = .7 * sin(phase * 3) * k
        sniff = action == 'rest_idle'
        if lie:
            lift = (p['rest_sink'] - belly) * lie + (.008 * size * sin(phase * 2) if sniff else 0)
            neck = p['rest_neck'] * lie
            head = -p['rest_neck'] * .7 * lie + (.1 * sin(phase * 2) if sniff else 0)
            look = .5 * sin(phase) if sniff else 0
        lift += air * p['height']

        middle = Vector((0, rest['spine'][0].y, 0))
        offset = Vector((0, lift, shift))
        matrix = Matrix.Rotation(pitch, 3, 'X')

        def carried(point):
            return middle + matrix @ (point - middle) + offset

        points = {n: (carried(a), carried(b)) for n, (a, b) in rest.items()}
        turn(points, HEAD, points['neck'][0].copy(), neck)
        turn(points, ('head', 'jaw'), points['head'][0].copy(), head)
        turn(points, HEAD, points['neck'][0].copy(), look * .35, 'Y')
        turn(points, ('head', 'jaw'), points['head'][0].copy(), look * .65, 'Y')
        turn(points, ('jaw',), points['jaw'][0].copy(), jaw)
        root = points['tail'][0].copy()
        turn(points, ('tail', 'tail_tip'), root, fan)
        turn(points, ('tail', 'tail_tip'), root, wag, 'Y')
        if lie or action == 'eat':
            for _ in range(30):
                if skin.low(points, ('tail', 'tail_tip')) >= -.003:
                    break
                turn(points, ('tail', 'tail_tip'), root, .05)
            for _ in range(30):
                if skin.low(points, ('head', 'jaw')) >= -.003:
                    break
                turn(points, HEAD, points['neck'][0].copy(), -.05)

        # -- legs --
        for side, s in SIDES:
            key = 'back_' + side
            hip, knee = rest[key + '_upper']
            hock, toe = rest[key + '_foot']
            foot = toe - hock
            hip_now = carried(hip)
            at, curl = toe.copy(), 0.0
            if moving:
                walk = action == 'walk'
                cycles, stance, rise, phases = p['walk' if walk else 'run']
                speed, period = (kit.WALK_SPEED, kit.WALK_TIME) if walk else (kit.RUN_SPEED, kit.RUN_TIME)
                half = speed * stance * period / cycles / 2
                q = (t * cycles - phases[side]) % 1
                if q < stance:
                    travel = half * (1 - 2 * q / stance)
                else:
                    u = (q - stance) / (1 - stance)
                    travel = -half + 2 * half * smooth(u)
                    at.y += rise * size * sin(pi * u)
                    curl = (.5 if p['hop'] else .8) * sin(pi * u)
                at.z += travel
                hip_now.z += travel * .2
            elif action.startswith('turn'):
                step = (t * 2 + (0 if side == 'L' else .5)) % 1
                raised = max(0, sin(tau * step)) * sin(pi * t)
                at.y += .14 * size * raised
                curl = .6 * raised
            foot_now = Matrix.Rotation(curl, 3, 'X') @ foot
            target = at - foot_now
            if legs_tuck or air:
                # tucked under the belly, toes trailing
                swing, high, back = p.get('tuck', (1.15, .28, .42))
                flown = carried(toe + Vector((0, size * high, -size * back)))
                swung = Matrix.Rotation(swing, 3, 'X') @ foot
                lifted = smooth(air * 4) if action in ('takeoff', 'land') else 1.0
                loose = carried(toe + Vector((0, size * .05, 0))) - foot
                target = target.lerp(loose.lerp(flown - swung, legs_tuck), lifted)
                foot_now = foot.lerp(swung, legs_tuck).normalized() * foot.length
                curl = 0
            bend = Vector((0, 0, 1))
            if lie:
                folded = Vector((hock.x * p.get('rest_width', 1.15), size * .16, hock.z - size * .12))
                target = target.lerp(folded, lie)
                foot_now = Matrix.Rotation(-1.25 * lie, 3, 'X') @ foot
            elbow, target = two_bone(hip_now, target, (knee - hip).length, (hock - knee).length, bend)
            points[key + '_upper'] = (hip_now, elbow)
            points[key + '_lower'] = (elbow, target)
            points[key + '_foot'] = (target, target + foot_now)

        # -- wings --
        body_turn = matrix
        for side, s in SIDES:
            name, hand = 'wing_' + side, 'wing_tip_' + side
            shoulder, elbow_rest = rest[name]
            wrist, tip = rest[hand]
            full = _wing_turn(s)
            opened = Matrix.Rotation(s * flap, 3, 'Z') @ Matrix.Rotation(s * sweep * .4, 3, 'Y') @ full
            opened_hand = (Matrix.Rotation(s * (flap + lag * .8), 3, 'Z')
                           @ Matrix.Rotation(s * sweep, 3, 'Y') @ full)
            k = smooth(spread)
            still = Matrix.Identity(3)
            turn_arm = still.to_quaternion().slerp(opened.to_quaternion(), k).to_matrix()
            turn_hand = still.to_quaternion().slerp(opened_hand.to_quaternion(), k).to_matrix()
            root_at = carried(shoulder + Vector((-s * size * .08 * k, size * .06 * k, 0)))
            arm_turn = body_turn @ turn_arm
            end = root_at + arm_turn @ (elbow_rest - shoulder)
            folded_at = carried(wrist)
            # open: the hand continues where the arm ends
            out = end + body_turn @ opened_hand @ Vector((0, 0, p['overlap']))
            hand_at = folded_at.lerp(out, k)
            hand_turn = body_turn @ turn_hand
            points[name] = (root_at, end, arm_turn)
            points[hand] = (hand_at, hand_at + hand_turn @ (tip - wrist), hand_turn)

        # -- whole body moves --
        whole = None
        if action.startswith('turn'):
            angle = (-1 if action == 'turn_left' else 1) * pi / 2 * smooth(t)
            whole = Matrix.Rotation(angle, 3, 'Y')
        if action == 'death':
            fall = smooth((t - .12) / .55) ** 1.4
            for side, s in SIDES:
                names = ['back_%s_%s' % (side, n) for n in ('upper', 'lower', 'foot')]
                turn(points, names, points[names[0]][0].copy(), fall * (-.7 if s > 0 else -.25))
            whole = Matrix.Rotation(pi / 2 * fall * .96, 3, 'Z')
        if whole:
            pivot = Vector((0, size * .9 if action == 'death' else 0, 0))
            for n, item in list(points.items()):
                a, b = item[0], item[1]
                turned = whole @ item[2] if len(item) > 2 else whole
                points[n] = (pivot + whole @ (a - pivot), pivot + whole @ (b - pivot), turned)
        if action == 'death':
            settle = bump(t, .66, .74, .9)
            drop = Vector((size * .2 * fall, (-skin.low(points) - .003) * smooth(t / .14) + size * .06 * settle, 0))
            points = {n: (item[0] + drop, item[1] + drop, item[2]) for n, item in points.items()}
        return points

    return pose


def finish(entry, g, bones, numbers, actions):
    return g, bones, list(ANIMAL_ACTIONS) + actions, bird_pose(kit.Skin(g, bones), numbers)


# -- chicken -----------------------------------------------------------------

def chicken(entry):
    """White hen: plump S-curve, red comb and wattles, fanned tail, scaly feet."""
    white, shade, cream, red, yellow, dark = '#f4efe2', '#d8ccb4', '#e9dfc8', '#d3372c', '#efa91f', '#2a1d1c'
    leg = [(.066, .25, -.012), (.082, .178, .045), (.082, .108, -.022), (.082, .024, .012)]
    trunk = dict(pelvis=((0, .29, -.10), (0, .305, -.02)), spine=((0, .305, -.02), (0, .31, .09)),
                 neck=((0, .345, .11), (0, .48, .168)), head=((0, .48, .168), (0, .50, .26)),
                 jaw=((0, .495, .225), (0, .482, .28)))
    tail = [(0, .355, -.17), (0, .44, -.24), (0, .52, -.29)]
    bones = bird_bones(trunk, tail, leg, [(.126, .352, .065), (.142, .318, -.055)],
                       [(.138, .352, .015), (.11, .35, -.175)])

    b = Body()
    b.blob((0, .29, .06), (.125, .132, .118), 'spine', .05)
    b.segment((0, .292, .05), (0, .315, -.085), (.130, .125), (.102, .104), ('spine', 'pelvis'), .07)
    b.segment((0, .325, -.085), (0, .385, -.165), (.085, .085), (.034, .05), 'pelvis', .06)
    b.segment((0, .34, .095), (0, .445, .158), (.078, .082), (.049, .052), 'neck', .06)
    b.segment((0, .445, .158), (0, .51, .175), (.049, .052), (.047, .05), 'neck', .025)
    b.blob((0, .522, .182), (.058, .058, .064), 'head', .024)
    for side, s in SIDES:
        b.blob((s * .072, .238, -.008), (.043, .068, .055), 'back_%s_upper' % side, .03)

    g = Mesh(entry['id'])
    skin = b.skin(1150, cell=.0068, smooth=4, paint=white, sigma=.018)
    skin.paint(shade, lambda c, n: n.y < -.5 and c.y < .3)
    skin.jitter(.016)
    skin.into(g)

    for side, s in SIDES:
        points = [(x * s, y, z) for x, y, z in leg]
        kit.limb(points, [(0, .7, .03, .034, white), (1, 0, .029, .033, white), (1, .55, .020, .022, white),
                          (1, 1.0, .0125, .0135, yellow), (2, .12, .0115, .012, yellow)],
                 ['back_%s_%s' % (side, n) for n in ('upper', 'lower', 'foot')], sides=7).into(g)
    feet(g, leg, .012, yellow, dark, .066, .034)

    arm, hand = wing(skin, [(.092, .34, .032), (.058, .336, .078), (.008, .322, .094), (-.045, .32, .084),
                            (-.078, .325, .045)],
                     [(.04, .336, .040), (-.01, .328, .074), (-.07, .332, .068), (-.125, .346, .046),
                      (-.16, .358, .022)], (cream, shade, '#bfae8c'), .055)
    for side, s in SIDES:
        arm_ = arm if s > 0 else arm.mirrored()
        hand_ = hand if s > 0 else hand.mirrored()
        arm_.into(g, bone='wing_' + side, weights=None)
        hand_.into(g, bone='wing_tip_' + side, weights=None)

    # fanned tail: sickle feathers standing up behind the rump
    for x, tip, width, colour, end in (
            (0, (0, .545, -.268), .082, white, shade),
            (.022, (.062, .525, -.292), .078, cream, shade), (-.022, (-.062, .525, -.292), .078, cream, shade),
            (.036, (.105, .47, -.296), .072, white, shade), (-.036, (-.105, .47, -.296), .072, white, shade),
            (0, (0, .475, -.305), .075, shade, None)):
        quill = feather((x, .345, -.125), tip, width, .011, colour, (0, .75, .66), end)
        quill.into(g, weights=[{'tail': 1 - smooth((-v.z - .2) / .09), 'tail_tip': smooth((-v.z - .2) / .09)}
                               for v in quill.verts])
    g.bone = None

    comb = extrude([(.128, .548), (.122, .598), (.146, .588), (.155, .628), (.176, .602), (.197, .636),
                    (.212, .598), (.238, .603), (.237, .562), (.215, .55), (.175, .562)],
                   -.0095, .0095, red, axis='X', bevel=.004)
    comb.into(g, bone='head')
    for s in (-1, 1):
        lathe([(0, -.040), (.010, -.036), (.0155, -.022), (.012, -.002), (.006, .012), (0, .016)], 8, red,
              center=(s * .013, .482, .232)).into(g, bone='head')
    lathe([(0, -.012), (.02, -.006), (.02, .006), (0, .012)], 8, red, axis='Z',
          center=(0, .512, .238)).into(g, bone='head')
    beak(g, (0, .512, .236), .056, .042, .032, yellow, tone(yellow, .84))
    kit.eye(skin, (.20, .545, .34), (.025, .533, .205), (.82, .05, .57), .0145,
            ball=dark, iris='#f08a1c', pupil=(.58, .58), sink=.34).into(g, bone='head')
    g.socket('mouth', (0, .50, .295), 'head')
    g.socket('back', (0, .43, 0), 'spine')
    g.bone = None
    numbers = dict(hop=False, bob=.30, beats=4, jump=0, height=.12, overlap=.02,
                   walk=(2, .62, .34, {'L': 0, 'R': .5}), run=(2, .38, .40, {'L': 0, 'R': .5}),
                   eat=(.62, .95, -.05), rest_sink=-.006, rest_neck=-.1)
    return finish(entry, g, bones, numbers, ['flap'])


# -- songbird ----------------------------------------------------------------

def bird(entry):
    """Bluebird: big-headed songbird, orange breast, folded wings, forked tail."""
    blue, deep, orange, white, navy, dark = '#2e80c4', '#245b98', '#ea8435', '#f3ede0', '#22344f', '#1c1618'
    leg = [(.026, .086, -.006), (.031, .066, .018), (.031, .042, -.010), (.031, .008, .004)]
    trunk = dict(pelvis=((0, .108, -.045), (0, .112, -.005)), spine=((0, .112, -.005), (0, .117, .03)),
                 neck=((0, .128, .038), (0, .165, .062)), head=((0, .165, .062), (0, .17, .11)),
                 jaw=((0, .168, .098), (0, .165, .135)))
    tail = [(0, .112, -.075), (0, .117, -.14), (0, .122, -.205)]
    bones = bird_bones(trunk, tail, leg, [(.052, .134, .034), (.057, .122, -.042)],
                       [(.057, .132, .006), (.036, .122, -.13)])

    b = Body()
    b.blob((0, .112, .022), (.058, .058, .058), 'spine', .02)
    b.segment((0, .11, .015), (0, .113, -.045), (.057, .054), (.036, .036), ('spine', 'pelvis'), .03)
    b.segment((0, .114, -.045), (0, .116, -.085), (.030, .028), (.015, .011), 'pelvis', .022)
    b.segment((0, .128, .035), (0, .17, .064), (.043, .042), (.038, .038), 'neck', .024)
    b.blob((0, .178, .070), (.047, .045, .047), 'head', .012)

    g = Mesh(entry['id'])
    skin = b.skin(1200, cell=.0030, smooth=4, paint=blue, sigma=.008)
    breast = union(ellipsoid_field((0, .118, .082), (.058, .060, .056)),
                   ellipsoid_field((0, .148, .098), (.040, .030, .040)))
    belly = ellipsoid_field((0, .055, -.012), (.066, .046, .085))
    skin = kit.paint_field(skin, breast, orange)
    skin = kit.paint_field(skin, belly, white)
    skin.jitter(.022)
    skin.into(g)

    for side, s in SIDES:
        points = [(x * s, y, z) for x, y, z in leg]
        kit.limb(points, [(0, .6, .012, .013, white), (1, 0, .011, .012, white), (1, .6, .0075, .0078, white),
                          (1, 1.0, .0048, .005, '#8a5a45'), (2, .1, .0046, .005, '#8a5a45')],
                 ['back_%s_%s' % (side, n) for n in ('upper', 'lower', 'foot')], sides=6).into(g)
    feet(g, leg, .0046, '#8a5a45', dark, .027, .018)

    arm, hand = wing(skin, [(.048, .128, .015), (.031, .126, .035), (.004, .119, .041), (-.028, .114, .034),
                            (-.048, .114, .020)],
                     [(.018, .128, .016), (-.012, .118, .029), (-.05, .111, .026), (-.092, .110, .018),
                      (-.118, .113, .010)], (blue, deep, navy), .024)
    for side, s in SIDES:
        (arm if s > 0 else arm.mirrored()).into(g, bone='wing_' + side, weights=None)
        (hand if s > 0 else hand.mirrored()).into(g, bone='wing_tip_' + side, weights=None)

    for x, tip, width, colour in ((0, (0, .122, -.19), .034, deep),
                                  (.007, (.031, .118, -.212), .026, navy), (-.007, (-.031, .118, -.212), .026, navy),
                                  (.004, (.014, .120, -.202), .028, blue), (-.004, (-.014, .120, -.202), .028, blue)):
        quill = feather((x, .112 + x * .12, -.062), tip, width, .0062 + abs(x) * .09, colour, (0, 1, -.05), None)
        quill.into(g, weights=[{'tail': 1 - smooth((-v.z - .11) / .06), 'tail_tip': smooth((-v.z - .11) / .06)}
                               for v in quill.verts])
    g.bone = None
    beak(g, (0, .172, .110), .034, .022, .019, '#4a3c3a', '#c98a3c', drop=.12)
    kit.eye(skin, (.12, .20, .19), (.022, .186, .09), (.76, .04, .65), .0118,
            ball=dark, sink=.36).into(g, bone='head')
    g.socket('mouth', (0, .17, .148), 'head')
    g.socket('back', (0, .175, 0), 'spine')
    g.bone = None
    numbers = dict(hop=True, bob=0, beats=3, jump=.42, height=.11, overlap=.008,
                   walk=(4, .42, .14, {'L': 0, 'R': 0}), run=(3, .34, .22, {'L': 0, 'R': .06}),
                   eat=(.62, .7, -.1), rest_sink=-.002, rest_neck=-.12)
    return finish(entry, g, bones, numbers, ['flap', 'takeoff', 'fly', 'glide', 'land'])


BIRDS = {'chicken': chicken, 'bird': bird}
