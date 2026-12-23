"""Dolphin, sharks, tuna and reef fish with biting jaws (MIT)."""
from math import sin, cos, pi, tau, radians
from mathutils import Vector, Matrix
from geometry import Mesh
from solids import Solid, lathe, tube, tone
import beast_kit as kit
from beast_kit import smooth, bump
from sea_kit import (SIDES, hull, border, stripe, fin, fan, dip, flip, mouth, teeth, groove, spot,
                     chain, solve, spin)


def fish_bones(length, corner, tip, pectoral):
    """The frozen spine (body, tail, fluke) plus a jaw and two steering fins."""
    l = length
    bones = [('body', (0, 0, -l * .1), (0, 0, l * .32), None),
             ('tail', (0, 0, -l * .1), (0, 0, -l * .4), 'body'),
             ('fluke', (0, 0, -l * .4), (0, 0, -l * .64), 'tail'),
             ('jaw', (0, corner[1], corner[0]), (0, tip[1], tip[0]), 'body')]
    for side, s in SIDES:
        a, b = pectoral
        bones.append(('fin_' + side, (a[0] * s, a[1], a[2]), (b[0] * s, b[1], b[2]), 'body'))
    return bones


def assemble(g, length, body, head, jaw, body_parts, tail_parts, fins, extras=(), blend=.13):
    """Write all parts with their weights. ``fins``: right pectoral, mirrored here."""
    weights = chain([(-length * .1, 'body', 'tail'), (-length * .4, 'tail', 'fluke')], length * blend * .7)

    def soft(solid):
        solid.into(g, weights=[weights(v) for v in solid.verts])
    soft(head)
    for part in body_parts:
        soft(part)
    for part in tail_parts:
        soft(part)
    jaw.into(g, bone='jaw', weights=None)
    for bone, part in extras:
        part.into(g, bone=bone, weights=None)
    if fins:
        fins.into(g, bone='fin_R', weights=None)
        flip(fins).into(g, bone='fin_L', weights=None)
    g.bone = None


# -- motion ----------------------------------------------------------------------

def swimmer(length, vertical=False, wave=.32, beats=2, bite=.55, scull=.25, rest_wave=.10):
    """Travelling body wave; whales beat up and down, fish sideways."""
    def pose(bones, action, t):
        p = t * tau
        yaw = pitch = roll = 0.0
        shift = Vector((0, 0, 0))
        head = tail = fluke = 0.0          # bends in the plane of the stroke
        curl = 0.0                         # steady sideways bend
        jaw, fins, lift = 0.0, 0.0, 0.0

        def stroke(amount, cycles, phase=0.0):
            q = p * cycles + phase
            return (.20 * amount * sin(q + .5), .85 * amount * sin(q - .35), 1.15 * amount * sin(q - 1.45))
        if action == 'idle':
            head, tail, fluke = stroke(rest_wave, 1)
            shift.y = length * .008 * sin(p)
            fins = scull * .7 * sin(p * 2)
            lift = .12 * sin(p * 2 + 1)
            jaw = bite * .10 * max(0, sin(p * 2)) if not vertical else 0
        elif action == 'swim':
            head, tail, fluke = stroke(wave, beats)
            roll = 0 if vertical else .035 * sin(p * beats)
            shift.y = length * (.018 if vertical else .004) * sin(p * beats + (.9 if vertical else 0))
            fins = scull * .35 * sin(p * beats)
        elif action == 'turn':
            k = sin(pi * t) ** 2
            head, tail, fluke = (x * (1 - .5 * k) for x in stroke(wave * .7, beats))
            yaw, roll, curl = .55 * k, .42 * k, .55 * k
            fins, lift = -.35 * k, .2 * k
        elif action == 'attack':
            wind, dash = bump(t, 0, .16, .34), bump(t, .18, .42, 1.0)
            bitten = bump(t, .40, .52, .92)
            shift.z = length * (-.05 * wind + .24 * dash)
            jaw = bite * (bump(t, .12, .36, .47) + .3 * bump(t, .56, .64, .74))
            head, tail, fluke = (x * (.35 + 1.1 * bump(t, .05, .32, .75)) for x in stroke(wave, 3))
            yaw = .22 * sin(p * 4) * bitten
            pitch = -.14 * bump(t, .1, .36, .6) + .08 * bitten
            fins = -.4 * dash
        elif action == 'hit':
            k = sin(pi * min(1, t * 1.05)) if t < .95 else 0
            shift.x, shift.y = length * .06 * k, length * .015 * k
            yaw, roll, curl, jaw = .30 * k, .35 * k, -.7 * k, bite * .4 * k
            fins = .4 * k
        elif action == 'death':
            k = smooth(t / .8)
            struggle = 1 - smooth(t / .6)
            head, tail, fluke = (x * struggle for x in stroke(wave, 3))
            roll = pi * k
            shift.y = length * .03 * sin(pi * min(1, t * 1.2)) * struggle - length * .015 * k
            jaw = bite * .28 * k
            curl, lift = .16 * k, .35 * k
        if vertical:
            local = {'tail': spin(x=tail, y=curl), 'fluke': spin(x=fluke, y=curl * .9)}
            whole = spin(x=pitch + head, y=yaw, z=roll)
        else:
            local = {'tail': spin(y=tail + curl), 'fluke': spin(y=fluke + curl * .9)}
            whole = spin(x=pitch, y=yaw + head, z=roll)
        local['jaw'] = spin(x=jaw)
        for side, s in SIDES:
            local['fin_' + side] = spin(y=s * fins * .5, z=s * (lift + fins))
        return solve(bones, local, whole, shift, (0, 0, 0))
    return pose


