"""Octopus, manta ray and sea turtle (MIT)."""
from math import sin, cos, pi, tau, sqrt
from mathutils import Vector, Matrix
from geometry import Mesh
from sculpt import Body
from solids import Solid, lathe, tube, tone, loft, noise
import beast_kit as kit
from beast_kit import smooth, bump
from sea_kit import SIDES, hull, border, fin, dip, flip, mouth, spot, groove, solve, spin, profile

ACTIONS = ['idle', 'swim', 'turn', 'hit', 'death']


def along(joints):
    """Weights for a limb: joints [(u, bone before, bone after, blend)...] -> f(u)."""
    def weights(u):
        result = {joints[0][1]: 1.0}
        for at, before, after, blend in joints:
            k = smooth((u - at + blend) / (2 * blend))
            if k > 0:
                whole = result.get(before, 0)
                result[before] = whole * (1 - k)
                result[after] = whole * k
        return {n: w for n, w in result.items() if w > .001}
    return weights


# -- octopus ---------------------------------------------------------------------

ARM_CURLS = (   # lean of the curl out of the vertical plane, size, sideways sway
    (.35, 1.0, .05), (1.25, .86, -.07), (-.45, .78, .06), (-1.15, .95, .08),
    (.55, .90, -.05), (-1.35, 1.0, .07), (.15, .82, -.06), (1.05, .92, -.08))


def arm_path(index):
    """Centre line [(point, radius, u)...]; u is the distance from the axis if stretched."""
    lean, size, sway = ARM_CURLS[index]
    a = index * tau / 8
    out, side, up = Vector((cos(a), 0, sin(a))), Vector((-sin(a), 0, cos(a))), Vector((0, 1, 0))
    path = []
    for r, y, radius in ((.09, .050, .112), (.20, .004, .108), (.32, -.062, .095), (.44, -.108, .083),
                         (.56, -.136, .071), (.68, -.150, .060), (.785, -.159, .050)):
        path.append((out * r + up * y + side * sway * sin((r - .2) * 6.5) * smooth((r - .2) / .3), radius, r))
    start, turn_up = path[-1][0], (up * cos(lean) + side * sin(lean)).normalized()
    # the tip rolls up like a watch spring
    centre = start + turn_up * .104 * size + out * .060
    for i, angle in enumerate((-1.0, -.38, .22, .86, 1.56, 2.34, 3.22, 4.2)):
        radius = size * (.118 - .0112 * i)
        point = centre + out * cos(angle) * radius + turn_up * sin(angle) * radius
        point.y = max(point.y, -.172 + (.042 - .0044 * i))
        path.append((point, .0425 - .0049 * i, .86 + i * .031))
    return path, out, side


