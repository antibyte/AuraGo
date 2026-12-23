"""Herring gull with folding wings on the shared bird rig and motion (MIT)."""
from mathutils import Vector
from geometry import Mesh
from sculpt import Body, ellipsoid_field, union
from solids import Solid, tube, tone
import beast_kit as kit
from beast_kit import SIDES, smooth
from beasts_birds import bird_bones, wing, feather, feet, finish


def webs(g, leg, toes, colour):
    """Skin between the front toes, scalloped at the edge."""
    toe = Vector(leg[3])
    for side, s in SIDES:
        root = Vector((toe.x * s, toe.y * .7, toe.z))
        tips = []
        for dx, dz in ((-.62, .78), (0, 1.0), (.62, .78)):
            way = Vector((dx * s, 0, dz)).normalized()
            tips.append(Vector((root.x, .006, root.z)) + way * toes * .94)
        line = [tips[0], (tips[0] + tips[1]) * .47 + root * .06, tips[1], (tips[1] + tips[2]) * .47 + root * .06, tips[2]]
        verts = [root] + line + [root - Vector((0, .004, 0))] + [p - Vector((0, .004, 0)) for p in line]
        n = 6
        faces = [(0, k, k + 1) for k in range(1, 5)] + [(n, n + k + 1, n + k) for k in range(1, 5)]
        faces += [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)]
        Solid(verts, faces, colour).recalc().into(g, bone='back_%s_foot' % side, weights=None)


