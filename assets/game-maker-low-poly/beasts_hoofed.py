"""Sculpted deer, boar, horse, cow and sheep (MIT)."""
from math import sin, cos, pi, tau
import numpy as np
from mathutils import Vector
from geometry import Mesh
from sculpt import Body, ellipsoid_field, union
from solids import Solid, loft, lathe, tube, extrude, tone, noise
import beast_kit as kit
from beast_kit import SIDES
from beasts_hunters import finish


def hooves(g, front, back, size, paint, cloven):
    """size: (width, length, height) of the fore hoof; hind hooves are slimmer."""
    for pair, joints, k in (('front', front, 1.0), ('back', back, .94)):
        x, _, z = joints[3]
        for side, s in SIDES:
            kit.hoof(s * x, z, size[0] * k, size[1] * k, size[2], paint, cloven).into(
                g, bone='%s_%s_foot' % (pair, side))


GALLOP = {'back_L': 0, 'back_R': .11, 'front_R': .46, 'front_L': .6}
BOUND = {'back_L': 0, 'back_R': .04, 'front_R': .45, 'front_L': .52}
TROT = {'back_L': 0, 'front_R': .02, 'back_R': .5, 'front_L': .52}


# -- deer --------------------------------------------------------------------

def deer(entry):
    """Red deer stag: stilt legs, arched neck, branched antlers, white rump."""
    coat, dusk, cream, dark, bone_ = '#b46b32', '#744427', '#f1dfbd', '#2a1f20', '#dcc391'
    front = [(.125, .99, .36), (.135, .76, .29), (.135, .40, .345), (.135, .075, .37)]
    back = [(.12, 1.03, -.33), (.14, .80, -.22), (.14, .49, -.47), (.14, .075, -.41)]
    trunk = dict(pelvis=((0, 1.04, -.30), (0, 1.03, -.04)), spine=((0, 1.03, -.04), (0, 1.02, .28)),
                 neck=((0, 1.08, .34), (0, 1.60, .55)), head=((0, 1.60, .55), (0, 1.56, .86)),
                 jaw=((0, 1.585, .66), (0, 1.52, .84)))
    tail = [(0, 1.10, -.47), (0, 1.02, -.56), (0, .93, -.58)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .98, .25), (0, 1.02, .02), (.19, .245), (.165, .205), 'spine')
    b.blob((0, .97, .32), (.16, .21, .16), 'spine', .05)
    b.segment((0, 1.045, .02), (0, 1.075, -.24), (.146, .168), (.142, .165), ('spine', 'pelvis'), .07)
    b.segment((0, 1.07, -.24), (0, 1.05, -.38), (.168, .178), (.118, .13), 'pelvis', .06)
    b.segment((0, 1.05, .34), (0, 1.36, .53), (.105, .165), (.066, .098), 'neck', .08)
    b.segment((0, 1.36, .53), (0, 1.64, .56), (.066, .098), (.058, .07), 'neck', .035)
    b.blob((0, 1.66, .60), (.090, .088, .105), 'head', .035)
    b.segment((0, 1.655, .66), (0, 1.565, .84), (.064, .066), (.036, .036), 'head', .035)
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .10, .99, .34), (.062, .20, .12), key('front', 'upper'), .055)
        b.segment((s * .12, .95, .34), (s * .135, .74, .29), (.06, .09), (.040, .05), key('front', 'upper'), .03)
        b.blob((s * .10, 1.04, -.33), (.075, .20, .16), key('back', 'upper'), .06)
        b.segment((s * .11, 1.00, -.31), (s * .14, .79, -.23), (.064, .12), (.040, .056), key('back', 'upper'), .035)
        kit.haunch(b, side, s, back[:3], (0.078, 0.165), (0.052, 0.092), (0.032, 0.04), 0.04)
    b.carve((.078, 1.685, .655), (.022, .02, .019), .01, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1420, cell=.011, smooth=4, paint=coat, sigma=.026)
    rump = ellipsoid_field((0, 1.06, -.50), (.19, .20, .115))
    belly = union(ellipsoid_field((0, .82, .02), (.12, .10, .38)), ellipsoid_field((0, 1.53, .645), (.05, .10, .06)))
    muzzle = ellipsoid_field((0, 1.555, .85), (.058, .056, .068))
    throat = ellipsoid_field((0, 1.54, .74), (.06, .05, .11))
    ridge = ellipsoid_field((0, 1.44, .44), (.06, .30, .11))
    skin = kit.paint_field(skin, ridge, dusk)
    skin = kit.paint_field(skin, rump, cream)
    skin = kit.paint_field(skin, belly, cream)
    skin = kit.paint_field(skin, throat, cream)
    skin = kit.paint_field(skin, muzzle, cream)
    skin.jitter(.02)
    skin.into(g)

    kit.legs(g, front, back, [
        (0, .6, 0.055, 0.074, coat), (0, 1.0, 0.046, 0.060, coat), (1, .5, 0.033, 0.038, coat),
        (1, .9, 0.031, 0.034, dusk), (1, 1.0, 0.040, 0.046, dusk), (2, .12, 0.025, 0.028, dusk),
        (2, .72, 0.023, 0.026, dusk), (2, .86, 0.031, 0.034, dusk), (2, 1.0, 0.028, 0.034, dusk),
    ], kit.shank([
        (0, .6, 0.052, 0.098, coat), (0, 1.0, 0.048, 0.074, coat), (1, .5, 0.034, 0.046, coat),
        (1, .9, 0.031, 0.041, dusk), (1, 1.0, 0.034, 0.052, dusk), (2, .12, 0.025, 0.031, dusk),
        (2, .72, 0.023, 0.028, dusk), (2, .86, 0.031, 0.036, dusk), (2, 1.0, 0.028, 0.034, dusk),
    ]))
    hooves(g, front, back, (.085, .10, .085), dark, True)

    for side, s in SIDES:
        kit.ear((s * .062, 1.715, .575), (s * .235, 1.80, .52), .10, .018, (s * .25, -.1, 1), coat, cream,
                shape='leaf', curl=.05).into(g, bone='head')
        antler = kit.horn([(s * .048, 1.725, .615), (s * .12, 1.93, .53), (s * .24, 2.11, .48),
                           (s * .31, 2.30, .54), (s * .29, 2.46, .66)],
                          [.031, .027, .023, .018, .005], bone_, sides=6)
        for path, r in (([(s * .058, 1.76, .605), (s * .095, 1.83, .74), (s * .10, 1.95, .79)], .019),
                        ([(s * .175, 2.02, .50), (s * .20, 2.14, .66), (s * .19, 2.28, .70)], .018),
                        ([(s * .265, 2.165, .49), (s * .40, 2.27, .40), (s * .46, 2.42, .39)], .016)):
            antler.add(kit.horn(path, [r, r * .7, .004], bone_, sides=5))
        antler.jitter(.03).into(g, bone='head')
        tube([(s * .048, 1.725, .615), (s * .056, 1.752, .606)], [.040, .037], dusk, sides=7).into(g, bone='head')
    kit.eye(skin, (.35, 1.74, .90), (.05, 1.68, .655), (.82, .04, .57), .027,
            ball=dark, sink=.34).into(g, bone='head')
    point, _ = skin.hit((0, 1.57, 1.4), (0, 0, -1))
    kit.nose((0, 1.578, point.z + .004), .066, .05, .046, dark).into(g, bone='head')
    kit.jaw([(.64, .032, .028, 1.600), (.73, .029, .023, 1.557), (.795, .021, .015, 1.540),
             (.820, .011, .008, 1.536)], cream, skin=skin, lap=.004).into(g, bone='jaw')
    flag = kit.brush([(0, 1.12, -.43), (0, 1.09, -.52), (0, 1.0, -.565), (0, .93, -.56)],
                     [.038, .062, .048, .006], cream, sides=7, flat=.7, steps=2)
    flag.paint(dusk, lambda c, n: n.z < -.5 and abs(c.x) < .035)
    flag.into(g)
    g.socket('mouth', (0, 1.545, .90), 'head')
    g.socket('back', (0, 1.25, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, 1.545, .88), tip=(.055, .055), curl=(1.25, .9),
        walk=(1, .60, .14, kit.WALK_PHASE), run=(1, .34, .22, BOUND),
        run_neck=.06, walk_neck=.02, run_bounce=.075, run_pitch=.12, run_drop=.02,
        tail=(.25, 3, .12, 1.3, .12), look=.42,
        eat=(-.45, .12, .09), attack='pounce', jump=.55,
        lie=dict(front=(1.45, .10, .24, 1.3, (0, -.2, -1)), back=(1.6, .09, -.27, -1.35, (.5, -.3, 1)),
                 neck=.05, head=.08, tail=.1, sink=.03))
    return finish(entry, g, bones, numbers, ['jump', 'kick'])


