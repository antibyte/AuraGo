"""Armoured supply crate, built with the hard-surface toolkit (MIT).

``crate_metal(entry)`` replaces the ``crate-metal`` branch of ``props.props``:
same moving part (``lid``, hinge around X). It doubles as the worked example
for solids.py: chamfered shell, recessed panels, cut-in decals, pockets, lid.
"""
from math import pi
from geometry import Mesh
from solids import box, extrude, lathe, tube, array

SHELL, FRAME, DARK, STEEL, ACCENT, INNER = '#647a52', '#35434a', '#222c31', '#a9bcc2', '#e7ad3c', '#1c2428'

W, D = .94, .90          # shell width and depth
FLOOR, SEAM, TOP = .07, .74, .985


def crate_metal(entry):
    g = Mesh(entry['id'])
    hw, hd = W / 2, D / 2
    front = lambda c, n: n.z > .9
    back = lambda c, n: n.z < -.9
    sides = lambda c, n: abs(n.x) > .9

    # -- lower shell: chamfered block, hollow, with recessed panels ----------
    body = box((0, (FLOOR + SEAM) / 2, 0), (W, SEAM - FLOOR, D), SHELL)
    body.bevel(.075, 1, where=lambda m, n: abs(n.y) < .5)      # big corner chamfers
    body = body.difference(box((0, .52, 0), (W - .15, .66, D - .15), INNER))
    for face in (front, back, sides):
        outer = lambda c, n, face=face: face(c, n) and (abs(c.x) > hw - .002 or abs(c.z) > hd - .002)
        body.inset(outer, .068, depth=0, individual=True)
        panel = lambda c, n, outer=outer: outer(c, n) and c.y < SEAM - .08 and c.y > FLOOR + .08
        body.inset(panel, .022, depth=-.022, paint=SHELL, rim=FRAME, individual=True)
    # hazard stripes: cut into the lower front panel, never laid on top
    pane = lambda c, n: n.z > .9 and abs(c.z - (hd - .022)) < .004
    body.cut((0, .265, 0), (0, 1, 0), pane)
    body.paint(DARK, lambda c, n: pane(c, n) and c.y < .265)
    for i in range(-4, 5):
        x = i * .14
        stripe = body.region([(x, .1), (x + .07, .1), (x + .2, .3), (x + .13, .3)], 'Z',
                             lambda c, n: pane(c, n) and c.y < .265)
        body.paint(ACCENT, stripe)
    body.jitter(.028, where=lambda c, n: abs(n.y) < .5).into(g)

    # corner armour, bolts and skids
    for sx in (-1, 1):
        for sz in (-1, 1):
            guard = extrude([(hw - .13, hd + .022), (hw - .06, hd + .022), (hw + .022, hd - .06),
                             (hw + .022, hd - .13), (hw - .02, hd - .13), (hw - .13, hd - .02)],
                            FLOOR - .012, FLOOR + .16, FRAME, axis='Y')
            guard.scale((sx, 1, sz)).into(g)
            post = extrude([(hw - .075, hd + .008), (hw - .055, hd + .008), (hw + .008, hd - .055),
                            (hw + .008, hd - .075), (hw - .04, hd - .04)],
                           FLOOR + .13, SEAM - .012, FRAME, axis='Y')
            post.scale((sx, 1, sz)).into(g)
            bolt = lathe([(.017, 0), (.017, .008), (.009, .014)], 6, STEEL, axis='Z', material=1)
            bolt.scale((1, 1, sz)).move((sx * (hw - .1), FLOOR + .07, sz * (hd + .021))).into(g)
        runner = extrude([(-hd + .02, .038), (-hd + .09, 0), (hd - .09, 0), (hd - .02, .038),
                          (hd - .02, FLOOR + .02), (-hd + .02, FLOOR + .02)],
                         sx * .34 - .075, sx * .34 + .075, DARK, axis='X', bevel=.014)
        runner.into(g)
        # side handles: U grips standing over the recessed panel
        x = sx * (hw - .03)
        plate = box((x + sx * .012, .5, 0), (.03, .12, .34), FRAME)
        plate.into(g)
        grip = tube([(x, .5, -.12), (x + sx * .08, .49, -.11), (x + sx * .085, .485, 0),
                     (x + sx * .08, .49, .11), (x, .5, .12)], .019, STEEL, sides=6, material=1)
        grip.into(g)

    # front latches (stay on the body, hook over the lid lip) and status lamp
    for x in (-.25, .25):
        box((x, SEAM - .082, hd + .018), (.12, .118, .044), FRAME).into(g)
        box((x, SEAM - .034, hd + .048), (.066, .12, .026), STEEL, bevel=.01, material=1).into(g)
        box((x, SEAM - .09, hd + .06), (.09, .022, .024), DARK).into(g)
    box((0, SEAM - .14, hd - .008), (.17, .07, .032), FRAME).into(g)
    box((-.03, SEAM - .14, hd + .01), (.07, .028, .012), '#19b8c9', material=3).into(g)
    box((.045, SEAM - .14, hd + .01), (.022, .028, .012), '#c97a12', material=3).into(g)

    # hinge knuckles on the body
    for x in (-.28, .28):
        for dx in (-.075, .075):
            box((x + dx, SEAM - .044, -hd - .012), (.05, .08, .05), FRAME).into(g)
            tube([(x + dx - .027, SEAM + .002, -hd - .034), (x + dx + .027, SEAM + .002, -hd - .034)],
                 .024, STEEL, sides=6, material=1).into(g)

    # -- contents: foam cradle with three power cells ------------------------
    foam = box((0, .27, 0), (W - .17, .3, D - .17), '#3a474d')
    foam = foam.difference(*[box((x, .43, 0), (.17, .14, .52), DARK) for x in (-.23, 0, .23)])
    foam.into(g)
    for x in (-.23, 0, .23):
        cell = lathe([(.0, -.24), (.066, -.24), (.073, -.22), (.073, -.13), (.066, -.12),
                      (.066, .12), (.073, .13), (.073, .22), (.066, .24), (0, .24)],
                     8, [STEEL, STEEL, FRAME, FRAME, ACCENT, FRAME, FRAME, STEEL, STEEL], axis='Z')
        cell.move((x, .43, 0)).into(g)
        lathe([(.03, 0), (.03, .012), (0, .018)], 8, '#19b8c9', axis='Z', material=3).move((x, .43, .236)).into(g)

    # -- lid -------------------------------------------------------------------
    # x is a hair above zero so the shared open clip swings the lid upwards.
    g.moving_part('lid', (.0001, SEAM + .002, -hd - .034), 'hinge', (1, 0, 0))
    low, high = SEAM + .006, TOP
    lid = box((0, (low + high) / 2, 0), (W + .012, high - low, D + .012), SHELL)
    lid.bevel(.078, 1, where=lambda m, n: abs(n.y) < .5)
    lid.bevel(.06, 1, angle=30, where=lambda m, n: n.y > .3)
    lid = lid.difference(box((0, low, 0), (W - .14, .23, D - .14), INNER))
    lid.cut((0, low + .062, 0), (0, 1, 0), lambda c, n: abs(n.y) < .5)
    lid.paint(FRAME, lambda c, n: c.y < low + .062 and abs(n.y) < .5 and (abs(c.x) > hw - .05 or abs(c.z) > hd - .05))
    top = lambda c, n: n.y > .9 and c.y > high - .004
    lid.inset(top, .05, depth=-.018, rim=SHELL)
    floor = lambda c, n: n.y > .9 and abs(c.y - (high - .018)) < .004
    lid.paint(FRAME, floor)
    lid.jitter(.028, where=lambda c, n: n.y > .2).into(g)
    ribs = array(box((-.19, high - .013, 0), (.085, .026, D - .34), SHELL, bevel=.011), 3, (.19, 0, 0))
    ribs.into(g)
    box((0, high - .006, 0), (.56, .018, .075), ACCENT).into(g)
    for x in (-.25, .25):
        box((x, SEAM + .058, hd + .014), (.11, .06, .032), FRAME).into(g)
        box((x, SEAM + .045, hd + .032), (.076, .022, .018), STEEL, material=1).into(g)
    for x in (-.28, .28):
        box((x, SEAM + .042, -hd - .012), (.096, .064, .05), STEEL, material=1).into(g)
        tube([(x - .048, SEAM + .002, -hd - .034), (x + .048, SEAM + .002, -hd - .034)], .022, STEEL,
             sides=6, material=1).into(g)
    g.part = 'body'
    return g
