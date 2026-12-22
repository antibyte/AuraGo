"""Sculpted wolf, cat, fox and bear (MIT)."""
from math import sin, pi
import numpy as np
from mathutils import Vector
from geometry import Mesh
from catalog import ANIMAL_ACTIONS
from sculpt import Body, ellipsoid_field, union
from solids import loft, lathe, tube, extrude, tone, mirrored_ring, Solid
import beast_kit as kit
from beast_kit import SIDES


def finish(entry, g, bones, numbers, actions):
    pose = kit.quad_pose(kit.Skin(g, bones), numbers)
    return g, bones, list(ANIMAL_ACTIONS) + actions, pose


# -- wolf --------------------------------------------------------------------

def wolf(entry):
    """Lean northern wolf: long legs, deep chest, ruff, grey saddle, pale mask."""
    coat, saddle, pale, dark, amber = '#8d8b88', '#55545a', '#ded6c6', '#262127', '#e6a52c'
    front = [(.135, .72, .40), (.145, .48, .31), (.148, .17, .375), (.148, .045, .43)]
    back = [(.12, .74, -.39), (.15, .50, -.27), (.15, .24, -.49), (.15, .045, -.425)]
    trunk = dict(pelvis=((0, .72, -.34), (0, .73, -.05)), spine=((0, .73, -.05), (0, .74, .30)),
                 neck=((0, .77, .34), (0, .98, .56)), head=((0, .98, .56), (0, .98, .90)),
                 jaw=((0, .94, .68), (0, .915, .88)))
    tail = [(0, .76, -.47), (0, .57, -.70), (0, .33, -.83)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .66, .27), (0, .69, .02), (.155, .20), (.128, .155), 'spine')
    b.blob((0, .65, .34), (.145, .185, .15), 'spine', .05)
    b.segment((0, .71, .04), (0, .735, -.24), (.122, .13), (.11, .112), ('spine', 'pelvis'), .07)
    b.segment((0, .725, -.26), (0, .71, -.42), (.138, .14), (.10, .10), 'pelvis', .06)
    # neck and ruff
    b.segment((0, .72, .34), (0, .98, .58), (.15, .175), (.098, .106), 'neck', .07)
    b.blob((0, .80, .42), (.172, .17, .135), 'neck', .06)
    b.blob((.096, .88, .49), (.085, .115, .09), 'neck', .035, mirror='neck')
    # skull, cheek tufts, long muzzle
    b.blob((0, 1.04, .63), (.122, .108, .12), 'head', .04)
    b.blob((.085, .985, .63), (.072, .058, .07), 'head', .025, mirror='head')
    b.segment((0, 1.005, .70), (0, .995, .905), (.074, .064), (.043, .041), 'head', .028)
    b.blob((.043, 1.085, .715), (.046, .024, .038), 'head', .03, mirror='head')
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .105, .70, .36), (.062, .145, .10), key('front', 'upper'), .05)
        b.segment((s * .13, .70, .39), (s * .145, .48, .315), (.062, .082), (.042, .05),
                  key('front', 'upper'), .03)
        b.segment((s * .10, .73, -.37), (s * .148, .50, -.275), (.068, .13), (.048, .062), key('back', 'upper'), .045)
        kit.haunch(b, side, s, back[:3], (0.072, 0.15), (0.054, 0.09), (0.033, 0.04), 0.04)
    b.carve((.066, 1.04, .735), (.026, .022, .02), .012, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1340, cell=.0105, smooth=4, paint=coat, sigma=.024)
    mask = union(ellipsoid_field((0, .955, .84), (.085, .07, .17)),
                 ellipsoid_field((.085, .96, .65), (.07, .06, .085)),
                 ellipsoid_field((-.085, .96, .65), (.07, .06, .085)))
    bib = union(ellipsoid_field((0, .72, .53), (.10, .24, .17)), ellipsoid_field((0, .50, .10), (.09, .11, .42)))
    cape = union(ellipsoid_field((0, .93, .02), (.135, .17, .44)), ellipsoid_field((0, .99, .40), (.085, .14, .20)))
    skin = kit.paint_field(skin, cape, saddle)
    skin = kit.paint_field(skin, mask, pale)
    skin = kit.paint_field(skin, bib, pale)
    skin.jitter(.022)
    skin.into(g)

    leg_coat, inner = coat, pale
    kit.legs(g, front, back, [
        (0, .6, .044, .058, coat), (0, 1.0, .041, .052, coat), (1, .45, .034, .040, coat),
        (1, .9, .030, .036, pale), (2, 0, .034, .040, pale), (2, .7, .032, .036, pale), (2, 1.0, .034, .034, pale),
    ], kit.shank([
        (0, .72, .036, .05, coat), (0, 1.0, .046, .062, coat), (1, .5, .036, .046, coat),
        (1, 1.0, .031, .043, coat), (2, .15, .029, .034, pale), (2, .7, .030, .032, pale), (2, 1.0, .033, .034, pale),
    ]))
    for side, s in SIDES:
        kit.paw(s * .148, .43, .105, .15, .066, pale, claw=dark).into(g, bone='front_%s_foot' % side)
        kit.paw(s * .15, -.425, .098, .145, .062, pale, claw=dark).into(g, bone='back_%s_foot' % side)
        kit.ear((s * .074, 1.11, .60), (s * .128, 1.255, .575), .118, .028, (s * .2, -.05, 1), saddle, pale,
                curl=-.06).into(g, bone='head')
    kit.eye(skin, (.30, 1.07, 1.0), (.05, 1.035, .70), (.46, .03, .89), .023,
            ball=dark, iris=amber, pupil=(.46, .52)).into(g, bone='head')
    point, _ = skin.hit((0, 1.008, 1.6), (0, 0, -1))
    kit.nose((0, 1.012, point.z + .006), .068, .052, .052, dark).into(g, bone='head')
    kit.jaw([(.66, .036, .034, .962), (.76, .040, .030, .957), (.855, .030, .022, .958),
             (.90, .018, .014, .962)], pale).into(g, bone='jaw')
    # ruff: locks around cheeks, neck and chest
    kit.tufts(skin, [((.4, .995, .625), (0, .995, .625), (.45, -.5, -.75), .085),
                     ((.4, .955, .60), (0, .955, .60), (.35, -.75, -.6), .08)],
              width=.05).into(g, bone='head')
    kit.tufts(skin, [((.5, y, z), (0, y, z), (.15, -.6, -.8), length) for y, z, length in (
        (.93, .46, .13), (.87, .44, .15), (.81, .42, .15), (.75, .43, .14), (.99, .47, .11),
        (.84, .50, .12), (.77, .50, .12), (.90, .37, .12), (.83, .34, .12))],
        paint=tone(coat, 1.06), width=.095, flat=.3).into(g, bone='neck')
    # bushy brush carried low, dark along the top and at the tip
    brush = kit.brush([(0, .735, -.40), (0, .71, -.53), (0, .58, -.70), (0, .41, -.80), (0, .25, -.82)],
                      [.05, .072, .112, .088, .006], lambda t: dark if t > .80 else coat, sides=8, flat=1.1,
                      steps=3, dorsal=(saddle, .78))
    brush.jitter(.03).into(g)
    g.socket('mouth', (0, .975, .93), 'head')
    g.socket('back', (0, .90, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, .975, .93), tip=(.09, .09), curl=(1.0, .75),
        walk=(1, .60, .11, kit.WALK_PHASE),
        run=(1, .34, .19, {'back_L': 0, 'back_R': .09, 'front_R': .47, 'front_L': .56}),
        run_neck=.34, walk_neck=.16, run_bounce=.05, run_pitch=.09,
        tail=(.14, 2, .12, .75, .06), pant=0, look=.3,
        eat=(-.45, .2, .15), attack='pounce', jump=.5,
        lie=dict(front=(1.0, .08, .22, -.4, (0, -.1, -1)), back=(1.45, .085, -.10, -.95, (.7, -.6, 1)),
                 neck=-.04, head=.0, tail=-.45, curl=.6, tip=.5, sink=.02))
    return finish(entry, g, bones, numbers, ['jump', 'attack'])