# -- boar --------------------------------------------------------------------

def boar(entry):
    """Wild boar: wedge body, bristled shoulders, snout disc and curved tusks."""
    coat, deep, snout, dark, ivory = '#77543c', '#3d2a23', '#c4897a', '#241b1c', '#f4e9ca'
    front = [(.17, .54, .28), (.19, .34, .21), (.19, .17, .255), (.19, .06, .285)]
    back = [(.15, .52, -.34), (.17, .37, -.25), (.17, .21, -.42), (.17, .06, -.375)]
    trunk = dict(pelvis=((0, .60, -.32), (0, .63, -.05)), spine=((0, .63, -.05), (0, .65, .27)),
                 neck=((0, .66, .34), (0, .64, .54)), head=((0, .64, .54), (0, .50, .88)),
                 jaw=((0, .49, .60), (0, .38, .81)))
    tail = [(0, .66, -.55), (0, .53, -.63), (0, .40, -.63)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.blob((0, .665, .21), (.235, .31, .25), 'spine', .05)                       # shield
    b.segment((0, .63, .14), (0, .59, -.18), (.225, .255), (.195, .215), ('spine', 'pelvis'), .09)
    b.segment((0, .58, -.20), (0, .58, -.42), (.20, .21), (.145, .155), 'pelvis', .07)
    b.segment((0, .66, .32), (0, .61, .54), (.19, .22), (.14, .16), 'neck', .10)
    b.blob((0, .605, .57), (.148, .150, .13), 'head', .06)
    b.segment((0, .585, .60), (0, .47, .83), (.108, .105), (.066, .064), 'head', .05)
    b.blob((.078, .53, .61), (.075, .072, .10), 'head', .04, mirror='head')
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .14, .55, .27), (.088, .165, .135), key('front', 'upper'), .055)
        b.segment((s * .17, .50, .26), (s * .19, .33, .21), (.084, .11), (.052, .062), key('front', 'upper'), .03)
        b.blob((s * .13, .53, -.33), (.088, .17, .14), key('back', 'upper'), .055)
        b.segment((s * .14, .50, -.32), (s * .17, .36, -.25), (.078, .11), (.05, .062), key('back', 'upper'), .03)
        kit.haunch(b, side, s, back[:3], (0.088, 0.15), (0.062, 0.096), (0.04, 0.048), 0.04)
    b.carve((.108, .655, .675), (.022, .02, .02), .012, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1270, cell=.0095, smooth=4, paint=coat, sigma=.028)
    saddle = union(ellipsoid_field((0, .99, .17), (.14, .22, .34)), ellipsoid_field((0, .82, -.14), (.10, .14, .38)),
                   ellipsoid_field((0, .77, .58), (.085, .10, .18)))
    low = lambda p: p[:, 1] - .36
    face = ellipsoid_field((0, .50, .81), (.11, .10, .11))
    skin = kit.paint_field(skin, saddle, deep)
    skin = kit.paint_field(skin, low, deep)
    skin = kit.paint_field(skin, face, tone(coat, 1.16))
    skin.jitter(.05)
    skin.into(g)

    # crest of stiff bristles from the brow over the withers
    for i, (z, y, length, bone) in enumerate((
            (.60, .735, .085, 'head'), (.54, .76, .11, 'head'), (.47, .80, .125, 'neck'), (.40, .855, .14, 'neck'),
            (.32, .92, .15, 'spine'), (.24, .955, .155, 'spine'), (.16, .955, .15, 'spine'),
            (.07, .915, .13, 'spine'), (-.02, .865, .11, 'spine'), (-.11, .825, .095, 'pelvis'),
            (-.20, .80, .08, 'pelvis'))):
        hit, _ = skin.hit((0, 1.6, z), (0, -1, 0))
        base = hit.y - .02
        for dx, lean, k in ((0, 0, 1.0), (.028, .25, .7), (-.028, -.25, .7)):
            tube([(dx, base - .01, z - .01 * (dx != 0)), (dx * 1.6, base + length * k * .62, z - length * .34),
                  (dx * 2.2, base + length * k, z - length * .72)],
                 [.026, .016, .002], deep if i % 2 else tone(deep, 1.18), sides=4, flat=1.6).into(g, bone=bone)
    kit.legs(g, front, back, [
        (0, .65, .072, .09, coat), (0, 1.0, .056, .066, coat), (1, .5, .044, .050, deep),
        (1, 1.0, .037, .042, deep), (2, .55, .031, .034, deep), (2, 1.0, .037, .042, deep),
    ], kit.shank([
        (0, .65, .07, .095, coat), (0, 1.0, .055, .068, coat), (1, .5, .043, .052, deep),
        (1, 1.0, .037, .048, deep), (2, .55, .030, .034, deep), (2, 1.0, .036, .042, deep),
    ]))
    hooves(g, front, back, (.108, .11, .075), dark, True)

    for side, s in SIDES:
        kit.ear((s * .095, .72, .53), (s * .20, .885, .47), .12, .028, (s * .3, -.1, 1), deep, snout,
                curl=-.04).into(g, bone='head')
        kit.horn([(s * .052, .455, .775), (s * .105, .462, .815), (s * .128, .525, .822),
                  (s * .122, .59, .795)], [.025, .022, .015, .002], ivory, sides=6).into(g, bone='jaw')
    kit.eye(skin, (.45, .73, .95), (.075, .66, .665), (.70, .12, .70), .022,
            ball=dark, iris='#c98a2b', pupil=(.62, .62), sink=.3).into(g, bone='head')
    # snout disc facing forward and down
    disc = lathe([(0, -.045), (.066, -.04), (.082, .0), (.083, .024), (.068, .036), (0, .034)], 12,
                 [deep, snout, snout, snout, snout], axis='Z')
    for s in (-1, 1):
        nostril = lathe([(0, -.006), (.015, 0), (0, .008)], 8, dark, axis='Z', center=(s * .028, .004, .037))
        nostril.scale((.8, 1.25, 1), about=(s * .028, .004, .037))
        disc.add(nostril)
    disc.scale((1.05, .94, 1)).rotate(.5, 'X').move((0, .465, .862))
    disc.into(g, bone='head')
    kit.jaw([(.585, .052, .05, .50), (.70, .048, .042, .448), (.80, .036, .028, .415),
             (.84, .02, .016, .41)], tone(coat, .9)).into(g, bone='jaw')
    switch = kit.brush([(0, .655, -.52), (0, .63, -.62), (0, .52, -.655), (0, .43, -.645), (0, .34, -.63)],
                       [.030, .016, .013, .034, .003], lambda t: deep if t > .6 else coat, sides=6, steps=2)
    switch.into(g)
    g.socket('mouth', (0, .44, .89), 'head')
    g.socket('back', (0, .92, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, .43, .89), tip=(.06, .06), curl=(1.0, .8),
        walk=(2, .60, .16, kit.WALK_PHASE), run=(2, .40, .24, TROT),
        run_neck=.14, walk_neck=.08, run_bounce=.05, run_pitch=.04, walk_drop=.03,
        tail=(.5, 4, .3, 1.0, .2), look=.22, breath=.012,
        eat=(-.2, .1, .04), attack='gore', dead_neck=.1,
        lie=dict(front=(1.35, .08, .16, -.8, (.3, -.3, -1)), back=(1.6, .08, -.02, -1.0, (.8, -.4, 1)),
                 neck=.1, head=-.06, tail=-.1, sink=.035))
    return finish(entry, g, bones, numbers, ['attack'])


