"""Furniture and interiors: table, chair, sofa, bed, bench, desk, kitchen, shelf, locker (MIT)."""
from math import cos, sin, pi, tau
from mathutils import Matrix
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from props_kit import *

TONES = (1.0, 1.09, .92, 1.04, .96, 1.07)


def turned_leg(x, z, low, high, radius, paint):
    """Lathe-turned furniture leg with foot, swelling and square-ish shoulder."""
    h = high - low
    profile = [(radius * .55, 0), (radius * .72, h * .06), (radius * .6, h * .1), (radius * .78, h * .18),
               (radius, h * .55), (radius * .7, h * .72), (radius * 1.05, h * .76), (radius * 1.05, h)]
    return lathe(profile, 8, paint, center=(x, low, z))


def table(entry):
    g = Mesh(entry['id'])
    for i in range(5):
        z = -.4 + i * .16
        box((0, .777, z + .08), (1.452, .062, .157), tone(WOOD_LIGHT, TONES[i]), bevel=.009).into(g)
    for x in (-.762, .762):
        box((x, .778, 0), (.08, .068, .806), WOOD, bevel=.011).into(g)
    for z in (-.3, .3):
        box((0, .7, z), (1.34, .1, .035), tone(WOOD, .93), bevel=.008).into(g)
    for x in (-.68, .68):
        box((x, .7, 0), (.035, .1, .58), tone(WOOD, .93), bevel=.008).into(g)
        for z in (-.3, .3):
            turned_leg(x, z, 0, .652, .055, WOOD_DARK).into(g)
            box((x, .695, z), (.095, .11, .095), WOOD_DARK, bevel=.012).into(g)
        box((x, .17, 0), (.045, .06, .6), WOOD_DARK, bevel=.01).into(g)
        for z in (-.2, 0, .2):
            bolt((x + (.05 if x > 0 else -.05) * .95, .777, z), '+x' if x > 0 else '-x', .012, .006, IRON).into(g)
    box((0, .17, 0), (1.33, .05, .08), WOOD_DARK, bevel=.01).into(g)
    return g


def chair(entry):
    g = Mesh(entry['id'])
    for s in (-1, 1):
        # back post: leg and backrest in one piece, raked above the seat
        tube([(s * .215, 0, -.228), (s * .2, .25, -.198), (s * .198, .48, -.192), (s * .2, .72, -.215),
              (s * .206, .935, -.232)], [.024, .029, .031, .027, .022], WOOD_DARK, sides=6, smooth=2).into(g)
        lathe([(.028, .93), (.022, .95), (0, .958)], 6, WOOD, center=(s * .206, 0, -.232)).into(g)
        turned_leg(s * .203, .2, 0, .445, .031, WOOD_DARK).into(g)
        rod((s * .207, .17, -.212), (s * .203, .17, .2), .014, WOOD).into(g)
    rod((-.205, .2, .2), (.205, .2, .2), .014, WOOD).into(g)
    rod((-.21, .26, -.198), (.21, .26, -.198), .014, WOOD).into(g)
    seat = extrude([(-.235, -.215), (.235, -.215), (.25, .235), (-.25, .235)], .425, .475, WOOD,
                   axis='Y', bevel=.012)
    seat.into(g)
    cushion((0, .489, .022), (.4, .042, .38), TEAL, crown=.016, pinch=.9).into(g)
    # curved crest rail and two slats
    for low, high, depth, paint in ((.82, .915, .028, WOOD), (.66, .715, .02, WOOD_LIGHT)):
        z = -.226 if low > .8 else -.21
        outline = [(-.205, z), (-.09, z - .03), (.09, z - .03), (.205, z), (.205, z + depth),
                   (.09, z - .03 + depth), (-.09, z - .03 + depth), (-.205, z + depth)]
        extrude(outline, low, high, paint, axis='Y', bevel=.007).into(g)
    g.socket('seat', (0, .5, 0))
    return g