# -- whale -----------------------------------------------------------------------

def dolphin(entry):
    """Bottlenose dolphin: beak with a smile, melon, falcate fin, notched flukes."""
    l = 2.3
    cape, flank, belly, dark = '#3f6583', '#7fa6bc', '#eee9de', '#2c4a63'
    body = hull([(1.250, -.050, -.084, .024, -.067), (1.232, -.032, -.106, .046, -.069),
                 (1.17, -.022, -.122, .061, -.072), (1.08, -.012, -.140, .074, -.078),
                 (1.03, .006, -.150, .086, -.078), (.995, .058, -.158, .106, -.066),
                 (.945, .118, -.171, .134, -.042), (.87, .170, -.190, .164, -.02), (.75, .210, -.220, .194, -.006),
                 (.58, .232, -.238, .212, 0), (.32, .250, -.254, .230, 0), (.05, .252, -.254, .232, 0),
                 (-.22, .236, -.228, .212, .005), (-.50, .200, -.182, .166, .01), (-.78, .160, -.138, .120, .012),
                 (-1.0, .114, -.094, .074, .012), (-1.16, .080, -.060, .046, .01), (-1.28, .046, -.030, .028, .008),
                 (-1.35, .022, -.006, .012, .008)], .14, 20, flank)
    body = kit.paint_field(body, border([(1.3, -.052), (1.05, -.045), (.97, .02), (.8, .085), (.5, .10), (.2, .06),
                                         (-.1, .012), (-.35, .03), (-.7, .055), (-1.3, .028)], below=False), cape)
    body = kit.paint_field(body, border([(1.3, -.078), (1.0, -.098), (.8, -.105), (.5, -.125), (.1, -.15), (-.3, -.125),
                                         (-.7, -.10), (-1.0, -.085), (-1.4, -.09)]), belly)
    body.jitter(.02)
    line = [(.925, -.052), (.965, -.078), (1.05, -.088), (1.16, -.078), (1.35, -.070)]
    head, jaw = mouth(body, line, .007, '#b9626a')

    back = fin([((0, .205, .15), (0, .185, -.31), .050), ((0, .33, .012), (0, .318, -.250), .032),
                ((0, .41, -.092), (0, .398, -.235), .022), ((0, .475, -.198), (0, .466, -.262), .012),
                ((0, .515, -.300), (0, .511, -.316), .004)], (1, 0, 0), cape).jitter(.03)
    flukes = [((.0, .008, -1.15), (0, .008, -1.335), .042), ((.10, .008, -1.185), (.085, .008, -1.402), .032),
              ((.25, .008, -1.262), (.215, .008, -1.418), .020), ((.385, .008, -1.360), (.355, .008, -1.432), .011),
              ((.47, .008, -1.455), (.462, .008, -1.466), .003)]
    left = [((-a[0], a[1], a[2]), (-b[0], b[1], b[2]), t) for a, b, t in flukes]
    tail = fin(left[:0:-1] + flukes, (0, 1, 0), cape).jitter(.03)
    pectoral = fin([((.13, -.13, .62), (.14, -.16, .37), .040), ((.26, -.205, .555), (.25, -.222, .335), .030),
                    ((.40, -.270, .445), (.365, -.278, .272), .021), ((.53, -.328, .295), (.485, -.330, .182), .013),
                    ((.635, -.365, .105), (.615, -.366, .080), .004)], (0, 1, 0), dark).jitter(.03)
    parts = [back]
    blow = spot(body, (0, 1, .80), (0, -1, 0), .022, '#1f3344', 6, .02, .6)
    g = Mesh(entry['id'])
    eyes = kit.eye(body, (1, -.012, .868), (0, -.012, .868), (1, .04, .22), .023, ball='#14181c', sink=.45)
    bones = fish_bones(l, line[0], (1.24, -.09), ((.14, -.15, .50), (.40, -.27, .37)))
    assemble(g, l, body, head, jaw, parts, [tail], pectoral, [('body', eyes), ('body', blow)])
    g.socket('mouth', (0, -.075, 1.25), 'body')
    g.socket('back', (0, .27, .22), 'body')
    return g, bones, swimmer(l, vertical=True, wave=.30, beats=2, bite=.42, scull=.22, rest_wave=.10)