# -- horse -------------------------------------------------------------------

def horse(entry):
    """Bay riding horse: deep chest, arched neck with mane, tapered face, flowing tail."""
    coat, black, muzzle, white, hoof_ = '#a4581f', '#2b2023', '#4e352f', '#f3ead9', '#3a2c2b'
    front = [(.19, 1.24, .56), (.20, .98, .47), (.20, .57, .545), (.20, .12, .57)]
    back = [(.19, 1.34, -.54), (.22, 1.04, -.38), (.22, .66, -.74), (.22, .12, -.66)]
    trunk = dict(pelvis=((0, 1.36, -.50), (0, 1.36, -.06)), spine=((0, 1.36, -.06), (0, 1.38, .46)),
                 neck=((0, 1.45, .58), (0, 2.12, 1.00)), head=((0, 2.12, 1.00), (0, 1.80, 1.40)),
                 jaw=((0, 1.93, 1.13), (0, 1.74, 1.36)))
    tail = [(0, 1.55, -.80), (0, 1.22, -1.10), (0, .68, -1.20)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, 1.29, .46), (0, 1.33, .14), (.255, .345), (.235, .29), 'spine')
    b.blob((0, 1.24, .58), (.215, .27, .20), 'spine', .08)
    b.segment((0, 1.33, .14), (0, 1.38, -.32), (.235, .28), (.25, .27), ('spine', 'pelvis'), .10)
    b.segment((0, 1.39, -.36), (0, 1.38, -.66), (.275, .29), (.19, .21), 'pelvis', .08)
    b.blob((0, 1.56, .34), (.09, .10, .20), 'spine', .09)                        # withers
    b.segment((0, 1.40, .62), (0, 1.80, .87), (.15, .30), (.10, .19), 'neck', .12)
    b.segment((0, 1.80, .87), (0, 2.16, 1.01), (.10, .19), (.082, .12), 'neck', .05)
    b.blob((0, 2.12, 1.07), (.115, .125, .13), 'head', .05)
    b.segment((0, 2.11, 1.10), (0, 1.82, 1.37), (.093, .125), (.062, .070), 'head', .05)
    b.blob((0, 1.81, 1.385), (.078, .072, .082), 'head', .03)
    b.blob((.055, 2.04, 1.10), (.062, .10, .085), 'head', .04, mirror='head')     # jaw plate
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .16, 1.26, .53), (.11, .27, .17), key('front', 'upper'), .08)
        b.segment((s * .19, 1.14, .52), (s * .20, .95, .47), (.096, .13), (.064, .082), key('front', 'upper'), .04)
        b.blob((s * .16, 1.33, -.55), (.13, .28, .23), key('back', 'upper'), .09)
        b.segment((s * .18, 1.28, -.52), (s * .22, 1.02, -.39), (.11, .18), (.068, .088), key('back', 'upper'), .05)
        kit.haunch(b, side, s, back[:3], (0.135, 0.245), (0.092, 0.15), (0.054, 0.064), 0.06)
    b.carve((.098, 2.135, 1.135), (.028, .024, .024), .012, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1010, cell=.016, smooth=4, paint=coat, sigma=.04)
    nose_ = ellipsoid_field((0, 1.79, 1.41), (.12, .12, .13))
    blaze = lambda p: np.maximum(np.abs(p[:, 0]) - (.022 + .020 * np.clip((p[:, 1] - 1.95) / .2, 0, 1)),
                                 np.maximum(1.86 - p[:, 1], np.maximum(p[:, 1] - 2.21, 1.10 - p[:, 2])))
    skin = kit.cuts(skin, lambda p: p[:, 0] - .03, lambda p: p[:, 0] + .03, lambda p: p[:, 1] - 2.19)
    skin = kit.paint_field(skin, blaze, white, where=lambda c, n: n.z + n.y > .35 and c.z > 1.08)
    skin = kit.paint_field(skin, nose_, muzzle)
    skin.paint(tone(coat, .93), lambda c, n: n.y > .75 and -.5 < c.z < .3 and c.y > 1.55)
    skin.jitter(.016)
    skin.into(g)

    def leg_rows(sock, thigh):
        rows = [(0, thigh[0], thigh[1], thigh[2], coat), (0, 1.0, 0.067, 0.084, coat), (1, .45, 0.052, 0.060, coat),
                (1, .88, 0.046, 0.053, black), (1, 1.0, 0.064, 0.070, black), (2, .14, 0.042, 0.044, black),
                (2, .66, 0.039, 0.043, black), (2, .80, 0.055, 0.060, black), (2, 1.0, 0.046, 0.056, black)]
        if sock:
            rows[-4:] = [(2, .5, 0.040, 0.043, white), (2, .66, 0.042, 0.046, white),
                         (2, .80, 0.056, 0.061, white), (2, 1.0, 0.048, 0.057, white)]
        return rows
    for pair, joints, thigh in (('front', front, (.6, .072, .095)), ('back', back, (.6, .065, .12))):
        for side, s in SIDES:
            names = ['%s_%s_%s' % (pair, side, n) for n in ('upper', 'lower', 'foot')]
            rows = leg_rows(pair == 'back' or s > 0, thigh)
            kit.limb([(x * s, y, z) for x, y, z in joints], kit.shank(rows) if pair == 'back' else rows,
                     names).into(g)
    hooves(g, front, back, (.135, .15, .125), hoof_, False)

    for side, s in SIDES:
        kit.ear((s * .062, 2.215, 1.035), (s * .105, 2.415, 1.01), .098, .024, (s * .25, 0, 1), coat, black,
                curl=-.03).into(g, bone='head')
    kit.eye(skin, (.55, 2.18, 1.35), (.07, 2.125, 1.135), (.86, .02, .50), .038,
            ball='#1b1314', sink=.34).into(g, bone='head')
    for side, s in SIDES:
        point, normal = skin.hit((s * .30, 1.82, 1.62), (-s * .52, 0, -.44))
        hole = lathe([(0, -.008), (.019, 0), (0, .006)], 8, black, axis='Z')
        hole.scale((.75, 1.3, 1)).rotate(s * .85, 'Y').move(point + normal * .001)
        hole.into(g, bone='head')
    kit.jaw([(1.135, .040, .032, 1.975), (1.22, .046, .050, 1.855), (1.34, .042, .038, 1.765),
             (1.405, .03, .024, 1.742)], muzzle, skin=skin, lap=.014).into(g, bone='jaw')

    # mane: overlapping locks from the poll to the withers, falling to the right
    crest = [(2.235, 1.035, 'head'), (2.215, .965, 'neck'), (2.15, .915, 'neck'), (2.07, .875, 'neck'),
             (1.98, .835, 'neck'), (1.89, .785, 'neck'), (1.81, .725, 'neck'), (1.73, .655, 'neck'),
             (1.675, .575, 'neck')]
    bases = []
    for y, z, bone in crest:
        point, _ = skin.hit((0, y + .5, z - .5), (0, -.5, .5))
        point = point or Vector((0, y, z))
        bases.append((Vector((0, point.y - .012, point.z + .004)), bone))
    for i, (base, bone) in enumerate(bases):
        drop = .20 + .05 * sin(i * 2.4)
        tube([base + Vector((-.03, -.015, 0)), base + Vector((.01, .035, -.012)),
              base + Vector((.105, -.035, -.055)), base + Vector((.135, -drop, -.11))],
             [.038, .062, .050, .004], black if i % 2 else tone(black, 1.22), sides=5, flat=.55,
             smooth=2).into(g, bone=bone)
    for dx, length in ((-.035, .15), (.01, .22), (.048, .17)):          # forelock
        tube([(dx * .4, 2.225, 1.04), (dx, 2.255, 1.13), (dx * 1.7, 2.245 - length * .6, 1.205)],
             [.026, .03, .003], black, sides=5, flat=.55, smooth=3).into(g, bone='head')
    hair = kit.brush([(0, 1.48, -.66), (0, 1.56, -.92), (0, 1.38, -1.08), (0, 1.02, -1.16), (0, .70, -1.17),
                      (0, .42, -1.24)], [.06, .085, .13, .14, .10, .006], black, sides=7, flat=1.1, steps=2,
                     split_at=.55, band=.2)
    hair.jitter(.09).into(g)
    for side, s in SIDES:
        kit.brush([(s * .02, 1.50, -.88), (s * .10, 1.22, -1.11), (s * .11, .90, -1.20), (s * .07, .60, -1.20)],
                  [.04, .06, .045, .004], tone(black, 1.25), sides=5, flat=.8, steps=2, root=None,
                  split_at=.55).into(g)
    g.socket('mouth', (0, 1.76, 1.45), 'head')
    g.socket('back', (0, 1.70, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, 1.76, 1.45), tip=(.085, .085), curl=(1.3, .95),
        walk=(1, .62, .15, kit.WALK_PHASE), run=(1, .34, .29, GALLOP),
        run_neck=.20, walk_neck=.06, run_bounce=.04, run_pitch=.07, run_drop=.03,
        tail=(.22, 2, .14, .65, .05), look=.3, jump=.4,
        eat=(-.45, .09, .09), attack='pounce', dead_neck=.3,
        lie=dict(front=(1.55, .12, .34, 1.3, (0, -.2, -1)), back=(1.6, .13, -.36, -1.35, (.55, -.3, 1)),
                 neck=.08, head=.1, tail=-.25, sink=.035))
    return finish(entry, g, bones, numbers, ['jump', 'kick'])


