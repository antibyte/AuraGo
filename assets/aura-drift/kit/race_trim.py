"""Model-specific lamp clusters, body hardware and tail badges (MIT, AuraGo contributors).

Metres in the reviewed body frame. Append to the existing trim and brake slots so
every car still uses one draw per body material. Never resample the paint atlas.
"""
from .core import Accum, hex_linear
from .shapes import box, cylinder_x, xf

INK = "#101521"
STEEL = "#64748a"
SILVER = "#c2cfdb"
ORANGE = "#ff7836"


def detail_body(name, parts, anchors):
    trim = parts["trim"]
    lights = parts["brake_light"] = Accum()

    def bar(x, y, z, depth, height, width, colour=INK, bevel=0, tilt=0):
        trim.add(box(depth, height, width, bevel, 1), xf((x, y, z), rot=(tilt, 0, 0)), hex_linear(colour))

    def disc(x, y, z, radius, length, colour):
        trim.add(cylinder_x(radius, radius, length, 12), xf((x, y, z)), hex_linear(colour))

    def badge(x, y, scale=1):
        for i, colour in enumerate((ORANGE, "#ffb342", "#eef9ff")):
            bar(x, y, (i - 1) * .092 * scale, .018, .125 * scale, .058 * scale, colour, tilt=-26)

    def pipes(x, y, gap, r):
        for sign in (-1, 1):
            z = sign * gap
            disc(x + .12, y, z, r * 1.16, .32, STEEL)
            disc(x - .04, y, z, r * 1.08, .045, SILVER)
            disc(x - .056, y, z, r * .86, .032, "#090c12")
            for i in (-1, 1):
                bar(x + .05, y - .025, z + i * r * 1.42, .27, r * 2.2, .025)

    def lamp(sign, x, y, offset, width, height, style):
        z = sign * offset
        bar(x + .077, y, z, .15, height + .065, width + .06, INK, .026)
        if style == "round":
            for i in (-1, 1):
                centre = z + i * width * .25
                disc(x, y, centre, height * .56, .04, SILVER)
                lights.add(cylinder_x(height * .47, height * .47, .038, 12), xf((x - .022, y, centre)))
                disc(x - .04, y, centre, height * .26, .02, "#751632")
        elif style == "fins":
            for i in (-1, 0, 1):
                lights.add(box(.052, height, width * .22, .012, 1),
                           xf((x, y, z + i * width * .32), rot=(sign * 25, 0, 0)))
        else:
            for i in (-1, 1):
                lights.add(box(.048, height * .36, width, .009, 1), xf((x, y + i * height * .29, z)))
        anchors["anchor_tail_" + ("r" if sign > 0 else "l")] = (x - .026, y, z)

    if name == "vektor":
        # A full-width smoked lens panel, wing trailing edge, split diffuser and twin pipes.
        bar(-2.01, 1.01, 0, .125, .294, 1.89, INK, .052)
        bar(-2.078, .921, 0, .019, .025, .86, STEEL)
        bar(-2.078, 1.105, 0, .018, .018, .90, STEEL)
        badge(-2.087, 1.016, .88)
        bar(-2.233, 1.697, 0, .052, .112, 1.81, INK, .015)
        bar(-2.262, 1.734, 0, .014, .014, 1.76, SILVER)
        for i in range(-4, 5):
            bar(-2.27, 1.683, i * .055, .02, .055, .025, ORANGE if abs(i) < 3 else SILVER, tilt=-25)
        bar(-1.992, .444, 0, .29, .398, 1.00, INK, .05)
        bar(-2.141, .624, 0, .024, .044, .94, STEEL)
        pipes(-2.185, .46, .30, .122)
        for side in (-1, 1):
            lamp(side, -2.087, 1.015, .658, .488, .161, "fins")
            bar(-2.044, .825, side * .656, .12, .039, .46, STEEL)
            bar(-2.01, .757, side * .651, .107, .042, .42, INK)
            bar(-1.35, .59, side * .467, 1.32, .26, .14, INK)
            bar(.01, .38, side * .966, 1.38, .14, .108, INK, .024)
            bar(.01, .397, side * 1.025, 1.26, .036, .015, SILVER)
    elif name == "kobalt":
        bar(-2.334, 1.016, 0, .19, .30, 1.83, INK, .06)
        badge(-2.438, 1.02)
        pipes(-2.351, .405, .34, .114)
        for side in (-1, 1):
            lamp(side, -2.438, 1.02, .69, .41, .18, "bars")
    elif name == "lumen":
        for side in (-1, 1):
            lamp(side, -2.43, 1.158, .794, .403, .173, "round")
        bar(-2.339, .677, 0, .195, .116, 1.78, INK, .03)
        bar(-2.44, .694, 0, .018, .027, 1.69, SILVER)
        pipes(-2.357, .52, .48, .097)
    elif name == "softeis":
        # Three scoops in a waffle cone on the rear serving hatch.
        bar(-2.55, 2.145, 0, .065, 1.373, 1.84, "#fff1bd", .03)
        bar(-2.584, 2.145, 0, .018, 1.282, 1.75, "#573955")
        for i in range(6):
            bar(-2.602, 1.747 + .07 * i, 0, .025, .06, .06 + .062 * i, "#ffbc61")
        # Stagger the overlapping scoops so even the distant hatch has no coplanar caps.
        for i, (z, h, colour) in enumerate(((0, 2.435, "#ff799c"), (-.153, 2.21, "#fff3c2"), (.153, 2.21, "#6dead2"))):
            disc(-2.62 - .012 * i, h, z, .18, .04, colour)
        for side in (-1, 1):
            lamp(side, -2.576, 1.19, .865, .316, .19, "bars")
            for i in range(3):
                bar(-2.607, 2.22, side * (.52 + i * .103), .029, .274, .054, "#ffb6ba", tilt=-24)
        bar(-2.486, .732, 0, .22, .12, 1.98, SILVER, .035)
    elif name == "tundra":
        bar(-1.70, .815, 0, .144, .22, 2.20, INK, .042)
        badge(-1.79, .824, 1.14)
        for side in (-1, 1):
            lamp(side, -1.782, .826, .754, .395, .14, "bars")
        pipes(-1.893, .443, .49, .104)
    else:
        # Small utility clusters follow the existing brackets on the mower, sofa and truck.
        for side in (-1, 1):
            x, y, z = anchors["anchor_tail_" + ("r" if side > 0 else "l")]
            k = {"bertha": 1.6, "couch": 1.05, "maehkoenig": .8}[name]
            lamp(side, x - .065, y, abs(z), .255 * k, .112 * k, "bars")
        if name == "bertha":
            bar(-2.769, 2.566, 0, .138, .249, .94, INK, .036)
            badge(-2.851, 2.569, 1.47)
        elif name == "couch":
            # Brass upholstery tacks and a maker's plate on the flat back of the sofa.
            for side in (-1, 1):
                bar(-1.551, 1.29, side * .99, .026, .79, .074, "#663a2c")
                for i in range(6):
                    disc(-1.57, .969 + i * .129, side * .99, .022, .024, "#efb15b")
            bar(-1.561, 1.24, 0, .042, .39, .727, "#e3a456", .02)
            bar(-1.584, 1.24, 0, .018, .327, .661, "#391e24")
            badge(-1.605, 1.24, 1.56)