def sofa(entry):
    g = Mesh(entry['id'])
    cloth, soft = '#3d8582', '#4b9b95'
    box((0, .27, 0), (1.66, .26, .84), cloth, bevel=.035).into(g)
    # raked back
    back = extrude([(-.44, .3), (-.2, .3), (-.3, .9), (-.36, .93), (-.45, .9)], -.84, .84, cloth,
                   axis='X', bevel=.024)
    back.into(g)
    for s in (-1, 1):
        # rolled arm: side profile seen from the front, extruded front to back
        roll = [(.77, .147), (.95, .147), (.955, .5), (.995, .56), (1.0, .63), (.97, .695), (.9, .72),
                (.82, .7), (.775, .65), (.765, .57)]
        arm = extrude(roll, -.445, .445, cloth, axis='Z', bevel=.018)
        arm.scale((s, 1, 1)).into(g)
        face = extrude([(x * .97 + .027, y * .93 + .035) for x, y in roll], .43, .462, soft, axis='Z',
                       bevel=.008)
        face.scale((s, 1, 1)).into(g)
        cushion((s * .387, .455, .07), (.765, .15, .7), soft, crown=.03, pinch=.93).into(g)
        rest = cushion((0, 0, 0), (.75, .17, .46), soft, crown=.035, pinch=.86)
        rest.rotate(pi / 2 - .2, 'X').move((s * .388, .745, -.205)).into(g)
        for z in (-.34, .34):
            lathe([(.026, 0), (.048, .15)], 8, WOOD_DARK, center=(s * .86, 0, z)).into(g)
    for x, paint, lean in ((-.56, '#e0a93c', .22), (.58, CREAM, -.2)):
        pillow = cushion((0, 0, 0), (.34, .13, .34), paint, crown=.03, pinch=.55)
        pillow.rotate(pi / 2 - .32, 'X').rotate(lean, 'Z').move((x, .69, -.07)).into(g)
    return g


def bed(entry):
    g = Mesh(entry['id'])
    # frame
    for s in (-1, 1):
        box((s * .715, .255, 0), (.07, .2, 2.14), WOOD, bevel=.015).into(g)
        box((s * .73, .5, -1.08), (.11, 1.0, .11), WOOD_DARK, bevel=.022).into(g)
        box((s * .73, .27, 1.04), (.11, .54, .11), WOOD_DARK, bevel=.022).into(g)
        lathe([(.035, .995), (.06, 1.02), (.05, 1.05), (0, 1.068)], 8, WOOD_DARK,
              center=(s * .73, 0, -1.08)).into(g)
        lathe([(.035, .535), (.055, .56), (0, .59)], 8, WOOD_DARK, center=(s * .73, 0, 1.04)).into(g)
    box((0, .23, 0), (1.38, .09, 2.08), WOOD_DARK).into(g)
    head = [(-.69, .2), (.69, .2), (.69, .86), (.4, .96), (0, 1.0), (-.4, .96), (-.69, .86)]
    extrude(head, -1.105, -1.055, WOOD, axis='Z', bevel=.012).into(g)
    for x in (-.45, -.15, .15, .45):
        box((x, .72, -1.05), (.26, .34, .022), tone(WOOD_LIGHT, TONES[int((x + .5) * 3)]), bevel=.008).into(g)
    box((0, .33, 1.045), (1.38, .28, .055), WOOD, bevel=.014).into(g)
    for x in (-.45, -.15, .15, .45):
        box((x, .33, 1.076), (.27, .19, .018), tone(WOOD_LIGHT, TONES[int((x + .5) * 3)])).into(g)
    # mattress and bedding
    box((0, .42, -.005), (1.37, .2, 2.04), WHITE, bevel=.05).into(g)

    def cover(z0, z1, lift, paint):
        section = [(-.74, .34), (-.728, .52), (-.66, .575 + lift), (-.3, .595 + lift), (0, .587 + lift),
                   (.3, .595 + lift), (.66, .575 + lift), (.728, .52), (.74, .34), (.7, .34),
                   (.66, .49), (-.66, .49), (-.7, .34)]
        return extrude(section, z0, z1, paint, axis='Z')
    cover(-.42, .99, 0, BLUE).into(g)
    cover(-.55, -.34, .024, '#f2efe4').scale((1.012, 1, 1)).into(g)
    cover(.5, .7, .012, '#d9a441').scale((1.008, 1, 1)).into(g)
    for x in (-.35, .35):
        cushion((x, .595, -.8), (.56, .15, .36), '#f4f2ea', crown=.045, pinch=.7).into(g)
    return g