# -- cow ---------------------------------------------------------------------

def cow(entry):
    """Black-and-white dairy cow: boxy barrel, hip bones, dewlap, udder, horns, bell."""
    white, black, pink, horn_, hoof_ = '#f0ece0', '#2c2729', '#e29a93', '#dcc998', '#3b312f'
    red, brass = '#b93a30', '#e5ad37'
    front = [(.23, .94, .54), (.245, .73, .47), (.245, .40, .52), (.245, .10, .545)]
    back = [(.22, 1.06, -.68), (.26, .80, -.54), (.26, .52, -.80), (.26, .10, -.735)]
    trunk = dict(pelvis=((0, 1.14, -.62), (0, 1.14, -.10)), spine=((0, 1.14, -.10), (0, 1.16, .46)),
                 neck=((0, 1.24, .62), (0, 1.45, 1.02)), head=((0, 1.45, 1.02), (0, 1.22, 1.38)),
                 jaw=((0, 1.27, 1.14), (0, 1.11, 1.36)))
    tail = [(0, 1.38, -.93), (0, .98, -1.06), (0, .52, -1.07)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, 1.08, .46), (0, 1.11, .16), (.29, .37), (.34, .37), 'spine')
    b.segment((0, 1.08, .18), (0, 1.10, -.40), (.35, .37), (.37, .38), ('spine', 'pelvis'), .10)
    b.segment((0, 1.17, -.42), (0, 1.19, -.76), (.32, .29), (.24, .22), 'pelvis', .08)
    b.segment((0, 1.37, .40), (0, 1.39, -.72), (.115, .085), (.14, .085), ('spine', 'pelvis'), .07)  # topline
    b.blob((.21, 1.37, -.60), (.075, .075, .11), 'pelvis', .06, mirror='pelvis')                   # hip bones
    b.blob((0, .93, .66), (.085, .25, .17), 'spine', .09)                                          # brisket
    b.segment((0, 1.22, .60), (0, 1.43, .99), (.165, .25), (.125, .155), 'neck', .11)
    b.blob((0, 1.10, .84), (.045, .14, .16), 'neck', .08)                                          # dewlap
    b.blob((0, 1.47, 1.07), (.165, .145, .13), 'head', .05)
    b.segment((0, 1.44, 1.11), (0, 1.22, 1.31), (.125, .105), (.11, .09), 'head', .05)
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .20, .99, .50), (.12, .23, .16), key('front', 'upper'), .08)
        b.segment((s * .235, .92, .52), (s * .245, .72, .47), (.11, .13), (.075, .088), key('front', 'upper'), .045)
        b.blob((s * .20, 1.06, -.69), (.14, .26, .20), key('back', 'upper'), .08)
        b.segment((s * .23, 1.00, -.66), (s * .26, .79, -.55), (.12, .16), (.075, .095), key('back', 'upper'), .045)
        kit.haunch(b, side, s, back[:3], (0.14, 0.23), (0.098, 0.145), (0.068, 0.078), 0.06)
    b.carve((.148, 1.485, 1.155), (.028, .026, .026), .012, mirror=True)

    g = Mesh(entry['id'])
    skin = b.skin(1100, cell=.017, smooth=4, paint=white, sigma=.045)
    patches = union(ellipsoid_field((.36, 1.20, .14), (.21, .24, .25)),
                    ellipsoid_field((.30, 1.02, .02), (.20, .16, .16)),
                    ellipsoid_field((-.34, 1.04, -.30), (.24, .30, .30)),
                    ellipsoid_field((-.20, 1.40, -.12), (.26, .20, .20)),
                    ellipsoid_field((.24, 1.40, -.64), (.30, .26, .25)),
                    ellipsoid_field((.30, 1.14, -.78), (.22, .24, .17)),
                    ellipsoid_field((-.28, 1.22, .46), (.22, .24, .19)),
                    ellipsoid_field((.15, 1.50, 1.07), (.115, .15, .17)),
                    ellipsoid_field((-.15, 1.50, 1.07), (.115, .15, .17)))
    skin = kit.paint_field(skin, patches, black)
    muzzle = ellipsoid_field((0, 1.19, 1.35), (.19, .135, .13))
    skin = kit.paint_field(skin, muzzle, pink)
    skin.jitter(.014)
    skin.into(g)

    def rows(thigh):
        return [(0, thigh[0], thigh[1], thigh[2], white), (0, 1.0, 0.080, 0.097, white), (1, .45, 0.066, 0.076, white),
                (1, .9, 0.059, 0.066, white), (1, 1.0, 0.073, 0.080, white), (2, .15, 0.053, 0.057, white),
                (2, .68, 0.051, 0.054, white), (2, .82, 0.066, 0.071, white), (2, 1.0, 0.059, 0.068, black)]
    for pair, joints, thigh in (('front', front, (.6, .086, .105)), ('back', back, (.6, .08, .13))):
        for side, s in SIDES:
            names = ['%s_%s_%s' % (pair, side, n) for n in ('upper', 'lower', 'foot')]
            leg = rows(thigh)
            kit.limb([(x * s, y, z) for x, y, z in joints], kit.shank(leg) if pair == 'back' else leg,
                     names).into(g)
    hooves(g, front, back, (.165, .17, .11), hoof_, True)

    for side, s in SIDES:
        kit.ear((s * .14, 1.50, 1.02), (s * .39, 1.47, 1.03), .135, .025, (s * .1, -.1, 1), black, pink,
                shape='leaf', curl=.1).into(g, bone='head')
        kit.horn([(s * .10, 1.575, 1.04), (s * .215, 1.645, 1.02), (s * .265, 1.72, 1.05),
                  (s * .25, 1.80, 1.10)], [.04, .033, .022, .004], horn_, tip=black, sides=7).into(g, bone='head')
    for dx, dz in ((-.04, 0), (.0, .02), (.045, -.005)):                 # poll tuft
        tube([(dx * .6, 1.595, 1.05), (dx, 1.65, 1.07 + dz), (dx * 1.5, 1.645, 1.135 + dz)],
             [.035, .028, .003], white, sides=5, flat=.7, smooth=2).into(g, bone='head')
    kit.eye(skin, (.60, 1.54, 1.42), (.11, 1.475, 1.16), (.80, .04, .60), .035,
            ball='#1d1415', iris='#b0763c', pupil=(.62, .62), sink=.34).into(g, bone='head')
    for side, s in SIDES:
        point, normal = skin.hit((s * .10, 1.215, 1.70), (-s * .04, 0, -.3))
        hole = lathe([(0, -.008), (.024, 0), (0, .006)], 8, '#6d3438', axis='Z')
        hole.scale((.85, 1.2, 1)).rotate(s * .25, 'Y').move(point + normal * .001)
        hole.into(g, bone='head')
    kit.jaw([(1.14, .070, .034, 1.33), (1.23, .082, .065, 1.215), (1.34, .072, .05, 1.14),
             (1.40, .045, .028, 1.135)], tone(pink, .9), skin=skin, lap=.016).into(g, bone='jaw')

    # udder with four teats, between the hind legs
    udder = lathe([(0, -.125), (.10, -.115), (.165, -.06), (.18, .02), (.14, .11), (0, .13)], 10, pink, axis='Y',
                  center=(0, .72, -.38))
    udder.scale((.95, 1, 1.15), about=(0, .72, -.38))
    for x in (-.075, .075):
        for z in (-.455, -.30):
            udder.add(tube([(x, .66, z), (x * 1.12, .555, z + .004), (x * 1.14, .535, z + .004)],
                           [.03, .022, .012], tone(pink, .9), sides=6))
    udder.into(g, bone='pelvis')
    # collar and bell
    path = []
    base, top = Vector((0, 1.24, .62)), Vector((0, 1.45, 1.02))
    axis = (top - base).normalized()
    centre = base.lerp(top, .56)
    side_ = Vector((1, 0, 0))
    front_ = side_.cross(axis).normalized()
    for i in range(14):
        a = tau * i / 14
        out = side_ * sin(a) + front_ * cos(a)
        point, _ = skin.hit(centre + out * .8, -out)
        path.append(point + out * .012)
    tube(path, .028, red, sides=5, flat=.6, closed=True).into(g, bone='neck')
    lowest = min(path, key=lambda p: p.y - p.z * .2)
    bell = lathe([(0, .0), (.034, -.005), (.048, -.035), (.062, -.095), (.072, -.11), (0, -.098)], 10, brass,
                 axis='Y', center=tuple(lowest + Vector((0, -.025, .035))), material=1)
    bell.add(tube([lowest + Vector((0, 0, .008)), lowest + Vector((0, -.03, .034))], .013, red, sides=5))
    bell.into(g, bone='neck')
    kit.brush([(0, 1.36, -.90), (0, 1.33, -1.01), (0, 1.0, -1.07), (0, .66, -1.075)],
              [.05, .03, .024, .022], white, sides=6, steps=3).into(g)
    kit.brush([(0, .70, -1.075), (0, .56, -1.08), (0, .40, -1.075), (0, .28, -1.07)],
              [.022, .065, .055, .005], black, sides=7, steps=2, root=None, split_at=.1, band=.05).into(g)
    g.socket('mouth', (0, 1.15, 1.42), 'head')
    g.socket('back', (0, 1.52, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, 1.15, 1.42), tip=(.095, .095), curl=(1.25, .85),
        walk=(1, .66, .13, kit.WALK_PHASE), run=(1, .42, .17, TROT),
        run_neck=.10, walk_neck=.08, run_bounce=.03, run_pitch=.03, walk_drop=.015, run_drop=.03,
        tail=(.55, 2, .25, .5, .05), look=.24, breath=.012,
        eat=(-.45, .17, .12), dead_neck=.3,
        lie=dict(front=(1.35, .12, .25, 1.3, (0, -.2, -1)), back=(1.55, .12, -.30, -1.3, (.55, -.3, 1)),
                 neck=.06, head=.06, tail=-.15, sink=.05, curl=.5))
    return finish(entry, g, bones, numbers, ['kick'])