# -- sharks -----------------------------------------------------------------------

def shark(entry, rows, paints, line, back, second, anal, pelvic, pectoral, upper, lower, tips, head=None,
          eyes=None, gills=.66, tooth=.030):
    """Common shark: countershaded hull, five gill slits, asymmetric tail."""
    l = 3
    top, flank, belly = paints
    body = hull(rows, .19, 20, flank)
    body = kit.paint_field(body, border([(1.4, .005), (1.0, -.005), (.5, -.03), (0, -.035), (-.45, .005),
                                         (-1.0, .015), (-1.6, .0)], below=False), top)
    body = kit.paint_field(body, border([(1.4, -.012), (1.05, -.055), (.5, -.105), (.05, -.115), (-.30, -.045),
                                         (-.60, -.075), (-1.0, -.045), (-1.6, -.03)]), belly)
    if head:
        body = head(body, paints)
    body.jitter(.02)
    skull, jaw = mouth(body, line, .008, '#8c3a45')
    vertical = (1, 0, 0)
    fins = [fin(back, vertical, top), fin(second, vertical, top), fin(anal, vertical, top)]
    for part, point, way in zip(fins, tips[:3], ((0, 1, -.25), (0, 1, -.3), (0, -1, -.3))):
        if point:
            fins[fins.index(part)] = dip(part, point, way, tips[-1])
    hips = fin(pelvic, (0, 1, 0), top)
    fins += [hips, flip(hips)]
    lobes = [fin(upper, vertical, top), fin(lower, vertical, top)]
    for i, (point, way) in enumerate(((tips[3], (0, 1, -.5)), (tips[4], (0, -1, -.4)))):
        if point:
            lobes[i] = dip(lobes[i], point, way, tips[-1])
    wing = fin(pectoral, (0, 1, 0), top)
    wing.paint(belly, lambda c, n: n.y < -.2)
    if tips[5]:
        wing = dip(wing, tips[5], (1, -.2, -.6), tips[-1])
    for part in fins + lobes + [wing]:
        part.jitter(.03)
    extras = [('body', eyes(body))]
    for i in range(5):
        z = gills - i * .062
        slit = groove(body, [(z - .012, .085 - i * .004), (z + .012, .03), (z + .010, -.035), (z - .018, -.095)],
                      .0085, tone(top, .42))
        extras += [('body', slit), ('body', flip(slit))]
    center = line[0][0] + .06
    extras.append(('body', teeth(body, line, center, 15, 1.75, tooth)))
    extras.append(('jaw', teeth(body, line, center, 13, 1.65, tooth, upper=False, inset=.17)))
    g = Mesh(entry['id'])
    a, b = Vector(pectoral[0][0]).lerp(Vector(pectoral[0][1]), .5), Vector(pectoral[2][0]).lerp(Vector(pectoral[2][1]), .5)
    bones = fish_bones(l, line[0], (line[-2][0], line[-2][1] - .02), (tuple(a), tuple(b)))
    assemble(g, l, body, skull, jaw, fins, lobes, wing, extras)
    g.socket('mouth', (0, line[-2][1], line[-2][0]), 'body')
    g.socket('back', (0, .28, .3), 'body')
    return g, bones, swimmer(l, wave=.27, beats=2, bite=.62, scull=.12, rest_wave=.11)