def bench(entry):
    g = Mesh(entry['id'])
    for s in (-1, 1):
        x = s * .72
        for path, radius in (
                ([(x, 0, -.3), (x, .18, -.23), (x, .43, -.2), (x, .68, -.27), (x, .93, -.325)], .033),
                ([(x, 0, .27), (x, .16, .21), (x, .41, .215)], .033),
                ([(x, .415, .25), (x, .42, 0), (x, .41, -.22)], .028),
                ([(x, .2, .2), (x, .27, .02), (x, .2, -.22)], .018),
                ([(x, .42, .2), (x, .56, .235), (x, .645, .2), (x, .655, 0), (x, .66, -.25)], .023)):
            tube(path, radius, DARK, sides=6, smooth=2, material=1).into(g)
        box((x, .688, -.01), (.085, .03, .38), WOOD_DARK, bevel=.01).into(g)
        for z in (-.3, .27):
            box((x, .014, z), (.1, .028, .1), DARK, bevel=.008, material=1).into(g)
    for i, z in enumerate((-.165, -.045, .075, .195)):
        box((0, .462, z + (.008 if i == 3 else 0)), (1.7, .042, .108), tone(WOOD, TONES[i]), bevel=.012).into(g)
        for x in (-.72, .72):
            bolt((x, .484, z), '+y', .014, .006, IRON).into(g)
    for i, (y, z) in enumerate(((.6, -.222), (.735, -.258), (.875, -.292))):
        slat = box((0, 0, 0), (1.7, .115, .04), tone(WOOD, TONES[i + 2]), bevel=.012)
        slat.rotate(-.24, 'X').move((0, y, z)).into(g)
        for x in (-.72, .72):
            bolt((x, y + .006, z + .022), '+z', .014, .006, IRON).into(g)
    for s in (-1, 1):
        g.socket('seat_' + str(s), (s * .45, .5, 0))
    return g


# -- computer desk ------------------------------------------------------------