def seagull(entry):
    white, shade, grey, slate, black = '#f6f5f0', '#e2e5e6', '#aab6c0', '#8d9ba8', '#24282e'
    yellow, red, pink = '#f3c13a', '#d6402f', '#e8a08c'
    leg = [(.050, .232, -.030), (.060, .180, .030), (.060, .108, -.022), (.060, .013, .014)]
    trunk = dict(pelvis=((0, .262, -.120), (0, .266, -.020)), spine=((0, .266, -.020), (0, .285, .085)),
                 neck=((0, .300, .110), (0, .392, .172)), head=((0, .392, .172), (0, .402, .260)),
                 jaw=((0, .392, .222), (0, .384, .315)))
    tail = [(0, .272, -.170), (0, .272, -.270), (0, .268, -.375)]
    bones = bird_bones(trunk, tail, leg, [(.098, .305, .085), (.108, .282, -.100)],
                       [(.106, .300, .010), (.052, .276, -.330)])

    b = Body()
    b.blob((0, .264, .060), (.096, .093, .124), 'spine', .03)
    b.segment((0, .264, .045), (0, .268, -.110), (.102, .092), (.070, .062), ('spine', 'pelvis'), .05)
    b.segment((0, .268, -.110), (0, .274, -.205), (.060, .050), (.026, .017), 'pelvis', .04)
    b.segment((0, .295, .092), (0, .385, .160), (.074, .072), (.052, .052), ('spine', 'neck'), .05)
    b.segment((0, .385, .160), (0, .408, .178), (.052, .052), (.053, .051), ('neck', 'head'), .03)
    b.blob((0, .410, .184), (.052, .050, .062), 'head', .02)

    g = Mesh(entry['id'])
    skin = b.skin(1150, cell=.0055, smooth=4, paint=white, sigma=.016)
    # the grey mantle lies between the wings like a saddle
    skin = kit.paint_field(skin, ellipsoid_field((0, .368, -.050), (.130, .080, .158)), grey)
    skin.jitter(.014)
    skin.into(g)

    for side, s in SIDES:
        points = [(x * s, y, z) for x, y, z in leg]
        kit.limb(points, [(0, .35, .034, .040, white), (1, 0, .024, .028, white), (1, .45, .0125, .0135, white),
                          (1, .72, .0088, .0092, pink), (1, 1.0, .0092, .0098, pink), (2, .12, .0086, .009, pink)],
                 ['back_%s_%s' % (side, n) for n in ('upper', 'lower', 'foot')], sides=7).into(g)
    feet(g, leg, .0082, pink, black, .068, .022)
    webs(g, leg, .068, tone(pink, 1.08))

    arm, hand = wing(skin, [(.118, .292, .026), (.088, .296, .056), (.036, .290, .072), (-.030, .280, .068),
                            (-.092, .276, .048), (-.124, .278, .030)],
                     [(.030, .300, .022), (-.040, .292, .042), (-.115, .284, .040), (-.150, .281, .035),
                      (-.172, .280, .030), (-.215, .280, .018)], (grey, slate, black), .052, primaries=False)
    # white trailing edge of the arm feathers, white crescent before the black tip
    arm = kit.paint_field(arm, lambda p: p[:, 1] - .2275 - .10 * abs(p[:, 2] + .02), white)
    hand.paint(lambda c, n: slate if c.z > -.110 else grey if c.z > -.152 else white if c.z > -.172 else black)
    # long flight feathers in steps, each with a white end; the longest lie innermost
    for k, end in enumerate((-.300, -.334, -.366, -.392)):
        # the shortest feather is the trailing edge, the longest the leading edge of the open wing
        root = Vector((1, .260 + .0105 * k, -.158))
        point, _ = hand.hit(root, Vector((-1, 0, 0)))
        x = point.x - .0030 - .0042 * k
        quill = feather((x, root.y, -.150), (x - .022 - .004 * k, .268 + .0085 * k, end), .036 - .003 * k, .0032,
                        black if k % 2 else tone(black, 1.35), (1, 0, 0))
        quill.paint(white, lambda c, n, end=end: c.z < end + .024)
        hand.add(quill)
    for side, s in SIDES:
        (arm if s > 0 else arm.mirrored()).into(g, bone='wing_' + side, weights=None)
        (hand if s > 0 else hand.mirrored()).into(g, bone='wing_tip_' + side, weights=None)

    for x, spread, width, colour in ((0, .0, .050, white), (.014, .018, .044, shade), (-.014, -.018, .044, shade),
                                     (.026, .036, .036, white), (-.026, -.036, .036, white)):
        quill = feather((x, .272 - abs(x) * .16, -.150), (spread + x * .3, .268 - abs(x) * .3, -.352 + abs(x) * .5),
                        width, .010, colour, (0, 1, -.03), None)
        quill.into(g, weights=[{'tail': 1 - smooth((-v.z - .235) / .08), 'tail_tip': smooth((-v.z - .235) / .08)}
                               for v in quill.verts])
    g.bone = None
    # strong bill with a hooked tip and the red spot of an adult bird
    top = tube([(0, .404, .222), (0, .406, .262), (0, .402, .296), (0, .392, .318), (0, .379, .325)],
               [.0195, .0170, .0145, .0100, .0020], yellow, sides=7, flat=1.05)
    top.into(g, bone='head', weights=None)
    low = tube([(0, .392, .218), (0, .389, .262), (0, .384, .292), (0, .386, .313)],
               [.0150, .0125, .0125, .0030], tone(yellow, .94), sides=7, flat=.75)
    low.paint(red, lambda c, n: .272 < c.z < .30 and n.y < .3)
    low.into(g, bone='jaw', weights=None)
    kit.eye(skin, (.30, .424, .33), (.030, .420, .200), (.86, .06, .50), .0125, ball=black, iris='#f0d66a',
            pupil=(.52, .52), sink=.36).into(g, bone='head', weights=None)
    g.socket('mouth', (0, .388, .322), 'head')
    g.socket('back', (0, .36, -.02), 'spine')
    g.bone = None
    numbers = dict(tuck=(2.5, 1.12, 1.25), rest_width=.45, hop=False, bob=.10, beats=2, jump=0, height=.16, overlap=.03,
                   walk=(2, .62, .30, {'L': 0, 'R': .5}), run=(2, .38, .36, {'L': 0, 'R': .5}),
                   eat=(.62, .95, -.05), rest_sink=-.006, rest_neck=-.18)
    g, bones, actions, pose = finish(entry, g, bones, numbers, ['flap', 'takeoff', 'fly', 'glide', 'land'])
    return g, bones, pose, actions