TRUNK = [(.76, .214, -.192, .256, .01), (.5, .252, -.234, .276, 0), (.2, .276, -.254, .281, 0),
         (-.1, .264, -.242, .263, 0), (-.45, .220, -.198, .213, .005), (-.80, .160, -.140, .151, .008),
         (-1.10, .112, -.090, .099, .01), (-1.30, .082, -.058, .066, .012), (-1.44, .058, -.034, .042, .014),
         (-1.55, .036, -.008, .018, .014)]


def reef_shark(entry):
    """Blacktip reef shark."""
    ink = '#20272d'
    rows = [(1.38, .034, -.006, .030, .012), (1.355, .056, -.024, .078, .013), (1.28, .088, -.050, .128, .016),
            (1.15, .130, -.092, .180, .02), (.98, .172, -.140, .223, .02)] + TRUNK

    def eyes(body):
        return kit.eye(body, (1, .052, 1.105), (0, .052, 1.105), (1, .10, .30), .030, ball='#15191c',
                       iris='#c8b46a', pupil=(.34, .78), sink=.42)
    return shark(
        entry, rows, ('#567183', '#86a0ae', '#efede3'), [(.86, -.040), (.94, -.066), (1.06, -.082), (1.24, -.090), (1.5, -.090)],
        back=[((0, .23, .33), (0, .25, -.17), .055), ((0, .38, .185), (0, .365, -.125), .038),
              ((0, .52, .035), (0, .50, -.130), .024), ((0, .64, -.110), (0, .625, -.188), .012),
              ((0, .70, -.225), (0, .695, -.243), .004)],
        second=[((0, .14, -.86), (0, .125, -1.06), .024), ((0, .22, -.965), (0, .20, -1.085), .013),
                ((0, .275, -1.065), (0, .270, -1.112), .004)],
        anal=[((0, -.115, -.88), (0, -.090, -1.08), .024), ((0, -.19, -.985), (0, -.17, -1.105), .013),
              ((0, -.250, -1.085), (0, -.246, -1.130), .004)],
        pelvic=[((.07, -.145, -.42), (.05, -.135, -.63), .030), ((.19, -.215, -.52), (.14, -.205, -.67), .016),
                ((.275, -.255, -.645), (.262, -.255, -.680), .004)],
        pectoral=[((.18, -.115, .64), (.17, -.140, .24), .055), ((.40, -.200, .505), (.35, -.217, .165), .038),
                  ((.60, -.270, .325), (.525, -.280, .100), .023), ((.76, -.330, .125), (.70, -.335, .020), .012),
                  ((.865, -.366, -.060), (.850, -.367, -.082), .004)],
        upper=[((0, .035, -1.31), (0, .0, -1.60), .050), ((0, .20, -1.450), (0, .12, -1.710), .038),
               ((0, .40, -1.590), (0, .31, -1.800), .026), ((0, .56, -1.710), (0, .465, -1.862), .017),
               ((0, .60, -1.742), (0, .555, -1.832), .015), ((0, .67, -1.800), (0, .600, -1.900), .012),
               ((0, .76, -1.885), (0, .735, -1.914), .004)],
        lower=[((0, -.02, -1.34), (0, .02, -1.60), .046), ((0, -.16, -1.460), (0, -.09, -1.605), .030),
               ((0, -.30, -1.560), (0, -.255, -1.625), .016), ((0, -.425, -1.655), (0, -.418, -1.668), .004)],
        tips=((0, .565, 0), (0, .225, -1.0), (0, -.20, -1.0), (0, .60, -1.80), (0, -.27, -1.58), (.66, -.30, .22), ink),
        eyes=eyes)