def computer_desk(entry):
    g = Mesh(entry['id'])
    body, top = '#3b4b57', .775
    box((0, .755, 0), (1.6, .05, .8), WOOD_LIGHT, bevel=.012).into(g)
    # drawer pedestal on the right of the user, slab leg on the other side
    box((.54, .385, -.01), (.42, .7, .7), body, bevel=.018).into(g)
    for low, high in ((.075, .325), (.345, .535), (.555, .715)):
        box((.54, (low + high) / 2, .347), (.37, high - low, .03), '#526775', bevel=.008).into(g)
        box((.54, high - .045, .37), (.14, .022, .022), SILVER, material=1).into(g)
    box((-.74, .37, -.01), (.05, .735, .7), body, bevel=.012).into(g)
    block(-.777, -.762, .1, .66, -.28, .26, '#526775').into(g)
    block(.747, .762, .1, .66, -.28, .26, '#526775').into(g)
    box((-.2, .52, -.33), (1.08, .34, .025), body).into(g)
    # monitor: foot and neck BEHIND the screen, screen faces the user (+Z)
    box((0, top + .008, -.25), (.28, .022, .19), DARK, bevel=.008).into(g)
    box((0, .9, -.268), (.07, .27, .035), DARK, bevel=.008).into(g)
    frame = box((0, 1.14, -.235), (.82, .45, .05), BLACK, bevel=.012)
    screen = frame.region([(-.385, .95), (.385, .95), (.385, 1.34), (-.385, 1.34)], 'Z', lambda c, n: n.z > .9)
    frame.inset(screen, .004, depth=-.008, paint=GLASS, rim=DARK, material=2)
    frame.into(g)

    def pane(x0, x1, y0, y1, paint, z=-.2185, material=3):
        block(x0, x1, y0, y1, z - .006, z, paint, material=material).into(g)
    pane(-.35, .03, 1.0, 1.305, '#22485c', material=0)
    pane(-.35, .03, 1.272, 1.305, CYAN, z=-.215)
    for i, (indent, length, paint) in enumerate(((0, .2, CYAN), (.04, .24, AMBER), (.04, .15, CYAN),
                                                 (.08, .19, LAMP), (.04, .22, CYAN), (0, .12, AMBER))):
        y = 1.243 - i * .039
        pane(-.325 + indent, -.325 + indent + length, y, y + .016, paint, z=-.215)
    pane(.06, .35, 1.14, 1.305, '#22485c', material=0)
    for i, (h, paint) in enumerate(((.05, CYAN), (.09, CYAN), (.07, CYAN), (.125, AMBER), (.1, CYAN))):
        pane(.085 + i * .05, .115 + i * .05, 1.157, 1.157 + h, paint, z=-.215)
    pane(.06, .35, 1.0, 1.115, '#22485c', material=0)
    pane(.08, .25, 1.075, 1.092, LAMP, z=-.215)
    pane(.08, .31, 1.033, 1.05, CYAN, z=-.215)
    # keyboard with key rows, mouse on its mat
    box((-.07, top + .014, .17), (.54, .028, .2), DARK, bevel=.008).into(g)
    for row in range(4):
        z = .1 + row * .045
        if row == 3:
            for x0, x1 in ((-.32, -.22), (-.2, .07), (.09, .18)):
                block(x0, x1, top + .025, top + .039, z - .016, z + .016, SILVER).into(g)
        else:
            for i in range(10):
                x = -.32 + i * .0505 + row * .003
                paint = ORANGE if (row, i) == (0, 0) else SILVER
                block(x, x + .042, top + .025, top + .039, z - .017, z + .017, paint).into(g)
    block(.25, .48, top, top + .009, .06, .29, '#31475f').into(g)
    mouse = loft([.11, .135, .19, .23], [[(.341, .782), (.389, .782), (.385, .798), (.345, .798)],
                                         [(.33, .782), (.4, .782), (.392, .814), (.338, .814)],
                                         [(.327, .782), (.403, .782), (.39, .822), (.34, .822)],
                                         [(.34, .782), (.39, .782), (.382, .8), (.348, .8)]], CREAM)
    mouse.into(g)
    tube([(.365, .795, .115), (.36, .784, .06), (.3, .782, -.02), (.2, .782, -.1), (.12, .785, -.2)], .007,
         BLACK, sides=4, smooth=3).into(g)
    # mug, speaker, tower under the desk and cables
    lathe([(.042, .778), (.046, .875), (.036, .875), (.034, .8), (0, .8)], 9, ORANGE, center=(-.55, 0, .06)).into(g)
    tube([(-.59, .855, .06), (-.63, .845, .06), (-.628, .805, .06), (-.59, .8, .06)], .009, ORANGE,
         sides=4).into(g)
    box((.57, .885, -.22), (.13, .22, .14), DARK, bevel=.012).into(g)
    for y, r in ((.855, .044), (.945, .025)):
        lathe([(r, -.156), (r * .55, -.138)], 8, SILVER, axis='Z', center=(.57, y, 0), material=1).into(g)
    box((-.56, .25, -.08), (.19, .42, .44), BLACK, bevel=.014).into(g)
    for x in (-.62, -.5):
        for z in (-.25, .09):
            box((x, .025, z), (.05, .05, .05), DARK).into(g)
    block(-.6, -.52, .4, .415, .135, .146, CYAN, material=3).into(g)
    for y in (.3, .27, .24):
        block(-.615, -.505, y, y + .012, .135, .146, IRON).into(g)
    tube([(0, .86, -.31), (-.08, .73, -.355), (-.28, .5, -.355), (-.45, .38, -.34), (-.54, .34, -.295)],
         .011, BLACK, sides=4, smooth=3).into(g)
    return g


# -- kitchen ------------------------------------------------------------------