# -- cat ---------------------------------------------------------------------

def cat(entry):
    """Silver tabby: arched supple back, big ears, short muzzle, curled tail."""
    coat, stripe, cream, dark, pink, green = '#a39a90', '#514a4a', '#f2ece0', '#231e24', '#d9808a', '#9cc23a'
    front = [(.062, .25, .125), (.066, .16, .095), (.066, .062, .12), (.066, .024, .145)]
    back = [(.058, .27, -.125), (.074, .18, -.06), (.074, .09, -.165), (.074, .024, -.135)]
    trunk = dict(pelvis=((0, .27, -.11), (0, .285, -.02)), spine=((0, .285, -.02), (0, .27, .10)),
                 neck=((0, .275, .12), (0, .355, .19)), head=((0, .355, .19), (0, .36, .31)),
                 jaw=((0, .345, .25), (0, .335, .30)))
    tail = [(0, .285, -.19), (0, .385, -.39), (0, .528, -.34)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .238, .10), (0, .268, -.01), (.072, .082), (.062, .072), 'spine')
    b.segment((0, .272, -.01), (0, .268, -.12), (.064, .072), (.072, .08), ('spine', 'pelvis'), .04)
    b.blob((0, .262, -.13), (.075, .082, .072), 'pelvis', .035)
    b.segment((0, .265, .11), (0, .36, .20), (.062, .07), (.052, .055), 'neck', .035)
    b.blob((0, .395, .228), (.088, .074, .070), 'head', .022)
    b.blob((.042, .370, .248), (.050, .038, .042), 'head', .018, mirror='head')
    b.blob((.017, .366, .288), (.023, .020, .022), 'head', .012, mirror='head')
    b.segment((0, .39, .25), (0, .382, .292), (.022, .018), (.012, .012), 'head', .016)
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .048, .242, .11), (.033, .062, .045), key('front', 'upper'), .022)
        b.segment((s * .06, .245, .122), (s * .066, .165, .097), (.030, .040), (.022, .026),
                  key('front', 'upper'), .014)
        b.segment((s * .048, .268, -.115), (s * .07, .19, -.07), (.036, .062), (.028, .035), key('back', 'upper'), .02)
        kit.haunch(b, side, s, back[:3], (0.038, 0.072), (0.031, 0.048), (0.02, 0.024), 0.018)
    b.carve((.038, .398, .297), (.02, .019, .016), .008, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1250, cell=.0046, smooth=4, paint=coat, sigma=.011)
    # tabby: bars hang from the spine, rings on the rump, marks on the brow
    stripes = []
    for z, lean, half in ((.062, .10, .0125), (.000, .15, .0135), (-.062, .15, .0135), (-.128, .05, .0125)):
        stripes.append((lambda p, z=z, lean=lean: (p[:, 2] - z) + lean * (p[:, 1] - .28), half))
    low_edge = lambda p: .272 - p[:, 1]
    for u, half in stripes:
        skin = kit.cuts(skin, lambda p: u(p) - half, lambda p: u(p) + half)
    skin = kit.cuts(skin, low_edge)
    for u, half in stripes:
        values = u(np.array([tuple(skin.center(i)) for i in range(len(skin.faces))]))
        for i, (old, m) in enumerate(skin.tags):
            c = skin.center(i)
            if abs(values[i]) < half and -.19 < c.z < .10 and c.y > .272:
                skin.tags[i] = (stripe, m)
    belly = ellipsoid_field((0, .155, -.01), (.06, .065, .18))
    chin = union(ellipsoid_field((0, .358, .30), (.052, .034, .05)), ellipsoid_field((0, .275, .215), (.05, .085, .06)))
    skin = kit.paint_field(skin, belly, cream)
    skin = kit.paint_field(skin, chin, cream)
    skin.jitter(.018)
    skin.into(g)

    # brow "M": raised bars following the skull
    for path in ([(0, .448, .275), (0, .466, .245), (0, .468, .205)],
                 [(.026, .443, .273), (.032, .460, .243), (.034, .462, .205)],
                 [(-.026, .443, .273), (-.032, .460, .243), (-.034, .462, .205)]):
        points = []
        for x, y, z in path:
            point, normal = skin.hit((x * 1.2, .62, z + .05), Vector((-x * .2, -.62 + y, -.05)))
            points.append(point + normal * .0008)
        tube(points, [.0028, .0058, .002], stripe, sides=5, smooth=3, flat=.55).into(g, bone='head')

    kit.legs(g, front, back, [
        (0, .5, .026, .034, coat), (0, 1.0, .021, .026, stripe), (1, .25, .019, .023, coat),
        (1, .52, .018, .021, stripe), (1, .78, .0175, .02, coat), (2, 0, .0185, .021, coat),
        (2, .45, .018, .020, cream), (2, 1.0, .019, .019, cream),
    ], kit.shank([
        (0, .6, .028, .046, coat), (0, 1.0, .026, .034, coat), (1, .28, .022, .028, coat),
        (1, .6, .019, .025, coat), (1, 1.0, .0175, .024, stripe), (2, .3, .0165, .019, coat),
        (2, .65, .017, .019, cream), (2, 1.0, .019, .019, cream),
    ]))
    for side, s in SIDES:
        kit.paw(s * .066, .14, .056, .072, .034, cream).into(g, bone='front_%s_foot' % side)
        kit.paw(s * .074, -.14, .054, .074, .032, cream).into(g, bone='back_%s_foot' % side)
        kit.ear((s * .050, .442, .222), (s * .093, .535, .212), .078, .017, (s * .28, -.05, 1), coat, pink,
                curl=-.05).into(g, bone='head')
    kit.eye(skin, (.17, .42, .50), (.033, .398, .27), (.32, .02, .95), .0205,
            ball=dark, iris=green, pupil=(.26, .74), sink=.34).into(g, bone='head')
    point, _ = skin.hit((0, .383, .6), (0, 0, -1))
    kit.nose((0, .379, point.z + .001), .022, .015, .014, pink).into(g, bone='head')
    kit.jaw([(.248, .018, .018, .348), (.280, .020, .014, .348), (.298, .011, .008, .349)],
            cream).into(g, bone='jaw')
    # whiskers and mouth seam
    for side, s in SIDES:
        for dy, up in ((.0, .012), (-.012, -.004), (-.023, -.018)):
            tube([(s * .026, .366 + dy * .6, .298), (s * .075, .368 + dy + up * .4, .296),
                  (s * .125, .362 + dy + up, .276)], [.0022, .0015, .0006], cream, sides=3,
                 smooth=1).into(g, bone='head')

    def ringed(t):
        return stripe if (.30 < t < .40 or .52 < t < .62 or .74 < t < .83 or t > .92) else coat
    kit.brush([(0, .28, -.17), (0, .295, -.30), (0, .36, -.40), (0, .45, -.425), (0, .52, -.385),
               (0, .53, -.325), (0, .505, -.30)],
              [.030, .026, .025, .025, .0245, .022, .012], ringed, sides=7, steps=3, split_at=.45,
              band=.22).into(g)
    g.socket('mouth', (0, .362, .325), 'head')
    g.socket('back', (0, .36, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, .362, .32), tip=(.042, .042), curl=(1.05, .8),
        walk=(2, .60, .14, kit.WALK_PHASE),
        run=(2, .34, .24, {'back_L': 0, 'back_R': .05, 'front_R': .48, 'front_L': .55}),
        run_neck=.12, walk_neck=.03, run_bounce=.09, run_pitch=.17, walk_drop=.04, run_drop=.08,
        tail=(.30, 1, .20, .45, .12), look=.34,
        eat=(-.45, .22, .08), attack='pounce', jump=.85,
        lie=dict(front=(.8, .04, .06, -.35, (0, -.2, -1)), back=(1.25, .045, -.035, -.95, (.8, -.6, 1)),
                 neck=-.06, head=.02, tail=-1.35, curl=1.25, tip=.9, sink=.03))
    return finish(entry, g, bones, numbers, ['jump', 'attack'])