def hammerhead(entry):
    """Scalloped hammerhead: winged head with eyes at its ends, sickle dorsal fin."""
    rows = [(1.30, .042, -.034, .105, .004), (1.27, .060, -.050, .130, .004), (1.18, .086, -.076, .150, .004),
            (1.06, .122, -.106, .172, .006), (.92, .170, -.146, .212, .01)] + TRUNK

    def head(body, paints):
        half = [((0, .006, 1.335), (0, .004, .95), .112), ((.07, .006, 1.362), (.07, .004, .955), .108),
                ((.17, .006, 1.352), (.17, .004, .985), .092), ((.245, .007, 1.318), (.25, .005, 1.030), .080),
                ((.33, .008, 1.322), (.34, .006, 1.062), .074), ((.43, .010, 1.290), (.44, .008, 1.075), .070),
                ((.520, .013, 1.235), (.530, .011, 1.080), .068), ((.575, .015, 1.195), (.580, .013, 1.105), .054)]
        left = [((-a[0], a[1], a[2]), (-b[0], b[1], b[2]), t) for a, b, t in half]
        wing = fin(left[:0:-1] + half, (0, 1, 0), paints[0], crest=.30)
        wing = kit.paint_field(wing, border([(.9, -.004), (1.4, -.004)]), paints[2])
        return body.union(wing)

    def eyes(body):
        return kit.eye(body, (1.4, .014, 1.150), (0, .014, 1.150), (1, .02, .16), .036, ball='#15191c',
                       iris='#d9cf9a', pupil=(.40, .72), sink=.40)
    return shark(
        entry, rows, ('#787264', '#a59d88', '#f1ecdf'), [(.86, -.042), (.93, -.066), (1.02, -.078), (1.14, -.082), (1.5, -.082)],
        back=[((0, .23, .36), (0, .25, -.12), .055), ((0, .40, .235), (0, .385, -.055), .040),
              ((0, .57, .090), (0, .55, -.055), .025), ((0, .71, -.060), (0, .695, -.120), .012),
              ((0, .785, -.180), (0, .780, -.198), .004)],
        second=[((0, .14, -.92), (0, .125, -1.09), .022), ((0, .20, -1.005), (0, .18, -1.13), .012),
                ((0, .225, -1.10), (0, .215, -1.20), .004)],
        anal=[((0, -.115, -.88), (0, -.090, -1.09), .024), ((0, -.19, -.985), (0, -.165, -1.115), .013),
              ((0, -.240, -1.095), (0, -.232, -1.170), .004)],
        pelvic=[((.07, -.145, -.42), (.05, -.135, -.62), .030), ((.18, -.210, -.51), (.14, -.200, -.65), .016),
                ((.255, -.245, -.625), (.244, -.245, -.660), .004)],
        pectoral=[((.18, -.115, .62), (.17, -.140, .26), .055), ((.38, -.205, .490), (.34, -.220, .180), .038),
                  ((.56, -.285, .330), (.495, -.292, .115), .023), ((.70, -.345, .165), (.645, -.350, .055), .012),
                  ((.785, -.385, .010), (.772, -.386, -.012), .004)],
        upper=[((0, .035, -1.31), (0, .0, -1.60), .050), ((0, .20, -1.450), (0, .12, -1.710), .038),
               ((0, .42, -1.595), (0, .33, -1.795), .026), ((0, .59, -1.715), (0, .495, -1.858), .017),
               ((0, .635, -1.748), (0, .59, -1.830), .015), ((0, .71, -1.805), (0, .64, -1.898), .012),
               ((0, .81, -1.885), (0, .785, -1.914), .004)],
        lower=[((0, -.02, -1.34), (0, .02, -1.60), .046), ((0, -.16, -1.455), (0, -.09, -1.605), .030),
               ((0, -.29, -1.545), (0, -.245, -1.620), .016), ((0, -.40, -1.640), (0, -.393, -1.655), .004)],
        tips=(None, None, None, None, None, (.70, -.34, .10), '#47433b'),
        head=head, eyes=eyes, gills=.70, tooth=.024)


# -- bony fish --------------------------------------------------------------------