def kitchen(entry):
    g = Mesh(entry['id'])
    front, carcass, stone = '#3f8f88', '#e6d8b8', '#59666e'
    top = .95
    # carcass: open cupboard on the left, oven on the right
    box((0, .05, -.02), (1.22, .1, .52), DARK).into(g)
    block(-.625, .625, .09, .13, -.296, .268, carcass).into(g)
    for x0, x1 in ((-.63, -.6), (-.015, .02), (.6, .63)):
        block(x0, x1, .1, top - .04, -.3, .272, carcass).into(g)
    block(-.61, .61, .11, top - .05, -.302, -.27, tone(carcass, .7)).into(g)
    block(-.605, -.01, .48, .51, -.28, .2, WOOD_LIGHT).into(g)
    block(-.61, .61, top - .09, top - .044, .2, .268, carcass).into(g)
    for x, r, h, paint in ((-.45, .11, .14, SILVER), (-.17, .085, .1, ORANGE)):
        lathe([(r * .86, .508), (r, .508 + h), (r * .88, .508 + h), (r * .76, .53), (0, .53)], 8, paint,
              center=(x, 0, -.06), material=1).into(g)
    for i, x in enumerate((-.4, -.24)):
        lathe([(.045, .126), (.045, .24), (.025, .27), (.03, .3)], 6, (GREEN, CREAM, RED)[i],
              center=(x, 0, -.1)).into(g)
    # oven with glass door and control panel
    block(.016, .604, .125, .7, .25, .3, SILVER, .012, 1).into(g)
    block(.1, .53, .2, .55, .29, .308, GLASS, .006, 2).into(g)
    block(.13, .5, .235, .248, .3, .312, LAMP, material=3).into(g)
    for x in (.1, .52):
        block(x, x + .02, .6, .64, .29, .345, IRON).into(g)
    rod((.08, .622, .345), (.56, .622, .345), .017, IRON, material=1).into(g)
    block(.016, .604, .715, .855, .25, .295, DARK).into(g)
    for x in (.11, .21, .42, .52):
        lathe([(.03, .29), (.024, .318)], 6, CREAM, axis='Z', center=(x, .785, 0)).into(g)
    block(.275, .355, .765, .805, .29, .3, CYAN, material=3).into(g)
    # worktop with a real sink bowl
    counter = box((0, top - .022, .002), (1.32, .05, .64), stone, bevel=.01)
    counter = counter.difference(block(-.52, -.12, .8, 1.2, -.14, .2, IRON))
    counter.into(g)
    bowl = block(-.54, -.1, top - .17, top - .012, -.16, .22, STEEL, material=1)
    bowl = bowl.difference(block(-.505, -.135, top - .14, top + .1, -.125, .185, STEEL, material=1))
    bowl.into(g)
    lathe([(.03, top - .145), (.024, top - .132)], 8, BLACK, center=(-.32, 0, .03)).into(g)
    lathe([(.04, top - .004), (.028, top + .045), (.02, top + .05)], 8, SILVER, center=(-.32, 0, -.215),
          material=1).into(g)
    tube([(-.32, top + .02, -.215), (-.32, top + .22, -.215), (-.32, top + .29, -.15), (-.32, top + .28, -.05),
          (-.32, top + .2, -.02)], .018, SILVER, sides=6, smooth=2, material=1).into(g)
    block(-.25, -.17, top + .002, top + .022, -.24, -.2, SILVER, material=1).into(g)
    # hob: black glass with four rings, a pot on one of them
    block(.06, .56, top - .002, top + .016, -.21, .23, BLACK, .006, 2).into(g)
    for x, z, r in ((.19, -.09, .085), (.43, -.09, .06), (.19, .12, .06), (.43, .12, .085)):
        lit = x > .3 and z > 0
        ring(r, r - .017, top + .013, top + .024, 8, AMBER if lit else STEEL, center=(x, 0, z),
             material=3 if lit else 1).into(g)
    lathe([(.082, top + .022), (.09, top + .13), (.096, top + .136), (.09, top + .148), (.035, top + .165),
           (0, top + .165)], 10, RED, center=(.19, 0, -.09), material=0).into(g)
    lathe([(.022, top + .16), (.028, top + .192), (0, top + .2)], 6, BLACK, center=(.19, 0, -.09)).into(g)
    for x in (.075, .305):
        block(x if x < .2 else .27, x + .04 if x < .2 else .335, top + .1, top + .12, -.11, -.07, BLACK).into(g)
    # tiled splashback with a rail of utensils
    block(-.656, .656, top - .02, 1.385, -.33, -.296, '#c9cfc9').into(g)
    for row, (y0, y1) in enumerate(((top + .01, 1.155), (1.168, 1.37))):
        for i in range(8):
            x = -.652 + i * .1635
            paint = '#3f8f88' if (i + row * 3) % 5 == 0 else tone(WHITE, (1.0, .95, 1.02)[(i + row) % 3])
            block(x, x + .153, y0, y1, -.3, -.282, paint).into(g)
    block(-.665, .665, 1.38, 1.402, -.332, -.27, WOOD, .007).into(g)
    for x in (-.52, -.17, .18, .53):            # battens on the back panel
        block(x - .03, x + .03, .16, top - .1, -.312, -.29, tone(carcass, .86)).into(g)
        block(x - .03, x + .03, top + .03, 1.36, -.342, -.322, tone('#c9cfc9', .85)).into(g)
    rod((.06, 1.3, -.26), (.56, 1.3, -.26), .009, IRON, material=1).into(g)
    for x in (.09, .53):
        rod((x, 1.3, -.29), (x, 1.3, -.257), .008, IRON).into(g)
    for x, paint, r in ((.16, STEEL, .04), (.29, WOOD_DARK, .03), (.42, DARK, .065)):
        rod((x, 1.305, -.26), (x, 1.19, -.255), .009, paint).into(g)
        lathe([(r, -.27), (r * .8, -.248)], 7, paint, axis='Z', center=(x, 1.2 - r * .7, 0)).into(g)

    # cupboard door, hinged at the middle post so that it swings outwards
    g.moving_part('door', (-.006, 0, .304), 'hinge')
    leaf = block(-.6, -.01, .125, .855, .276, .304, front, .009)
    panel = leaf.region([(-.54, .185), (-.07, .185), (-.07, .795), (-.54, .795)], 'Z', lambda c, n: n.z > .9)
    leaf.inset(panel, .012, depth=-.011, paint=tone(front, .9), rim=tone(front, .75))
    leaf.into(g)
    rod((-.545, .52, .328), (-.545, .68, .328), .012, SILVER, material=1).into(g)
    for y in (.535, .665):
        rod((-.545, y, .298), (-.545, y, .328), .008, SILVER, material=1).into(g)
    for y in (.22, .76):
        rod((-.008, y - .045, .282), (-.008, y + .045, .282), .015, IRON, material=1).into(g)
    g.part = 'body'
    return g