# -- fox ---------------------------------------------------------------------

def fox(entry):
    """Red fox: big black-backed ears, narrow muzzle, black stockings, huge brush."""
    coat, white, black, amber = '#d8601c', '#f6ecdb', '#2b2127', '#f0a81e'
    front = [(.072, .365, .185), (.078, .245, .14), (.08, .095, .175), (.08, .028, .21)]
    back = [(.068, .38, -.175), (.092, .265, -.095), (.092, .135, -.235), (.092, .028, -.195)]
    trunk = dict(pelvis=((0, .37, -.16), (0, .375, -.02)), spine=((0, .375, -.02), (0, .375, .15)),
                 neck=((0, .385, .17), (0, .505, .27)), head=((0, .505, .27), (0, .50, .46)),
                 jaw=((0, .485, .34), (0, .47, .45)))
    tail = [(0, .39, -.245), (0, .32, -.45), (0, .33, -.66)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .345, .14), (0, .365, .01), (.084, .105), (.068, .078), 'spine')
    b.segment((0, .372, .01), (0, .378, -.12), (.068, .072), (.072, .08), ('spine', 'pelvis'), .045)
    b.segment((0, .375, -.12), (0, .37, -.20), (.08, .085), (.06, .062), 'pelvis', .035)
    b.segment((0, .375, .17), (0, .505, .28), (.072, .086), (.056, .058), 'neck', .045)
    b.blob((0, .545, .31), (.086, .072, .074), 'head', .025)
    b.blob((.064, .512, .312), (.052, .040, .048), 'head', .016, mirror='head')
    b.segment((0, .525, .355), (0, .512, .472), (.043, .038), (.019, .019), 'head', .022)
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .058, .355, .165), (.036, .082, .056), key('front', 'upper'), .028)
        b.segment((s * .07, .355, .18), (s * .078, .25, .145), (.035, .048), (.024, .029), key('front', 'upper'), .018)
        b.segment((s * .056, .375, -.17), (s * .086, .275, -.11), (.042, .075), (.030, .040), key('back', 'upper'), .025)
        kit.haunch(b, side, s, back[:3], (0.044, 0.088), (0.034, 0.056), (0.021, 0.025), 0.022)
    b.carve((.043, .545, .375), (.018, .015, .014), .008, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1735, cell=.0055, smooth=4, paint=coat, sigma=.014)
    face = union(ellipsoid_field((0, .482, .43), (.062, .040, .11)),
                 ellipsoid_field((.072, .49, .32), (.052, .044, .070)),
                 ellipsoid_field((-.072, .49, .32), (.052, .044, .070)))
    bib = union(ellipsoid_field((0, .37, .285), (.062, .15, .10)), ellipsoid_field((0, .26, .03), (.05, .055, .19)))
    skin = kit.paint_field(skin, face, white)
    skin = kit.paint_field(skin, bib, white)
    skin.paint(tone(coat, .94), lambda c, n: n.y > .72 and -.2 < c.z < .12 and c.y > .41)
    skin.jitter(.022)
    skin.into(g)

    kit.legs(g, front, back, [
        (0, .55, .030, .042, coat), (0, 1.0, .025, .032, coat), (1, .28, .022, .027, black),
        (1, .7, .019, .023, black), (2, 0, .022, .025, black), (2, .7, .020, .023, black),
        (2, 1.0, .022, .022, black),
    ], kit.shank([
        (0, .65, .032, .056, coat), (0, 1.0, .029, .042, coat), (1, .45, .024, .031, coat),
        (1, .75, .021, .028, black), (1, 1.0, .020, .028, black), (2, .5, .018, .020, black),
        (2, 1.0, .022, .022, black),
    ]))
    for side, s in SIDES:
        kit.paw(s * .08, .205, .064, .090, .042, black).into(g, bone='front_%s_foot' % side)
        kit.paw(s * .092, -.20, .060, .088, .040, black).into(g, bone='back_%s_foot' % side)
        ear = kit.ear((s * .050, .592, .296), (s * .108, .718, .272), .108, .022, (s * .2, -.05, 1), coat, white,
                      curl=-.05)
        ear.paint(black, lambda c, n: c.y > .682)
        ear.paint(black, lambda c, n: n.z < -.45 and c.y > .625)
        ear.into(g, bone='head')
    kit.eye(skin, (.20, .57, .55), (.040, .543, .34), (.48, .04, .88), .0185,
            ball=black, iris=amber, pupil=(.3, .68)).into(g, bone='head')
    point, _ = skin.hit((0, .514, .8), (0, 0, -1))
    kit.nose((0, .515, point.z + .004), .033, .027, .028, black).into(g, bone='head')
    kit.jaw([(.335, .022, .020, .492), (.40, .022, .017, .491), (.452, .015, .012, .494),
             (.475, .008, .007, .497)], white).into(g, bone='jaw')
    kit.tufts(skin, [((.3, .505, .30), (0, .505, .30), (.6, -.45, -.6), .065),
                     ((.3, .53, .29), (0, .53, .29), (.7, -.1, -.7), .055)], width=.04).into(g, bone='head')
    brush = kit.brush([(0, .385, -.215), (0, .37, -.31), (0, .325, -.43), (0, .295, -.55), (0, .31, -.655),
                       (0, .36, -.715)], [.040, .082, .114, .104, .060, .004],
                      lambda t: white if t > .76 else coat, sides=9, flat=1.05, steps=3, split_at=.48, band=.2)
    brush.paint(tone(coat, .94), lambda c, n: n.y > .65 and c.z > -.62 and c.y > .36)
    brush.jitter(.03).into(g)
    g.socket('mouth', (0, .50, .50), 'head')
    g.socket('back', (0, .47, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, .495, .49), tip=(.055, .055), curl=(1.1, .8),
        walk=(2, .57, .15, kit.WALK_PHASE),
        run=(2, .34, .24, {'back_L': 0, 'back_R': .07, 'front_R': .48, 'front_L': .57}),
        run_neck=.2, walk_neck=.1, run_bounce=.08, run_pitch=.13, walk_drop=.035, run_drop=.07,
        tail=(.20, 2, .16, .55, .08), look=.36,
        eat=(-.45, .2, .1), attack='pounce', jump=.95,
        lie=dict(front=(1.0, .045, .12, -.4, (0, -.2, -1)), back=(1.35, .055, -.06, -.95, (.8, -.6, 1)),
                 neck=-.04, head=.02, tail=-.34, curl=1.15, tip=1.0, sink=.035))
    return finish(entry, g, bones, numbers, ['jump', 'attack'])


