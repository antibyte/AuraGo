"""Authored landmark groups for holes 19-36 (MIT License).

Each site is a focal point in Blender plan metres, followed by its bearing,
scale and the smaller props that belong to it. Resolve the main silhouettes
before filling in the foreground. All offsets still go through the course's
clearance, sightline and water checks.
"""

import math

# x, y, yaw in degrees, scale, central prop and companions
SITES = {
    # Climb from the gate past the kiln and through the maple grove to the summit.
    19: [(4, 5, 58, 1.24, "pagoda maple maple torch"),
         (24, 6, 12, 1.13, "torii maple brazier"), (13, 7, 0, 1.28, "columns columns basalt")],
    20: [(6, 5, 31, 1.24, "torii torii maple maple"),
         (11, 8, 24, 1.36, "columns columns obsidian"), (22, 8, 47, .93, "pagoda maple")],
    21: [(20, 7, 27, 1.35, "pagoda maple torch"), (10, 7, 60, 1.05, "torii maple"),
         (1, 4, 15, 1.3, "columns basalt maple"), (27, 3, 0, .91, "columns obsidian")],
    22: [(2, 8, 43, 1.25, "pagoda maple maple"), (4, 12, 66, 1.03, "torii maple"),
         (17, 15, 7, 1.03, "maple maple maple"), (12, 6, 55, .91, "columns basalt")],
    23: [(1, -6, 49, 1.28, "columns columns geyser"), (5, -9, 42, .96, "torii maple"),
         (4, 11, 41, 1.14, "pagoda maple"), (14, 12, 17, .87, "columns columns")],
    24: [(2, 5, 48, 1.3, "pagoda maple torii"), (14, 6, 12, 1.18, "pagoda maple maple"),
         (19, 4, 35, 1.3, "columns columns"), (25, -5, 0, .96, "columns basalt")],

    # Harbour mouth, inn, icefall, frozen woods, headland and beacon settlement.
    25: [(1, 6, 44, 1.16, "beacon spruce spruce"), (11, 6, 28, 1.12, "chalet spruce lantern"),
         (2, -13, 52, 1.36, "serac serac spruce"), (9, -15, 50, 1.04, "chalet spruce spruce")],
    26: [(2, -12, 51, 1.18, "chalet chalet lantern"), (9, -15, 22, .97, "chalet spruce snowman"),
         (3, 6, 31, 1.22, "serac serac spruce"), (15, 6, 18, 1.03, "spruce spruce spruce")],
    27: [(4, 8, 47, 1.24, "beacon spruce lantern"), (12, 14, 20, 1.64, "serac serac serac"),
         (21, 17, 45, 1.29, "serac serac"), (7, 16, 43, 1.22, "chalet spruce spruce")],
    28: [(1, 6, 58, 1.21, "chalet spruce spruce"), (11, 6, 28, .96, "spruce spruce spruce"),
         (0, -7, 45, 1.05, "serac serac"), (13, 15, 35, .91, "chalet spruce lantern")],
    29: [(14, 8, 24, 1.22, "beacon spruce spruce"), (6, -13, 43, 1.25, "chalet spruce lantern"),
         (20, 7, 30, 1.39, "serac serac spruce"), (14, -14, 37, 1.11, "chalet spruce snowman")],
    30: [(11, 8, 45, 1.14, "chalet chalet spruce lantern"), (19, 7, 16, 1.07, "beacon spruce"),
         (1, -5, 47, 1.08, "serac serac"), (4, 10, 28, 1.06, "serac spruce")],

    # Launchpad, solar ridge, observatory, canyon base, relay field and spaceport.
    31: [(12, 7, 15, 1.24, "rocket mast container"), (2, -11, 47, 1.43, "butte butte boulder"),
         (10, -13, 48, 1.15, "hab array array"), (22, 6, 42, 1.23, "butte butte")],
    32: [(2, 9, 46, 1.44, "butte butte rockarch"), (15, 13, 26, 1.08, "hab dish mast"),
         (20, 14, 20, 1.23, "array array array"), (6, -5, 48, 1.02, "array array")],
    33: [(13, 7, 27, 1.22, "rocket mast"), (1, -7, 52, 1.15, "hab array array"),
         (1, 6, 44, 1.21, "butte butte"), (19, 5, 14, 1.26, "butte boulder")],
    34: [(2, -15, 44, 1.54, "butte butte butte"), (9, -20, 37, 1.16, "hab array dish"),
         (8, 6, 24, 1.23, "butte butte"), (15, 6, 46, 1.13, "hab array")],
    35: [(6, -12, 32, 1.15, "hab hab array"), (12, -18, 41, 1.3, "dish dish mast"),
         (19, 8, 26, 1.46, "butte butte"), (18, -20, 14, 1.28, "butte rockarch")],
    36: [(19, 10, 12, 1.3, "rocket mast container"), (5, -11, 57, 1.21, "rocket array"),
         (13, -16, 40, 1.12, "hab hab array"), (10, 7, 35, 1.39, "butte butte"),
         (23, -15, 16, 1.23, "butte butte")],
}

# The rhythm along the rim comes from groups of descending heights, with
# open spaces between them. The low detail occupies gaps between the groups.
BORDERS = {
    "volcano": ("columns basalt basalt", "maple maple", "columns obsidian lavarock"),
    "frost": ("spruce spruce spruce spruce", "serac frozenrock", "spruce spruce pine"),
    "mars": ("butte butte boulder", "butte boulder geode", "array array"),
}


def candidates(x, y, scale, reach):
    """Search outwards from the authored spot, reducing scale near the edge."""
    for k in range(round(4 * reach * reach)):
        d = .5 * math.sqrt(k)
        theta = k * 2.39996323
        yield x + d * math.cos(theta), y + d * math.sin(theta), scale * (1 - .25 * d / reach)


def dress(look, number, field, rng, try_place):
    groups = []
    for x, y, angle, scale, names in SITES[number]:
        name, *companions = names.split()
        site = try_place(name, x, y, math.radians(angle), scale, 6.0)
        if site:
            groups.append((*site, angle, scale, companions))
    cx, cy = field.outline.center.xy
    hx, hy = field.outline.half
    count = round((hx + hy) * .32)
    for i in range(count):
        a = (i + rng.uniform(-.24, .24)) * math.tau / count
        x, y = cx + .86*hx*math.cos(a), cy + .86*hy*math.sin(a)
        name, *companions = rng.choice(BORDERS[look]).split()
        scale = rng.uniform(.72, 1.32) if y > cy else rng.uniform(.47, .88)
        angle = rng.uniform(12, 64)
        site = try_place(name, x, y, math.radians(angle), scale, 2.8)
        if site:
            groups.append((*site, angle, scale, companions))
    for x, y, angle, scale, companions in groups:
        for name in companions:
            size = min(1.05, scale) * rng.uniform(.65, .88)
            yaw = angle + rng.uniform(-7, 7) if name in ("chalet", "array", "torii") else rng.uniform(-180, 180)
            try_place(name, x, y, math.radians(yaw), size, 4.7)