# -- shelf ----------------------------------------------------------------------

def shelf(entry):
    g = Mesh(entry['id'])
    for x in (-.595, .595):
        box((x, .94, 0), (.05, 1.86, .48), WOOD, bevel=.01).into(g)
    block(-.59, .59, .06, 1.86, -.245, -.215, tone(WOOD_DARK, .95)).into(g)
    for x in (-.39, 0, .39):                     # planks on the back, a panel on each side
        block(x - .17, x + .17, .16, 1.8, -.254, -.235, tone(WOOD_DARK, 1.14)).into(g)
    for x in (-.624, .624):
        block(x - .008, x + .008, .22, 1.74, -.15, .15, tone(WOOD, .9)).into(g)
    levels = (.14, .56, .98, 1.4, 1.84)
    for i, y in enumerate(levels):
        box((0, y - .02, .008), (1.17, .042, .46), tone(WOOD_LIGHT, TONES[i] * .96), bevel=.008).into(g)
    box((0, .06, .012), (1.22, .12, .47), WOOD_DARK, bevel=.012).into(g)
    box((0, 1.885, .01), (1.25, .05, .5), WOOD_DARK, bevel=.012).into(g)
    box((0, 1.933, .008), (1.27, .05, .515), WOOD, bevel=.018).into(g)

    def book(x, width, height, base, paint, lean=0, depth=.24):
        item = block(-width / 2, width / 2, 0, height, -depth / 2, depth / 2, paint)
        label = item.region([(-width, height * .72), (width, height * .72), (width, height * .84),
                             (-width, height * .84)], 'Z', lambda c, n: n.z > .9)
        item.paint(CREAM if paint != CREAM else IRON, label)
        item.rotate(lean, 'Z', (width / 2 if lean < 0 else -width / 2, 0, 0)).move((x, base - .002, .03)).into(g)

    def row(x, base, specs):
        for width, height, paint in specs:
            book(x + width / 2, width, height, base, paint)
            x += width + .004
        return x
    # top compartment: books, a leaning one, a potted plant
    end = row(-.55, levels[3], ((.06, .3, RED), (.05, .27, TEAL), (.075, .33, NAVY), (.045, .25, YELLOW),
                                (.06, .29, GREEN)))
    book(end + .122, .05, .3, levels[3] + .006, ORANGE, .38, depth=.21)
    lathe([(.07, 0), (.1, .14), (.085, .14), (.07, .11), (0, .11)], 10, '#c9704a',
          center=(.34, levels[3] - .002, .02)).into(g)
    for i in range(7):
        a = i * tau / 7
        tube([(.34, 1.5, .02), (.34 + cos(a) * .08, 1.66 + .05 * (i % 2), .02 + sin(a) * .07),
              (.34 + cos(a) * .17, 1.6 + .07 * (i % 3), .02 + sin(a) * .13)], [.012, .034, .003],
             tone('#5d9153', TONES[i % 6]), sides=4, smooth=2, flat=.35).into(g)
    # third: jars, a clock and a box
    for x, h, paint in ((-.45, .2, '#8fc0c4'), (-.29, .15, '#d98c5f'), (-.15, .11, '#9db46b')):
        lathe([(.065, 0), (.072, .02), (.072, h), (.045, h + .03), (.05, h + .035), (.05, h + .065), (0, h + .065)],
              7, [paint, paint, paint, paint, WOOD_DARK, WOOD_DARK], center=(x, levels[2] - .002, .04)).into(g)
    lathe([(.12, -.02), (.125, .07), (.1, .075), (.095, .062), (0, .062)], 12,
          [WOOD_DARK, WOOD_DARK, WOOD_DARK, CREAM], axis='Z', center=(.13, levels[2] + .122, 0)).into(g)
    block(.125, .137, levels[2] + .115, levels[2] + .195, .058, .068, BLACK).into(g)
    block(.128, .19, levels[2] + .116, levels[2] + .128, .058, .07, BLACK).into(g)
    box((.4, levels[2] + .08, .03), (.26, .16, .3), '#476d8c', bevel=.014).into(g)
    box((.4, levels[2] + .166, .03), (.275, .035, .315), '#5b86a7', bevel=.01).into(g)
    # second: a row of books, a flat stack and a globe
    end = row(-.54, levels[1], ((.05, .3, GREEN), (.07, .34, CREAM), (.05, .29, RED), (.05, .29, RED),
                                (.085, .32, BLUE), (.045, .26, ORANGE), (.06, .31, NAVY)))
    for i, (w, paint) in enumerate(((.27, TEAL), (.24, ORANGE), (.2, CREAM))):
        box((.16, levels[1] + .025 + i * .048, .04), (w, .048, .22), paint).into(g)
    lathe([(.07, 0), (.06, .022), (.012, .03), (.012, .07)], 8, WOOD_DARK,
          center=(.43, levels[1] - .002, .03)).into(g)
    globe = lathe([(0, .058), (.075, .082), (.112, .15), (.112, .2), (.075, .268), (0, .292)], 8, BLUE,
                  center=(.43, levels[1] - .002, .03))
    for i in (3, 8, 13, 14, 24, 27, 35, 36, 41):
        globe.tags[i % len(globe.tags)] = (GREEN, 0)
    globe.into(g)
    # bottom: two woven baskets and a record crate
    for x, paint in ((-.36, '#c39a5b'), (.02, '#b7894c')):
        basket = loft([levels[0] - .002, levels[0] + .25, levels[0] + .29],
                      [[(-.14, -.15), (.14, -.15), (.14, .17), (-.14, .17)],
                       [(-.165, -.17), (.165, -.17), (.165, .19), (-.165, .19)],
                       [(-.165, -.17), (.165, -.17), (.165, .19), (-.165, .19)]], [paint, WOOD_DARK], axis='Y')
        basket.move((x, 0, .01)).into(g)
        for y in (.06, .13, .19):
            block(x - .162, x + .162, levels[0] + y, levels[0] + y + .022, .16, .197 + y * .03,
                  tone(paint, 1.16)).into(g)
        block(x - .045, x + .045, levels[0] + .215, levels[0] + .24, .18, .206, BLACK).into(g)
    for i, paint in enumerate((RED, DARK, CREAM, TEAL, NAVY, ORANGE)):
        book(.29 + i * .045, .04, .31 - .015 * (i % 2), levels[0], paint, depth=.3)
    return g