# -- sheep -------------------------------------------------------------------

def sheep(entry):
    """Woolly ewe: clumped fleece, dark bare face and legs, sideways ears."""
    wool, shade, face, pink, hoof_ = '#eee6d3', '#d9ceb6', '#43342f', '#d98f88', '#231c1c'
    front = [(.14, .53, .22), (.145, .37, .185), (.145, .20, .215), (.145, .055, .232)]
    back = [(.135, .55, -.23), (.155, .39, -.17), (.155, .23, -.31), (.155, .055, -.265)]
    trunk = dict(pelvis=((0, .66, -.22), (0, .67, -.02)), spine=((0, .67, -.02), (0, .68, .22)),
                 neck=((0, .72, .27), (0, .92, .47)), head=((0, .92, .47), (0, .83, .70)),
                 jaw=((0, .845, .56), (0, .775, .685)))
    tail = [(0, .76, -.42), (0, .68, -.50), (0, .58, -.51)]
    bones = kit.quad_bones(trunk, tail, front, back)

    b = Body()
    b.segment((0, .655, .15), (0, .66, -.18), (.23, .215), (.23, .21), ('spine', 'pelvis'), .06)
    b.segment((0, .72, .25), (0, .88, .43), (.13, .14), (.09, .095), 'neck', .06)
    # clumps of wool over the trunk: a golden-angle spread on an egg shape
    centre, size = Vector((0, .655, -.015)), Vector((.245, .235, .37))
    count = 48
    for i in range(count):
        y = 1 - 2 * (i + .5) / count
        r = (1 - y * y) ** .5
        a = i * 2.39996
        d = Vector((r * cos(a), y, r * sin(a)))
        if d.y < -.93:
            continue
        p = centre + Vector((d.x * size.x, d.y * size.y, d.z * size.z))
        radius = .078 + .016 * noise((i * .37, i * .11, i * .53))
        weight = 'spine' if p.z > .02 else 'pelvis'
        b.blob(tuple(p), (radius, radius, radius), weight, .02)
    for x, y, z, r in ((0, .90, .40, .07), (.075, .83, .40, .068), (-.075, .83, .40, .068), (0, .78, .46, .065),
                       (.09, .74, .31, .08), (-.09, .74, .31, .08)):
        b.blob((x, y, z), (r, r, r), 'neck', .015)
    for side, s in SIDES:
        key = lambda pair, part: '%s_%s_%s' % (pair, side, part)
        b.blob((s * .15, .53, .22), (.07, .095, .085), key('front', 'upper'), .02)
        b.blob((s * .15, .55, -.22), (.08, .11, .105), key('back', 'upper'), .02)

    g = Mesh(entry['id'])
    skin = kit.tidy(b.skin(1590, cell=.0085, method='collapse', smooth=1, paint=wool, sigma=.022))
    skin.paint(shade, lambda c, n: n.y < -.45)
    skin.jitter(.035)
    skin.into(g)

    head = Body()
    head.blob((0, .915, .545), (.092, .092, .095), 'head', .03)
    head.segment((0, .905, .57), (0, .825, .685), (.068, .068), (.047, .045), 'head', .028)
    head.segment((0, .84, .46), (0, .91, .53), (.07, .075), (.075, .08), ('neck', 'head'), .03)
    head.carve((.072, .93, .60), (.022, .019, .019), .009, mirror=True)
    skull = head.skin(420, cell=.0065, smooth=4, paint=face, sigma=.018)
    skull.paint(tone(face, 1.18), lambda c, n: c.z > .65 and c.y < .86)
    skull.jitter(.02)
    skull.into(g)
    # woolly forelock
    cap = Body()
    for x, y, z, r in ((0, 1.01, .52, .052), (.05, .99, .50, .045), (-.05, .99, .50, .045), (0, 1.005, .47, .055),
                       (.035, 1.01, .555, .036), (-.035, 1.01, .555, .036)):
        cap.blob((x, y, z), (r, r, r), 'head', .008)
    tuft = kit.tidy(cap.skin(300, cell=.0055, method='collapse', smooth=1, paint=wool))
    tuft.jitter(.03)
    tuft.into(g, bone='head', weights=[{'head': 1.0}] * len(tuft.verts))

    kit.legs(g, front, back, [
        (0, .5, 0.055, 0.061, face), (0, 1.0, 0.045, 0.051, face), (1, .5, 0.035, 0.040, face),
        (1, 1.0, 0.038, 0.041, face), (2, .5, 0.029, 0.033, face), (2, 1.0, 0.034, 0.038, face),
    ], [
        (0, .55, 0.055, 0.073, face), (0, 1.0, 0.046, 0.056, face), (1, .5, 0.037, 0.044, face),
        (1, 1.0, 0.035, 0.045, face), (2, .5, 0.028, 0.033, face), (2, 1.0, 0.034, 0.038, face),
    ])
    hooves(g, front, back, (.082, .088, .065), hoof_, True)

    for side, s in SIDES:
        kit.ear((s * .07, .945, .52), (s * .225, .89, .51), .085, .018, (s * .15, -.15, 1), face, pink,
                shape='leaf', curl=.06).into(g, bone='head')
    kit.eye(skull, (.35, .99, .85), (.05, .935, .605), (.70, .08, .70), .026,
            ball='#181012', iris='#d8a640', pupil=(.72, .42), sink=.32).into(g, bone='head')
    point, _ = skull.hit((0, .83, 1.2), (0, 0, -1))
    kit.nose((0, .835, point.z - .002), .046, .032, .026, pink).into(g, bone='head')
    kit.jaw([(.565, .022, .014, .858), (.615, .030, .022, .823), (.66, .022, .015, .800),
             (.68, .012, .008, .793)], face, skin=skull, lap=.009).into(g, bone='jaw')
    for dx, dy in ((0, 0), (.0, -.055)):
        kit.brush([(dx, .76 + dy * .4, -.38), (0, .73 + dy, -.45), (0, .66 + dy, -.47), (0, .60 + dy, -.465)],
                  [.05, .062, .048, .006], wool if not dy else shade, sides=7, steps=2).into(g)
    g.socket('mouth', (0, .81, .73), 'head')
    g.socket('back', (0, .91, 0), 'spine')
    g.bone = None
    numbers = dict(
        mouth=(0, .80, .72), tip=(.05, .05), curl=(1.2, .85),
        walk=(2, .60, .13, kit.WALK_PHASE), run=(2, .38, .22, BOUND),
        run_neck=.05, walk_neck=.04, run_bounce=.08, run_pitch=.1, walk_drop=.02,
        tail=(.45, 6, .25, .6, .15), look=.34, breath=.014,
        eat=(-.45, .2, .08), dead_neck=.2,
        lie=dict(front=(1.0, .065, .09, 1.3, (0, -.2, -1)), back=(1.3, .06, -.16, -1.3, (.5, -.3, 1)),
                 neck=.0, head=.05, tail=.0, sink=.015))
    return finish(entry, g, bones, numbers, [])


HOOFED = {'deer': deer, 'boar': boar, 'horse': horse, 'cow': cow, 'sheep': sheep}