# -- bear --------------------------------------------------------------------

def bear(entry):
    """Brown bear: shoulder hump, broad head, small round ears, plantigrade paws."""
    coat, deep, tan, dark, claw = '#75472a', '#4f2f1f', '#c49060', '#221a19', '#e6d6b4'
    front = [(.245, .80, .44), (.29, .48, .38), (.295, .19, .46), (.295, .07, .56)]
    back = [(.22, .76, -.46), (.28, .46, -.34), (.285, .17, -.55), (.285, .07, -.42)]
    trunk = dict(pelvis=((0, .84, -.42), (0, .88, -.05)), spine=((0, .88, -.05), (0, .93, .36)),
                 neck=((0, .95, .46), (0, 1.08, .78)), head=((0, 1.08, .78), (0, 1.06, 1.12)),
                 jaw=((0, .995, .92), (0, .955, 1.10)))
    tail = [(0, .92, -.76), (0, .86, -.84), (0, .79, -.88)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .87, .34), (0, .84, -.05), (.34, .36), (.31, .31), 'spine')
    b.blob((0, 1.08, .26), (.24, .25, .29), 'spine', .11)                       # shoulder hump
    b.segment((0, .85, -.08), (0, .87, -.44), (.31, .31), (.34, .34), ('spine', 'pelvis'), .09)
    b.blob((0, .85, -.52), (.31, .32, .27), 'pelvis', .07)
    b.blob((0, .90, -.77), (.07, .075, .07), 'tail', .05)
    b.segment((0, .97, .50), (0, 1.09, .80), (.215, .235), (.15, .16), 'neck', .10)
    b.blob((0, 1.14, .86), (.19, .158, .158), 'head', .05)
    b.blob((.105, 1.065, .87), (.10, .09, .095), 'head', .04, mirror='head')
    b.segment((0, 1.075, .94), (0, 1.045, 1.12), (.10, .085), (.07, .064), 'head', .028)
    b.blob((.072, 1.19, .955), (.062, .034, .045), 'head', .04, mirror='head')
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .215, .84, .38), (.14, .26, .19), key('front', 'upper'), .08)
        b.segment((s * .26, .76, .43), (s * .29, .48, .38), (.14, .17), (.115, .125), key('front', 'upper'), .05)
        b.segment((s * .29, .48, .38), (s * .295, .20, .46), (.115, .122), (.095, .10), key('front', 'lower'), .035)
        b.segment((s * .295, .20, .46), (s * .295, .09, .52), (.096, .095), (.10, .085), key('front', 'foot'), .02)
        b.blob((s * .21, .74, -.45), (.15, .25, .23), key('back', 'upper'), .08)
        b.segment((s * .23, .70, -.44), (s * .28, .46, -.34), (.15, .20), (.115, .13), key('back', 'upper'), .045)
        b.segment((s * .28, .46, -.34), (s * .285, .19, -.54), (.11, .12), (.088, .095), key('back', 'lower'), .035)
        b.segment((s * .285, .17, -.55), (s * .285, .09, -.47), (.09, .08), (.092, .07), key('back', 'foot'), .02)
    b.carve((.092, 1.15, 1.005), (.028, .024, .022), .012, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(2000, cell=.017, smooth=4, paint=coat, sigma=.04)
    muzzle = ellipsoid_field((0, 1.02, 1.12), (.125, .115, .17))
    skin = kit.paint_field(skin, muzzle, tan)
    lower = lambda p: p[:, 1] - .34 + .10 * np.abs(p[:, 0])
    skin = kit.paint_field(skin, lower, tone(coat, .80))
    skin = kit.paint_field(skin, union(ellipsoid_field((0, 1.34, .24), (.20, .14, .34))), tone(coat, 1.14))
    skin.jitter(.03)
    skin.into(g)

    for side, s in SIDES:
        kit.paw(s * .295, .55, .23, .28, .125, deep, toes=4, claw=claw).into(g, bone='front_%s_foot' % side)
        # hind foot: long plantigrade sole from the heel forwards
        heel = loft([-.57, -.50, -.40], [mirrored_ring([(0, 0), (w, 0), (w * 1.04, h * .5), (w * .7, h), (0, h)])
                                          for w, h in ((.07, .08), (.105, .13), (.112, .12))], deep)
        heel.move((s * .285, 0, 0)).into(g, bone='back_%s_foot' % side)
        kit.paw(s * .285, -.38, .23, .24, .12, deep, toes=4, claw=claw).into(g, bone='back_%s_foot' % side)
        ear = lathe([(0, -.035), (.056, -.03), (.075, -.004), (.062, .022), (.040, .030), (.026, .012), (0, .010)],
                    10, [coat, coat, coat, coat, deep, deep], axis='Z')
        ear.scale((1, 1, 1))
        ear.rotate(s * .35, 'Y').move((s * .148, 1.27, .835))
        ear.into(g, bone='head')
    kit.eye(skin, (.34, 1.22, 1.35), (.085, 1.145, .97), (.42, .06, .90), .030,
            ball=dark, sink=.30).into(g, bone='head')
    point, _ = skin.hit((0, 1.06, 1.8), (0, 0, -1))
    kit.nose((0, 1.062, point.z + .008), .105, .075, .072, dark).into(g, bone='head')
    kit.jaw([(.90, .068, .062, 1.000), (1.00, .064, .048, .995), (1.085, .048, .034, .996),
             (1.125, .028, .022, .998)], tan).into(g, bone='jaw')
    g.socket('mouth', (0, 1.00, 1.14), 'head')
    g.socket('back', (0, 1.30, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, 1.00, 1.15), tip=(.14, .14), curl=(.75, .55),
        walk=(1, .64, .12, kit.WALK_PHASE),
        run=(1, .42, .17, {'back_L': 0, 'back_R': .14, 'front_R': .50, 'front_L': .66}),
        run_neck=.18, walk_neck=.14, run_bounce=.05, run_pitch=.11, walk_drop=.03,
        tail=(.10, 2, .10, .25, .0), look=.26, breath=.012,
        eat=(-.35, .18, .2), attack='maul', jump=.4,
        lie=dict(front=(1.05, .12, .46, -.3, (.35, -.1, -1)), back=(1.3, .13, -.02, -.5, (1.0, -.5, .7)),
                 neck=.36, head=-.22, tail=-.2, sink=.03))
    return finish(entry, g, bones, numbers, ['jump', 'attack'])


HUNTERS = {'wolf': wolf, 'cat': cat, 'fox': fox, 'bear': bear}