def tuna(entry):
    """Yellowfin tuna: steel-blue torpedo, golden sickle fins and finlets."""
    l = 1.4
    back, line_, silver, belly, gold = '#21466c', '#e2b63c', '#a9bcc8', '#eceee8', '#f0be2e'
    body = hull([(.644, .000, -.020, .011, -.010), (.626, .019, -.037, .024, -.010), (.575, .044, -.060, .043, -.010),
                 (.49, .078, -.088, .067, -.008), (.38, .112, -.118, .091, -.004), (.24, .140, -.142, .111, 0),
                 (.06, .153, -.155, .121, 0), (-.12, .143, -.145, .113, 0), (-.30, .113, -.115, .087, 0),
                 (-.46, .075, -.076, .056, 0), (-.58, .044, -.044, .034, 0), (-.68, .023, -.023, .021, 0),
                 (-.755, .014, -.014, .014, 0)], .085, 20, silver)
    stripe = [(.66, .000), (.50, .030), (.25, .050), (0, .052), (-.30, .038), (-.60, .015), (-.8, .008)]
    body = kit.paint_field(body, border([(z, y - .018) for z, y in stripe], below=False), line_)
    body = kit.paint_field(body, border(stripe, below=False), back)
    body = kit.paint_field(body, border([(.66, -.024), (.40, -.055), (.1, -.075), (-.3, -.055), (-.7, -.018)]), belly)
    body.jitter(.02)
    mouth_line = [(.485, -.040), (.530, -.034), (.590, -.022), (.70, -.012)]
    head, jaw = mouth(body, mouth_line, .004, '#8c4a50')
    v = (1, 0, 0)
    spines = [(z, h) for z, h in ((.235, .030), (.205, .098), (.170, .092), (.135, .074), (.100, .056), (.065, .040),
                                  (.030, .026), (.000, .012))]
    first = fan([(0, .125, z) for z, _ in spines], [(0, .143 + h, z - .055) for z, h in spines], v, .014, '#d2a53a',
                edge='#355673', edge_at=.78)
    sickle = [((0, .128, -.050), (0, .118, -.180), .020), ((0, .190, -.130), (0, .176, -.196), .013),
              ((0, .245, -.205), (0, .236, -.238), .008), ((0, .290, -.290), (0, .286, -.300), .003)]
    second = fin(sickle, v, gold)
    anal = fin([((0, -a[1], a[2] - .035), (0, -b[1], b[2] - .035), t) for a, b, t in sickle], v, gold)
    parts = [first, second, anal]
    from sea_kit import profile
    for i in range(7):
        z = -.275 - i * .055
        point, _ = body.hit(Vector((0, 1, z)), Vector((0, -1, 0)))
        h = point.y
        for s in (1, -1):
            parts.append(fin([((0, s * (h - .008), z + .018), (0, s * (h - .008), z - .018), .009),
                              ((0, s * (h + .024 - i * .001), z - .024), (0, s * (h + .020 - i * .001), z - .034), .002)],
                             v, gold))
    lobe = [((0, -.004, -.690), (0, .0, -.788), .026), ((0, .075, -.745), (0, .058, -.806), .016),
            ((0, .165, -.812), (0, .150, -.846), .010), ((0, .262, -.888), (0, .258, -.893), .003)]
    tails = [fin(lobe, v, '#2b4d6d'), fin([((0, -a[1], a[2]), (0, -b[1], b[2]), t) for a, b, t in lobe], v, '#2b4d6d')]
    keel = fin([((.006, 0, -.575), (.006, 0, -.755), .012), ((.044, 0, -.650), (.040, 0, -.715), .004)], (0, 1, 0), back)
    tails += [keel, flip(keel)]
    pelvic = fin([((.030, -.118, .235), (.024, -.122, .165), .010), ((.058, -.170, .155), (.053, -.170, .140), .003)],
                 (1, 0, .3), gold)
    parts += [pelvic, flip(pelvic)]
    pectoral = fin([((.082, -.006, .335), (.084, -.052, .285), .016), ((.158, -.026, .215), (.148, -.062, .185), .011),
                    ((.212, -.050, .085), (.202, -.074, .066), .007), ((.246, -.072, -.055), (.243, -.076, -.062), .002)],
                   (1, .4, .4), '#3d5f7d')
    g = Mesh(entry['id'])
    eyes = kit.eye(body, (1, .012, .505), (0, .012, .505), (1, .03, .22), .026, ball='#11161a', iris='#c3ccd1',
                   pupil=(.70, .70), sink=.45)
    gill = groove(body, [(.375, .072), (.350, .035), (.342, -.010), (.352, -.050), (.378, -.082)], .0048,
                  tone(silver, .55))
    bones = fish_bones(l, mouth_line[0], (.62, -.03), ((.085, -.028, .31), (.205, -.062, .10)))
    assemble(g, l, body, head, jaw, parts, tails, pectoral, [('body', eyes), ('body', gill), ('body', flip(gill))])
    return g, bones, swimmer(l, wave=.24, beats=2, bite=.55, scull=.10, rest_wave=.08)