# -- locker ---------------------------------------------------------------------

def locker(entry):
    g = Mesh(entry['id'])
    shell, door = '#8da0a8', '#3f7fa6'
    for x in (-.318, 0, .318):
        box((x, .983, -.011), (.026, 1.756, .476), shell, bevel=.006).into(g)
    block(-.31, .31, .11, 1.85, -.25, -.226, tone(shell, .72)).into(g)
    block(-.325, .325, .1, .135, -.252, .23, shell).into(g)
    block(-.325, .325, 1.83, 1.87, -.252, .23, shell).into(g)
    hood = extrude([(-.257, 1.862), (.262, 1.862), (.262, 1.885), (-.257, 1.96)], -.333, .333,
                   tone(shell, 1.1), axis='X', bevel=.007)
    hood.into(g)
    for y in (.3, 1.66):                              # pressed ribs on the sides and the back
        for k in range(3):
            for x in (-.335, .335):
                block(x - .007, x + .007, y + k * .05 - .009, y + k * .05 + .009, -.16, .12,
                      tone(shell, .8)).into(g)
    for x in (-.16, .16):
        block(x - .12, x + .12, .2, 1.76, -.262, -.246, tone(shell, .88)).into(g)
    for x in (-.285, .285):
        for z in (-.21, .19):
            box((x, .056, z), (.05, .112, .05), IRON, bevel=.008, material=1).into(g)

    def leaf(x0, x1, number):
        sheet = block(x0, x1, .14, 1.825, .236, .266, door, .008)
        middle = (x0 + x1) / 2
        inner = sheet.region([(x0 + .03, .2), (x1 - .03, .2), (x1 - .03, 1.77), (x0 + .03, 1.77)], 'Z',
                             lambda c, n: n.z > .9)
        sheet.inset(inner, .007, depth=-.006, rim=tone(door, .7))
        sheet.into(g)
        for base in (1.6, .28):
            for j in range(4):
                block(middle - .075, middle + .075, base + j * .034, base + j * .034 + .015, .252, .269,
                      BLACK).into(g)
        block(middle - .055, middle + .055, 1.47, 1.535, .252, .27, CREAM, .004).into(g)
        for k in range(number):
            x = middle - (number - 1) * .014 + k * .028
            block(x - .006, x + .006, 1.485, 1.52, .264, .275, BLACK).into(g)

    leaf(-.306, -.008, 1)
    box((-.05, 1.05, .276), (.04, .13, .026), SILVER, bevel=.007, material=1).into(g)
    block(-.064, -.038, .965, .995, .262, .282, YELLOW, material=1).into(g)
    for y in (.36, .98, 1.6):
        rod((-.309, y - .05, .236), (-.309, y + .05, .236), .014, IRON, material=1).into(g)
    # inside the right column: helmet shelf, hi-vis jacket, boots
    block(.008, .31, 1.47, 1.492, -.23, .2, shell).into(g)
    lathe([(.108, 0), (.112, .012), (.092, .02), (.085, .08), (.05, .12), (0, .132)], 10, YELLOW,
          center=(.158, 1.49, -.02)).into(g)
    rod((.158, 1.44, -.23), (.158, 1.44, -.14), .01, IRON, material=1).into(g)
    jacket = extrude([(.06, .76), (.26, .76), (.252, 1.2), (.292, 1.12), (.3, 1.3), (.22, 1.4),
                      (.18, 1.415), (.16, 1.37), (.14, 1.415), (.1, 1.4), (.02, 1.3), (.028, 1.12),
                      (.068, 1.2)], -.09, -.02, ORANGE, axis='Z', bevel=.014)
    jacket.cut((0, .86, 0), (0, 1, 0))
    jacket.cut((0, .91, 0), (0, 1, 0))
    jacket.paint('#e8ead9', lambda c, n: .86 < c.y < .91)
    jacket.into(g)
    rod((.16, 1.4, -.055), (.158, 1.446, -.145), .008, IRON).into(g)
    for x in (.09, .22):
        boot = extrude([(-.15, .133), (.1, .133), (.1, .19), (.0, .215), (-.04, .36), (-.15, .36)],
                       x - .05, x + .05, '#6b4a35', axis='X', bevel=.015)
        boot.into(g)
        block(x - .054, x + .054, .132, .152, -.157, .107, BLACK).into(g)

    g.moving_part('door', (.005, 0, .266), 'hinge')
    leaf(.008, .306, 2)
    box((.256, 1.05, .276), (.04, .13, .026), SILVER, bevel=.007, material=1).into(g)
    for y in (.36, .98, 1.6):
        rod((.01, y - .05, .237), (.01, y + .05, .237), .014, IRON, material=1).into(g)
    g.part = 'body'
    return g


DESIGNS = {'table': table, 'chair': chair, 'sofa': sofa, 'bed': bed, 'bench': bench,
           'computer-desk': computer_desk, 'kitchen': kitchen, 'shelf': shelf, 'locker': locker}