def octopus(entry):
    skin_, light, pale, sucker, dark = '#8f5aa9', '#c48ad0', '#efc3cd', '#fbe9e2', '#4a2b62'
    b = Body()
    b.blob((0, .085, .035), (.200, .135, .185), 'body', .05)
    b.segment((0, .13, .0), (0, .40, -.110), (.165, .165), (.205, .200), ('body', 'mantle'), .08)
    b.blob((0, .455, -.135), (.232, .225, .222), 'mantle', .06)
    b.blob((0, .625, -.215), (.130, .100, .125), 'mantle', .10)
    b.blob((.138, .198, .098), (.074, .072, .076), 'body', .035, mirror='body')
    skin = b.skin(1000, cell=.012, paint=skin_, sigma=.035)
    skin.paint(lambda c, n: tone(skin_, 1.10 - .30 * smooth((.30 - c.y) / .34)))
    skin.jitter(.02)
    g = Mesh(entry['id'])
    skin.into(g)
    bones = [('body', (0, 0, -.1), (0, 0, .4), None),
             ('mantle', (0, .17, -.02), (0, .62, -.21), 'body')]

    web, web_weights = [], []
    for i in range(8):
        a = i * tau / 8
        p = (cos(a) * .17, 0, sin(a) * .17)
        q = Vector((cos(a) * .6, -.15, sin(a) * .6))
        r = Vector((cos(a), -.08, sin(a)))
        name, half = 'arm%d' % i, q.lerp(r, .5)
        bones += [(name, p, tuple(q), 'body'), (name + 'tip', tuple(q), tuple(half), name),
                  (name + 'end', tuple(half), tuple(r), name + 'tip')]
        weight = along([(.17, 'body', name, .07), (.60, name, name + 'tip', .10),
                        (.80, name + 'tip', name + 'end', .07)])
        path, out, side = arm_path(i)
        centres = [x[0] for x in path]
        sides = 6
        arm = tube(centres, [x[1] for x in path], skin_, sides=sides, flat=.86)
        # rings keep the section flat side down: find each face's place round the arm
        for f, face in enumerate(arm.faces):
            ring = min(v // sides for v in face)
            centre = (centres[ring] + centres[min(ring + 1, len(centres) - 1)]) / 2
            off = arm.center(f) - centre
            ahead = (centres[min(ring + 1, len(centres) - 1)] - centres[max(0, ring)])
            inner = under(ahead, side)
            t = ring / (len(centres) - 1)
            shade = tone(skin_, 1.0 + .22 * t)
            arm.tags[f] = (pale if off.normalized().dot(inner) > .30 else shade, 0)
        arm.jitter(.03, seed=i)
        arm.into(g, weights=[weight(path[v // sides][2]) for v in range(len(arm.verts))])
        # zigzag row of suckers on the inner side of the arm
        for j in range(9):
            u = 2.7 + j * .92
            k = min(int(u), len(path) - 2)
            f = u - k
            here = centres[k].lerp(centres[k + 1], f)
            radius = path[k][1] * (1 - f) + path[k + 1][1] * f
            ahead = (centres[k + 1] - centres[k]).normalized()
            inner = under(ahead, side)
            across = ahead.cross(inner).normalized()
            seat = here + inner * radius * .74 + across * radius * .36 * (1 if j % 2 else -1)
            size = radius * .46
            cup = lathe([(0, -.3), (.95, -.25), (.80, .42), (0, .20)], 5, sucker, axis='Z').scale((size, size, size))
            cup.transform(Matrix((across, inner.cross(across), inner)).transposed(), seat)
            w = weight(path[k][2] * (1 - f) + path[k + 1][2] * f)
            cup.into(g, weights=[w] * len(cup.verts))
        # web between this arm and the next: on the arm, then the scallop between
        n = (i + 1) % 8
        b2 = (i + .5) * tau / 8
        third = path[3][0].lerp(path[4][0], .4)
        web.append((third + Vector((0, .012, 0)), {name: 1.0}))
        web.append((Vector((cos(b2) * .335, -.085, sin(b2) * .335)), {name: .45, 'arm%d' % n: .45, 'body': .1}))
    count = len(web)
    verts, weights = [], []
    for lift in (.012, -.012):
        for k in range(count):
            a = k * tau / count
            verts.append(Vector((cos(a) * .15, .035 + lift, sin(a) * .15)))
            weights.append({'body': 1.0})
        for k, (point, w) in enumerate(web):
            half = point * .62 + Vector((0, .018 + lift, 0))
            verts.append(half)
            weights.append({**{n: x * .7 for n, x in w.items()}, 'body': w.get('body', 0) * .7 + .3})
        for point, w in web:
            verts.append(point + Vector((0, lift * .4, 0)))
            weights.append(w)
    faces, paints = [], []
    rows = 3
    for layer in (0, 1):
        for row in range(rows - 1):
            for k in range(count):
                a, b_ = layer * rows * count + row * count + k, layer * rows * count + row * count + (k + 1) % count
                faces.append((a, b_, b_ + count, a + count))
                paints.append(tone(skin_, .90) if layer == 0 else pale)
    for row in (0, rows - 1):
        for k in range(count):
            a, b_ = row * count + k, row * count + (k + 1) % count
            faces.append((a, b_, b_ + rows * count, a + rows * count))
            paints.append(light)
    Solid(verts, faces, paints).recalc().into(g, weights=weights)

    # mottled mantle, funnel and eyes with a slit pupil
    for x, y, z, radius in ((.50, .62, .10, .036), (.90, .36, .06, .034), (.95, .56, -.16, .042), (.18, .78, -.02, .026),
                            (.80, .30, -.42, .036), (.36, .40, .50, .024), (.60, .62, -.70, .040), (.62, .95, -.30, .030),
                            (.16, .50, -1.0, .034), (.40, .16, -.80, .028)):
        aim = Vector((0, .45, -.14))
        start = aim + (Vector((x, y, z)) - aim).normalized() * 1.2
        mark = spot(skin, start, (aim - start).normalized(), radius, light, 7, .10)
        for s in (mark, flip(mark)):
            s.into(g, bone='mantle', weights=None)
    funnel = tube([(.085, .055, .12), (.115, .040, .205), (.130, .052, .262)], [.052, .040, .034], tone(skin_, 1.08), sides=8)
    funnel.into(g, bone='body', weights=None)
    tube([(.126, .049, .246), (.1315, .0532, .2665)], [.024, .026], dark, sides=8).into(g, bone='body', weights=None)
    kit.eye(skin, (.60, .240, .42), (.150, .215, .110), (.80, .12, .52), .050, ball='#17121c', iris='#f5c84c',
            pupil=(.74, .30), sink=.36).into(g, bone='body', weights=None)
    g.bone = None
    return g, bones, octopus_pose, ACTIONS


def under(ahead, side):
    """Direction of the sucker side: down on a flat arm, inwards in the curl."""
    ahead = ahead.normalized()
    normal = ahead.cross(side)
    if normal.length < .2:
        normal = ahead.cross(Vector((0, 0, 1)))
    normal = normal.normalized()
    return normal


def octopus_pose(bones, action, t):
    p = t * tau
    raise_, sweep, local = {}, {}, {}
    pitch = yaw = roll = lean = tilt = 0.0
    shift = Vector((0, 0, 0))
    for i in range(8):
        q = p + i * 2.4
        a = [.05 * sin(q), .10 * sin(q - 1.0), .24 * sin(q - 2.0)]
        s = [.05 * sin(q + .9), .08 * sin(q), .10 * sin(q - 1.0)]
        if action == 'swim':
            # jet stroke: slow opening, quick closing, arms trail behind the mantle
            x = (t * 2) % 1
            close = smooth((x - .52) / .22) if x > .5 else 1 - smooth(x / .46)
            ripple = .10 * sin(p * 2 + i * .8)
            a = [-.55 - .55 * close + ripple * .4, .10 - .34 * close, .35 - .60 * close + ripple]
            s = [.03 * sin(q), .05 * sin(q), 0]
        elif action == 'turn':
            k = sin(pi * t) ** 2
            s = [x - .30 * k * (j + 1) / 2 for j, x in enumerate(s)]
            a = [x + .08 * k for x in a]
        elif action == 'hit':
            k = sin(pi * min(1, t * 1.05)) if t < .95 else 0
            a = [x * (1 - k) + k * y for x, y in zip(a, (.42, .55, .70))]
        elif action == 'death':
            k = smooth(t / .75)
            twitch = .25 * sin(p * 3 + i) * (1 - smooth(t / .55)) * smooth(t / .1)
            a = [a[0] * (1 - k) + k * (.02 + .04 * sin(i * 2.1)) + twitch * .4,
                 a[1] * (1 - k) - .03 * k + twitch, a[2] * (1 - k) - .30 * k + twitch]
            s = [x * (1 - k) + k * .16 * sin(i * 1.7 + j) for j, x in enumerate(s)]
        raise_[i], sweep[i] = a, s
    if action == 'idle':
        lean, shift.y = .05 * sin(p), .012 * sin(p + .6)
    elif action == 'swim':
        x = (t * 2) % 1
        push = smooth((x - .50) / .25) * (1 - smooth((x - .78) / .22)) if x > .5 else 0
        pitch, lean = 1.02, .10 * sin(p * 2)
        shift = Vector((0, .02 * sin(p * 2) + .10, .10 * push))
    elif action == 'turn':
        k = sin(pi * t) ** 2
        yaw, roll, lean = .65 * k, .18 * k, .10 * k
    elif action == 'hit':
        k = sin(pi * min(1, t * 1.05)) if t < .95 else 0
        shift, lean, pitch = Vector((.05 * k, .03 * k, -.10 * k)), -.35 * k, -.16 * k
    elif action == 'death':
        k = smooth((t - .08) / .7)
        lean, tilt, roll = -.55 * k, 1.05 * k, .06 * k
        shift.y = -.015 * k
    for i in range(8):
        angle = i * tau / 8
        tangent = Vector((-sin(angle), 0, cos(angle)))
        for j, tail in enumerate(('', 'tip', 'end')):
            local['arm%d%s' % (i, tail)] = (Matrix.Rotation(sweep[i][j], 3, 'Y')
                                            @ Matrix.Rotation(raise_[i][j], 3, tangent))
    local['mantle'] = spin(x=lean, z=tilt)
    return solve(bones, local, spin(x=pitch, y=yaw, z=roll), shift, (0, 0, 0))


# -- manta ray --------------------------------------------------------------------

def ray(entry):
    top, rim, belly, dot, ink = '#25527c', '#1a3a5c', '#eef0ea', '#8fdbe6', '#16232f'
    # x: front edge, back edge, upper bulge, lower bulge, centre height
    at = profile([(0, .515, -.520, .128, .072, 0), (.10, .525, -.515, .122, .070, 0), (.20, .490, -.455, .100, .060, .002),
                  (.32, .365, -.400, .068, .042, .012), (.46, .285, -.372, .046, .030, .023),
                  (.62, .195, -.362, .031, .021, .024), (.78, .080, -.366, .021, .015, .006),
                  (.92, -.050, -.384, .014, .010, -.030), (1.04, -.190, -.412, .009, .007, -.072),
                  (1.13, -.315, -.436, .005, .004, -.108), (1.17, -.405, -.446, .002, .002, -.126)])
    half = (.05, .10, .155, .21, .28, .36, .46, .57, .68, .79, .89, .98, 1.06, 1.125, 1.17)
    chord = ((.045, .42), (.13, .74), (.26, .95), (.42, 1.0), (.60, .82), (.78, .50), (.92, .20))
    rings = []
    stations = [-x for x in reversed(half)] + [0] + list(half)
    for x in stations:
        front, back, up, down, y = at(abs(x))
        ring = [(front, y)]
        ring += [(front + (back - front) * c, y + up * f) for c, f in chord]
        ring += [(back, y)]
        ring += [(front + (back - front) * c, y - down * f) for c, f in reversed(chord)]
        rings.append(ring)
    body = loft(stations, rings, top, axis='X')
    body.paint(belly, lambda c, n: n.y < 0)
    n_ring = len(rings[0])

    def edge(c, n):
        front, back, up, down, y = at(abs(c.x))
        k = (front - c.z) / max(.001, front - back)
        return n.y > 0 and (k > .86 or k < .05 or abs(c.x) > 1.03)
    body.paint(rim, edge)
    body.paint('#c3ced3', lambda c, n: n.y < 0 and edge(c, -n))
    body.jitter(.025)
    g = Mesh(entry['id'])
    joints = {}
    for s in (1, -1):
        joints[s] = along([(.20, 'body', 'wing%d' % s, .13), (.65, 'wing%d' % s, 'wingtip%d' % s, .24)])

    def weights(v):
        return joints[1 if v.x >= 0 else -1](abs(v.x))
    body.into(g, weights=[weights(v) for v in body.verts])
    for x, z, radius in ((.30, .10, .036), (.40, .17, .026), (.42, .02, .034), (.36, -.10, .028), (.52, .08, .027),
                         (.55, -.05, .032), (.47, -.17, .030), (.66, .01, .024), (.67, -.13, .029), (.59, -.24, .024),
                         (.79, -.08, .021), (.80, -.20, .024), (.33, -.24, .032), (.23, .22, .024), (.19, -.02, .030),
                         (.14, -.18, .034), (.92, -.20, .018), (.70, -.27, .020)):
        mark = spot(body, (x, 1, z), (0, -1, 0), radius, dot, 7, .07)
        w = joints[1](x)
        mark.into(g, weights=[weights(v) for v in mark.verts])
        other = flip(mark)
        other.into(g, weights=[weights(v) for v in other.verts])
    # head: rolled cephalic fins, wide mouth, eyes on the flanks
    horn = fin([((.125, .012, .470), (.238, .004, .430), .070), ((.148, .006, .575), (.238, -.004, .545), .052),
                ((.142, -.012, .655), (.215, -.022, .640), .034), ((.118, -.036, .706), (.160, -.042, .708), .012)],
               (0, 1, 0), rim, crest=.5)
    horn.paint(belly, lambda c, n: n.y < -.35)
    for part in (horn, flip(horn)):
        part.into(g, bone='body', weights=None)
    gape = loft([-.128, -.10, 0, .10, .128],
                [[(z + dz, y + dy) for dz, dy in ((.012, 0), (.004, h), (-.05, h * .8), (-.05, -h * .8), (.004, -h))]
                 for z, y, h in ((.508, -.004, .005), (.520, -.004, .017), (.512, -.004, .021), (.520, -.004, .017),
                                 (.508, -.004, .005))], ink, axis='X')
    gape.into(g, bone='body', weights=None)
    kit.eye(body, (1.2, .022, .432), (0, .022, .432), (1, .22, .42), .027, ball='#10151a', iris='#d8c98a',
            pupil=(.62, .62), sink=.30).into(g, bone='body', weights=None)
    for i in range(5):
        z = .27 - i * .058
        path = []
        for x in (.075, .105, .135, .160):
            point, normal = body.hit(Vector((x, -1, z - (x - .075) * .35)), Vector((0, 1, 0)))
            path.append(point + normal * .0015)
        slit = tube(path, [.002, .0065, .0065, .002], '#5b6d79', sides=4)
        for part in (slit, flip(slit)):
            part.into(g, weights=[weights(v) for v in part.verts])
    # tail with a small dorsal fin and claspers
    lobe = fin([((.035, .0, -.470), (.115, .0, -.450), .030), ((.050, -.004, -.585), (.108, -.004, -.555), .018),
                ((.072, -.008, -.650), (.094, -.008, -.640), .005)], (0, 1, 0), rim, crest=.5)
    for part in (lobe, flip(lobe)):
        part.into(g, bone='body', weights=None)
    fin([((0, .045, -.405), (0, .030, -.530), .020), ((0, .105, -.490), (0, .100, -.545), .010),
         ((0, .128, -.548), (0, .126, -.560), .003)], (1, 0, 0), rim).into(g, bone='body', weights=None)
    path = [(0, .012, -.44), (0, .012, -.58), (0, .010, -.74), (.004, .006, -.92), (.010, .000, -1.10), (.012, -.006, -1.28),
            (.006, -.010, -1.45), (-.006, -.012, -1.60)]
    whip = tube(path, [.040, .026, .020, .016, .0125, .0095, .0065, .002], rim, sides=6)
    lash = along([(.52, 'body', 'tail', .06), (1.02, 'tail', 'tail_tip', .22)])
    whip.into(g, weights=[lash(-v.z) for v in whip.verts])
    g.bone = None
    bones = [('body', (0, 0, -.1), (0, 0, .4), None)]
    for s in (-1, 1):
        middle = (s * .65, 0, -.075)
        bones += [('wing%d' % s, (s * .2, 0, 0), middle, 'body'),
                  ('wingtip%d' % s, middle, (s * 1.1, 0, -.15), 'wing%d' % s)]
    bones += [('tail', (0, .01, -.52), (0, .003, -1.02), 'body'), ('tail_tip', (0, .003, -1.02), (0, -.012, -1.6), 'tail')]
    return g, bones, ray_pose, ACTIONS


def ray_pose(bones, action, t):
    p = t * tau
    amount, cycles = {'idle': (.09, 1), 'swim': (.44, 1), 'turn': (.26, 1)}.get(action, (.16, 2))
    root, tip = {}, {}
    pitch = yaw = roll = sway = droop = 0.0
    shift = Vector((0, 0, 0))
    fade = 1.0
    if action == 'death':
        fade = 1 - smooth(t / .6)
    for s in (-1, 1):
        root[s] = fade * (amount * sin(p * cycles) + amount * .12)
        tip[s] = fade * amount * 1.25 * sin(p * cycles - 1.05)
    shift.y = -.13 * amount * sin(p * cycles - .25) * fade
    pitch = .10 * amount * sin(p * cycles + .9)
    if action == 'turn':
        k = sin(pi * t) ** 2
        yaw, roll, sway = .50 * k, .50 * k, -.35 * k
        tip[1] += .22 * k
        tip[-1] += -.12 * k
    elif action == 'hit':
        k = sin(pi * min(1, t * 1.05)) if t < .95 else 0
        for s in (-1, 1):
            root[s], tip[s] = root[s] * (1 - k) + .45 * k, tip[s] * (1 - k) + .5 * k
        shift += Vector((.05 * k, .03 * k, -.12 * k))
        pitch, sway = -.25 * k, .5 * k
    elif action == 'death':
        k = smooth(t / .8)
        roll = pi * k
        for s in (-1, 1):
            root[s] += .20 * k
            tip[s] += .28 * k
        droop = -.18 * k
    lash = .10 * sin(p - .8) + sway if action in ('idle', 'swim', 'turn') else sway
    local = {'tail': spin(x=droop + .25 * amount * sin(p * cycles - 1.6) * fade, y=lash),
             'tail_tip': spin(x=droop + .35 * amount * sin(p * cycles - 2.6) * fade, y=.16 * sin(p - 1.9) * fade + sway)}
    for s in (-1, 1):
        # the trailing edge lags: twist about the span while flapping
        twist = .22 * amount * cos(p * cycles) * fade
        local['wing%d' % s] = spin(z=s * root[s], x=twist)
        local['wingtip%d' % s] = spin(z=s * tip[s], x=twist)
    return solve(bones, local, spin(x=pitch, y=yaw, z=roll), shift, (0, 0, 0))


# -- sea turtle --------------------------------------------------------------------

def shell_point(u, v, lift=0.0):
    """Carapace: unit disc (sideways, forwards) -> author space."""
    rho = min(1.0, sqrt(u * u + v * v))
    height = .012 + .290 * (1 - rho ** 2.2) ** .92
    keel = .012 * (1 - min(1, abs(u) / .16)) * (1 - rho * rho)
    x, z = .405 * u * (1 + .10 * v), -.030 + .520 * v
    out = Vector((x * .55, .22, (z + .03) * .40)).normalized()
    return Vector((x, height + keel, z)) + out * lift


def scute(points, colours, seam=.93, rise=.011):
    """One horny plate: bevelled rim, raised field with growth rings."""
    outer, inner, core = colours
    n = len(points)
    cu, cv = sum(p[0] for p in points) / n, sum(p[1] for p in points) / n

    def ring(scale, lift):
        return [shell_point(cu + (u - cu) * scale, cv + (v - cv) * scale, lift) for u, v in points]
    verts = ring(seam, -.030) + ring(seam, .003) + ring(.72, rise) + ring(.36, rise * 1.25)
    faces, paints = [tuple(range(n - 1, -1, -1))], [outer]
    for row in range(3):
        for k in range(n):
            a, b = row * n + k, row * n + (k + 1) % n
            faces.append((a, b, b + n, a + n))
            shade = (outer, outer, inner)[row]
            paints.append(tone(shade, (.93, 1.0, 1.08)[int(noise((cu + k, cv, row)) * 3) % 3]))
    faces.append(tuple(range(3 * n, 4 * n)))
    paints.append(core)
    return Solid(verts, faces, paints).recalc()


def turtle(entry):
    seam, outer, inner, core = '#2f3a29', '#59693a', '#87904a', '#b7aa5c'
    skin_, spot_, belly, beak = '#7fa06a', '#4b6243', '#e9dcae', '#d8c98d'
    g = Mesh(entry['id'])
    # dark under-shell shows as seams between the plates
    sides = 24
    levels = (1.0, .94, .87, .68, .44, .2)
    verts = [shell_point(sin(tau * k / sides) * r, cos(tau * k / sides) * r, -.004) for r in levels for k in range(sides)]
    faces = [(j * sides + k, j * sides + (k + 1) % sides, (j + 1) * sides + (k + 1) % sides, (j + 1) * sides + k)
             for j in range(len(levels) - 1) for k in range(sides)]
    faces.append(tuple(range((len(levels) - 1) * sides, len(levels) * sides)))
    low = len(verts)
    under_ = ((.965, -.028), (.80, -.066), (.45, -.084))
    for r, y in under_:
        for k in range(sides):
            point = shell_point(sin(tau * k / sides) * r, cos(tau * k / sides) * r)
            verts.append(Vector((point.x, y, point.z)))
    for j in range(len(under_)):
        a0 = 0 if j == 0 else low + (j - 1) * sides
        b0 = low + j * sides
        faces += [(a0 + (k + 1) % sides, a0 + k, b0 + k, b0 + (k + 1) % sides) for k in range(sides)]
    faces.append(tuple(range(low + 2 * sides, low + 3 * sides)))
    shell = Solid(verts, faces, seam).recalc()
    shell.paint(lambda c, n: tone(belly, .95 if int((c.z + 1) * 7) % 2 else 1.0), lambda c, n: c.y < -.012)
    shell.into(g, bone='body', weights=None)
    colours = (outer, inner, core)
    cuts = (.840, .525, .178, -.178, -.525, -.830)
    middles = [(a + b) / 2 for a, b in zip(cuts, cuts[1:])]
    narrow, wide, rim = .165, .290, .875
    for a, b, m in zip(cuts, cuts[1:], middles):
        plate = scute([(-narrow, a), (-wide, m), (-narrow, b), (0, b), (narrow, b), (wide, m), (narrow, a), (0, a)], colours)
        plate.into(g, bone='body', weights=None)
    edges = (.775, .395, .0, -.395, -.775)
    arc = lambda v: (sqrt(max(0, rim * rim - v * v)), v)
    for i in range(4):
        points = [(wide, middles[i]), (narrow, cuts[i + 1]), (wide, middles[i + 1])]
        if i == 3:
            points += [(narrow, cuts[5])]
        points += [arc(edges[i + 1])]
        points += [arc((edges[i] + edges[i + 1]) / 2), arc(edges[i])]
        if i == 0:
            points += [(narrow, cuts[0])]
        plate = scute(points, colours)
        for part in (plate, flip(plate)):
            part.into(g, bone='body', weights=None)
    for k in range(sides):
        a, b = tau * (k + .06) / sides, tau * (k + .94) / sides
        ring = [(sin(x) * r, cos(x) * r) for x, r in ((a, .895), (b, .895), (b, 1.03), (a, 1.03))]
        flare = lambda u, v, lift: shell_point(u, v, lift) + Vector((0, -.006, 0)) if sqrt(u * u + v * v) > .95 else shell_point(u, v, lift)
        verts = [flare(u, v, -.016) for u, v in ring] + [flare(u, v, .010) for u, v in ring]
        for i, (x, r) in enumerate(((a, .895), (b, .895), (b, 1.03), (a, 1.03))):
            if r > 1:     # overhanging rim of the carapace
                for row in (0, 4):
                    q = verts[row + i]
                    verts[row + i] = Vector((sin(x) * 1.045 * .405 * (1 + .10 * cos(x)), .016 if row else -.012,
                                             -.030 + cos(x) * 1.045 * .520))
        plate = Solid(verts, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
                      tone(outer, 1.12 if k % 2 else 1.0)).recalc()
        plate.paint(core, lambda c, n: abs(n.y) < .6 and sqrt((c.x / .405) ** 2 + ((c.z + .03) / .52) ** 2) > 1.0)
        plate.into(g, bone='body', weights=None)

    # neck, head, beak
    head = hull([(.30, .080, -.070, .095, .0), (.42, .084, -.066, .082, .010), (.54, .100, -.062, .088, .016),
                 (.64, .124, -.058, .102, .028), (.73, .121, -.050, .097, .030), (.795, .094, -.038, .073, .024),
                 (.842, .054, -.024, .041, .014), (.866, .016, -.016, .014, .0)], .065, 14, skin_)
    head = kit.paint_field(head, border([(.3, -.020), (.6, -.022), (.75, -.022), (.9, -.03)]), belly)
    head = kit.paint_field(head, lambda p: .800 - p[:, 2] - p[:, 1] * .25, beak)
    head.jitter(.03)
    line = [(.685, -.012), (.725, -.020), (.80, -.010), (.90, .000)]
    skull, jaw = mouth(head, line, .004, '#a0545c')
    neck = along([(.42, 'body', 'head', .09)])
    skull.into(g, weights=[neck(v.z) for v in skull.verts])
    jaw.into(g, bone='jaw', weights=None)
    for start, way, radius, stretch in (((0, 1, .675), (0, -1, 0), .042, 1.25), ((.062, 1, .705), (-.25, -1, 0), .025, 1.2),
                                        ((.066, 1, .625), (-.25, -1, 0), .028, 1.2), ((1, .072, .600), (-1, 0, 0), .024, 1.1),
                                        ((1, .030, .655), (-1, 0, 0), .024, 1.1), ((0, 1, .585), (0, -1, 0), .026, 1.1),
                                        ((1, .025, .590), (-1, 0, 0), .019, 1.0), ((0, 1, .750), (0, -1, 0), .024, .9)):
        mark = spot(head, start, Vector(way).normalized(), radius, spot_, 6, .10, stretch)
        for part in ((mark,) if start[0] == 0 else (mark, flip(mark))):
            part.into(g, bone='head', weights=None)
    kit.eye(head, (1, .050, .742), (0, .050, .742), (1, .18, .38), .0255, ball='#17191a', iris='#3f2f22',
            pupil=(.7, .7), sink=.30).into(g, bone='head', weights=None)

    # flippers: long wings in front, short rudders behind
    front = fin([((.20, .010, .405), (.20, .000, .200), .075), ((.350, .000, .425), (.325, -.012, .205), .064),
                 ((.490, -.012, .385), (.440, -.026, .165), .050), ((.615, -.030, .290), (.545, -.042, .085), .037),
                 ((.710, -.050, .155), (.640, -.060, .000), .026), ((.770, -.066, .005), (.715, -.074, -.085), .016),
                 ((.800, -.080, -.130), (.785, -.082, -.155), .005)], (0, 1, 0), skin_)
    rear = fin([((.215, -.004, -.285), (.140, -.006, -.445), .055), ((.330, -.018, -.365), (.245, -.022, -.520), .040),
                ((.425, -.034, -.475), (.340, -.038, -.605), .025), ((.468, -.046, -.585), (.425, -.048, -.645), .008)],
               (0, 1, 0), skin_)
    for blade, bone, tip, joint, marks in (
            (front, 'front', 'front_tip', .50, ((.30, .365, .030), (.40, .345, .032), (.37, .270, .024), (.50, .285, .030),
                                                (.47, .205, .022), (.58, .205, .027), (.64, .105, .023), (.69, .010, .019))),
            (rear, 'rear', None, 0, ((.25, -.345, .024), (.33, -.420, .024), (.385, -.505, .020)))):
        blade.paint(belly, lambda c, n: n.y < -.2)
        blade.jitter(.03)
        for name, s in (('1', 1), ('-1', -1)):
            if tip:
                w = along([(.24, 'body', bone + name, .05), (joint, bone + name, tip + name, .10)])
            else:
                w = along([(.20, 'body', bone + name, .05)])
            part = blade if s > 0 else flip(blade)
            part.into(g, weights=[w(abs(v.x)) for v in part.verts])
            for x, z, radius in marks:
                mark = spot(blade, (x, 1, z), (0, -1, 0), radius, spot_, 6, .08)
                mark = mark if s > 0 else flip(mark)
                mark.into(g, weights=[w(abs(v.x)) for v in mark.verts])
    tube([(0, -.028, -.50), (0, -.034, -.575), (0, -.044, -.640)], [.034, .022, .005], skin_, sides=6).into(
        g, bone='body', weights=None)
    g.bone = None
    bones = [('body', (0, 0, -.1), (0, 0, .4), None),
             ('head', (0, .008, .40), (0, .030, .80), 'body'), ('jaw', (0, -.012, .685), (0, -.012, .85), 'head')]
    for s in (-1, 1):
        a, b = Vector((s * .25, 0, .3)), Vector((s * .7, 0, .12))
        elbow = a.lerp(b, .55)
        bones += [('front%d' % s, tuple(a), tuple(elbow), 'body'), ('front_tip%d' % s, tuple(elbow), tuple(b), 'front%d' % s),
                  ('rear%d' % s, (s * .25, 0, -.36), (s * .7, 0, -.54), 'body')]
    return g, bones, turtle_pose, ACTIONS


def turtle_pose(bones, action, t):
    p = t * tau
    amount, cycles = {'idle': (.13, 1), 'swim': (.52, 1), 'turn': (.34, 1)}.get(action, (.30, 2))
    pitch = yaw = roll = nod = look = 0.0
    jaw = .10 * max(0, sin(p)) if action == 'idle' else 0
    shift = Vector((0, 0, 0))
    fade = 1 - smooth(t / .55) if action == 'death' else 1.0
    flap, lag, twist = {}, {}, {}
    for s in (-1, 1):
        flap[s] = fade * (amount * sin(p * cycles) + amount * .10)
        lag[s] = fade * amount * .75 * sin(p * cycles - .95)
        twist[s] = fade * amount * .75 * cos(p * cycles)
    rear = {s: fade * amount * .45 * sin(p * cycles + 1.4) for s in (-1, 1)}
    steer = {1: 0.0, -1: 0.0}
    sweep = {1: 0.0, -1: 0.0}
    shift.y = -.055 * amount * sin(p * cycles - .3) * fade
    pitch = -.09 * amount * sin(p * cycles - .3) * fade
    nod = .14 * amount * sin(p * cycles + .3) * fade
    if action == 'idle':
        look = .22 * sin(p)
    elif action == 'turn':
        k = sin(pi * t) ** 2
        yaw, roll, look = .55 * k, .34 * k, .32 * k
        steer = {1: .35 * k, -1: .35 * k}
        sweep = {1: .10 * k, -1: -.35 * k}
    elif action == 'hit':
        k = sin(pi * min(1, t * 1.05)) if t < .95 else 0
        shift += Vector((.04 * k, .02 * k, -.09 * k))
        nod, pitch, jaw = -.38 * k, -.15 * k, .35 * k
        for s in (-1, 1):
            flap[s] = flap[s] * (1 - k) + .35 * k
            sweep[s] = -s * .45 * k
    elif action == 'death':
        k = smooth(t / .8)
        roll = pi * k
        nod, jaw = .30 * k, .22 * k
        for s in (-1, 1):
            flap[s] += .30 * k
            lag[s] += .25 * k
            rear[s] += .25 * k
    local = {'head': spin(x=nod - pitch * .6, y=look), 'jaw': spin(x=jaw)}
    for s in (-1, 1):
        axis = Vector((s * .45, 0, -.18)).normalized()
        local['front%d' % s] = (Matrix.Rotation(sweep[s], 3, 'Y') @ Matrix.Rotation(s * flap[s], 3, 'Z')
                                @ Matrix.Rotation(s * twist[s], 3, axis))
        local['front_tip%d' % s] = Matrix.Rotation(s * lag[s], 3, 'Z')
        local['rear%d' % s] = Matrix.Rotation(steer[s], 3, 'Y') @ Matrix.Rotation(s * rear[s], 3, 'Z')
    return solve(bones, local, spin(x=pitch, y=yaw, z=roll), shift, (0, 0, 0))


CREATURES = {'octopus': octopus, 'ray': ray, 'sea-turtle': turtle}