def fan_fin(root, height, reach, spread, rays, lift, base_half):
    """Fan points: a rounded paddle from ``root`` going back and out to the side."""
    base, tip = [], []
    for i in range(rays):
        u = 2 * i / (rays - 1) - 1
        a = spread * u
        base.append((root[0], root[1] + base_half * u, root[2]))
        tip.append((root[0] + lift * cos(a), root[1] + height * sin(a), root[2] - reach * cos(a)))
    return base, tip


def reef_fish(entry):
    """Clown anemonefish: three black-edged white bands, rounded fins."""
    l = .55
    orange, white, ink = '#f47f26', '#fbf5e8', '#1e1b21'
    body = hull([(.250, .010, -.014, .010, -.002), (.240, .030, -.030, .024, -.001), (.208, .060, -.054, .042, 0),
                 (.155, .090, -.078, .058, .002), (.09, .113, -.099, .069, .002), (.01, .121, -.109, .072, 0),
                 (-.07, .107, -.099, .062, 0), (-.135, .077, -.073, .045, 0), (-.185, .049, -.047, .030, 0),
                 (-.22, .038, -.038, .019, 0), (-.25, .034, -.034, .009, 0)], .036, 18, orange)
    body.paint(lambda c, n: tone(orange, 1.0 - .16 * smooth(c.y / .11)))
    for center, half in (([(-.12, .128), (-.05, .112), (.03, .108), (.12, .128)], .021),
                         ([(-.12, -.020), (-.04, .006), (.01, .022), (.05, .004), (.13, -.030)], .027),
                         ([(-.06, -.196), (0, -.190), (.06, -.196)], .014)):
        body = stripe(body, center, half, .0085, white, ink)
    body.jitter(.018)
    line = [(.200, -.016), (.216, -.014), (.236, -.007), (.28, -.004)]
    head, jaw = mouth(body, line, .0025, '#8f3a34')
    v = (1, 0, 0)
    deep = tone(orange, .93)
    crest = [(.115, .118, .126), (.090, .113, .146), (.060, .118, .152), (.030, .121, .150), (.0, .121, .144),
             (-.030, .117, .140), (-.060, .110, .152), (-.090, .099, .166), (-.115, .087, .165), (-.140, .073, .148),
             (-.158, .064, .120)]
    top = fan([(0, y - .014, z) for z, y, _ in crest], [(0, h, z - .030 - max(0, -z) * .22) for z, _, h in crest], v, .010, deep, ink, .82)
    under = [(-.035, -.106, -.120), (-.060, -.101, -.140), (-.085, -.093, -.152), (-.110, -.084, -.150),
             (-.135, -.073, -.136), (-.155, -.063, -.112)]
    anal = fan([(0, y + .013, z) for z, y, _ in under], [(0, h, z - .040) for z, _, h in under], v, .010, deep, ink, .82)
    n = 11
    angles = [radians(-52 + 104 * i / (n - 1)) for i in range(n)]
    tail = fan([(0, .034 * (2 * i / (n - 1) - 1), -.232) for i in range(n)],
               [(0, .118 * sin(a), -.232 - .118 * cos(a) ** .8) for a in angles], v, .011, deep, ink, .84)
    base, tip = fan_fin((.052, -.020, .078), .062, .078, 1.05, 9, .050, .020)
    side = fan(base, tip, (1, 0, .55), .008, deep, ink, .84)
    hip = fan([(.016, -.094, .062), (.018, -.096, .050), (.020, -.097, .038), (.022, -.097, .026), (.022, -.096, .014)],
              [(.030, -.136, .040), (.036, -.150, .018), (.040, -.150, -.006), (.040, -.140, -.024), (.036, -.122, -.030)],
              (1, .2, 0), .007, deep, ink, .8)
    g = Mesh(entry['id'])
    eyes = kit.eye(body, (1, .024, .188), (0, .024, .188), (1, .06, .28), .0185, ball='#15131a', iris='#ffd08a',
                   pupil=(.64, .64), sink=.4)
    bones = fish_bones(l, line[0], (.236, -.016), ((.052, -.020, .078), (.100, -.020, .010)))
    assemble(g, l, body, head, jaw, [top, anal, hip, flip(hip)], [tail], side, [('body', eyes)])
    return g, bones, swimmer(l, wave=.34, beats=2, bite=.55, scull=.55, rest_wave=.16)


def schooling_fish(entry):
    """Yellowtail fusilier: light enough to swim in large shoals."""
    l = .32
    blue, flank, belly, gold = '#2c87b8', '#8fd2dc', '#eff4ec', '#f7c83a'
    body = hull([(.146, .003, -.007, .005, -.001), (.138, .011, -.013, .010, -.001), (.116, .021, -.022, .017, 0),
                 (.082, .032, -.032, .023, 0), (.035, .040, -.040, .027, 0), (-.02, .037, -.038, .025, 0),
                 (-.07, .027, -.028, .019, 0), (-.112, .016, -.017, .012, 0), (-.140, .011, -.011, .006, 0)],
                .03, 14, flank)
    stripe = [(.15, .003), (.10, .012), (.04, .0175), (-.05, .013), (-.12, .004), (-.15, .002)]
    body = kit.paint_field(body, border([(z, y - .009) for z, y in stripe], below=False), gold)
    body = kit.paint_field(body, border(stripe, below=False), blue)
    body = kit.paint_field(body, border([(.15, -.007), (.08, -.015), (0, -.019), (-.15, -.008)]), belly)
    body.jitter(.02)
    line = [(.1172, -.006), (.130, -.005), (.16, -.002)]
    head, jaw = mouth(body, line, .0014, '#8f4a44')
    v = (1, 0, 0)
    crest = [(.055, .036, .048), (.035, .040, .059), (.010, .039, .056), (-.020, .037, .050), (-.045, .033, .044),
             (-.070, .027, .036), (-.088, .021, .027)]
    top = fan([(0, y - .006, z) for z, y, _ in crest], [(0, h, z - .014) for z, _, h in crest], v, .004, gold)
    under = [(-.030, -.036, -.052), (-.050, -.032, -.047), (-.070, -.028, -.038), (-.090, -.022, -.028)]
    anal = fan([(0, y + .005, z) for z, y, _ in under], [(0, h, z - .014) for z, _, h in under], v, .004, gold)
    lobe = [((0, -.002, -.128), (0, .0, -.158), .0065), ((0, .026, -.152), (0, .019, -.173), .004),
            ((0, .054, -.194), (0, .050, -.204), .0012)]
    tails = [fin(lobe, v, gold), fin([((0, -a[1], a[2]), (0, -b[1], b[2]), t) for a, b, t in lobe], v, gold)]
    side = fin([((.019, -.004, .066), (.020, -.013, .060), .004), ((.044, -.010, .044), (.039, -.022, .034), .003),
                ((.060, -.018, .014), (.056, -.022, .010), .001)], (1, .5, .6), '#d8eef0')
    g = Mesh(entry['id'])
    eyes = kit.eye(body, (1, .005, .108), (0, .005, .108), (1, .03, .25), .0092, ball='#12161c', iris='#f4f1dc',
                   pupil=(.62, .62), sink=.4)
    bones = fish_bones(l, line[0], (.140, -.006), ((.020, -.008, .063), (.050, -.016, .032)))
    assemble(g, l, body, head, jaw, [top, anal], tails, side, [('body', eyes)])
    return g, bones, swimmer(l, wave=.34, beats=2, bite=.5, scull=.3, rest_wave=.14)


FISH = {'dolphin': dolphin, 'reef-shark': reef_shark, 'hammerhead': hammerhead, 'tuna': tuna,
        'reef-fish': reef_fish, 'schooling-fish': schooling_fish}


def fish(entry):
    return FISH[entry['design']](entry)
