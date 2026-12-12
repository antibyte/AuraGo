"""Blender kit for the coastal city. Blender +Y points north (glTF -Z)."""
from math import cos, pi, sin
from mathutils import Vector

TAU = 2*pi
# Linear albedo. The second value identifies a light strip (1), a curtain wall (2)
# or an interior display (3) for the renderer. The baked occlusion stays in RGB.
FINISH = {
    'porcelain': ((.82, .81, .70), 0), 'steel': ((.19, .28, .34), 0),
    'slate': ((.045, .088, .135), 0), 'gold': ((.70, .31, .068), 0),
    'teak': ((.36, .12, .051), 0), 'coral': ((.86, .16, .055), 0),
    'spruce': ((.015, .18, .115), 0), 'fern': ((.13, .45, .16), 0),
    'blossom': ((.93, .26, .38), 0), 'cherry': ((1, .52, .47), 0),
    'aqua': ((.04, .88, 1), 1), 'honey': ((1, .49, .08), 1),
    'pearl': ((1, .83, .51), 1), 'mint': ((.1, 1, .6), 1),
    'cobalt': ((.044, .16, .24), 2), 'lagoon': ((.045, .24, .26), 2),
    'indigo': ((.09, .11, .23), 2), 'display': ((.08, .68, 1), 3),
    'coast': ((.045, .14, .16), 4),
}


def ribbon(g, path, width, depth, finish, axis):
    """Sweep a rectangular section along a spine with a fixed transverse axis."""
    pts, axis = [Vector(p) for p in path], Vector(axis)
    sections = []
    for i, p in enumerate(pts):
        tangent = pts[min(i+1, len(pts)-1)] - pts[max(0, i-1)]
        out = axis.cross(tangent).normalized()
        w = width[i] if isinstance(width, list) else width
        sections.append([tuple(p + axis*(w*x) + out*(depth*y)) for x, y in
                         ((-.5, -.5), (-.5, .5), (.5, .5), (.5, -.5))])
    vertices = [p for section in sections for p in section]
    end = len(vertices)
    faces = [(3, 2, 1, 0), tuple(range(end-4, end))]
    for j in range(0, end-4, 4):
        for k in range(4):
            q = j + (k+1) % 4
            faces.append((j+k, q, q+4, j+k+4))
    g.add(vertices, faces, finish)


def hoop(g, x, y, z, r, h, finish, n=24):
    g.lathe((x, y, z), [(r-.18, -h/2), (r, -h/2), (r, h/2), (r-.18, h/2)],
            finish, n=n)


def spire(g):
    """Fluted corner blades, a suspended reactor cradle and a four-point crown."""
    n = (36, 24, 16)[g.lod]
    for i in range(4):
        angle = pi/4+i*pi/2
        u, v = cos(angle), sin(angle)
        axis = (-v, u, 0)
        # The east hoist runs clear of the diagonals. The crown fits inside the sky-walk.
        def rail(samples, rim=0, slide=0):
            return [((r+rim)*u-v*slide, (r+rim)*v+u*slide, z) for z, r in samples]
        for spine, size in [
            ([(5.6, 10.1), (7.2, 9.0), (12.9, 8.0), (16, 7.3), (25, 7.3),
              (28.8, 7.45), (32, 6), (35.8, 3.35)], [1.8, 1.65, 1.5, 1.35, 1.2, 1.05, .72, .24]),
            ([(35.8, 3.35), (40, 5), (42.5, 6.05), (47, 5.94), (57, 5.87),
              (62, 5.15), (66, 4.65), (71.7, 4.43)], [.24, .64, .9, 1.04, .89, .78, .68, .47]),
            ([(72.4, 3.6), (75, 3.65), (78.3, 3.02), (81, 2.0), (86.2, .28)],
             [1.48, 1.16, .87, .6, .08]),
        ]:
            ribbon(g, rail(spine), size, .53, 'porcelain', axis)
            ribbon(g, rail(spine, .41), [w*.26 for w in size], .36, 'gold', axis)
            ribbon(g, rail(spine, .61), [w*.13 for w in size], .14, 'aqua', axis)
        if g.lod != 2:
            for slide in (-.68, .68):
                ribbon(g, rail([(14, 7.9), (19, 7.65), (26, 7.56), (29, 7.36)], .06, slide),
                       .11, .22, 'steel', axis)
        # Fan of brass canopy ribs over the lobby.
        for j in range(3 if g.lod == 0 else 1):
            t = (j-1)*.52
            ribbon(g, rail([(1.35, 10.4), (4.8, 10.4), (5.8, 10.22), (6.6, 9.4)], -.06, t),
                   .19, .26, 'gold', axis)
    for z, r, h, mat in [(29.6, 5.3, .65, 'porcelain'), (30.1, 5.02, .19, 'aqua'),
                          (35.6, 3.65, .42, 'gold'), (36, 3.5, .24, 'aqua'),
                          (41.4, 4.56, .26, 'aqua'), (41.9, 4.72, .52, 'porcelain'),
                          (71.7, 7.92, .48, 'gold'), (71.45, 7.8, .15, 'aqua'),
                          (77.2, 3.32, .24, 'honey')]:
        hoop(g, 0, 0, z, r, h, mat, n)
    # Fluted rings run beneath the crown, never above the visitor's floor.
    for i in range(n):
        a = i*TAU/n
        g.beam((4.1*cos(a), 4.1*sin(a), 67.6), (7.78*cos(a), 7.78*sin(a), 71.4),
               .22, 'porcelain', .33, bevel=0)
    # The portal's enamel fan and lighting frame the existing district mark.
    for s in (-1, 1):
        for j in range(3):
            x = s*(2.5+.29*j)
            g.box((x, -7.91, 2.95), (.21, .22, 3.92), 'porcelain', 0)
            g.box((x, -8.03, 2.96), (.054, .05, 3.7), 'honey' if j == 1 else 'gold', 0)
        ribbon(g, [(s*2.35, -7.88, 3.9), (s*2.95, -8.25, 4.55), (s*3.1, -8.32, 5.3)],
               .14, .14, 'gold', (0, 1, 0))
    g.box((0, -8.475, 4.57), (4.72, .23, .105), 'pearl', 0)
    return {'occlusion': {'distance': 1.4}}


def garden(g):
    """A conservatory with folded copper and jade petals around the graph tree."""
    n = (12, 12, 8)[g.lod]
    for i in range(n):
        a = TAU*i/n
        c, s = cos(a), sin(a)
        spine = [(9.81, 6), (9.67, 8.9), (8.85, 11.6), (7.68, 13.95),
                 (5.18, 17.45), (2.12, 19.62), (.38, 20.25)]
        def profile(h):
            return [((r+h)*c, (r+h)*s, z) for r, z in spine]
        ribbon(g, profile(0), [2.28, 1.66, 1.16, .8, .54, .33, .09], .23, 'porcelain', (-s, c, 0))
        ribbon(g, profile(.16), [.8, .52, .35, .29, .23, .14, .06], .18, 'gold', (-s, c, 0))
        ribbon(g, profile(.27), .085, .09, 'mint', (-s, c, 0))
        if g.lod < 2:
            for k in (-1, 1):
                g.beam((9.64*c, 9.64*s, 9), (8.64*cos(a+.23*k), 8.64*sin(a+.23*k), 6.85),
                       .12, 'gold', bevel=0)
    for r, z in [(9.76, 8), (9.13, 10.9), (4.32, 18.2)]:
        hoop(g, 0, 0, z, r, .13, 'gold', 36)
    return {}


def archive(g):
    """Double-height hanging gardens on the archive's stepped setbacks."""
    for k, (z, w, d) in enumerate([(7.44, 21.4, 17.4), (13.43, 17.4, 13.4), (19.45, 13.3, 9.3)]):
        for j in range(4):
            a = j*pi/2
            c, s = cos(a), sin(a)
            width, depth = (w, d) if j % 2 == 0 else (d, w)
            def pos(x, y, h):
                return (x*c-y*s, 1+y*c+x*s, h)
            for sign in (-1, 1):
                at = sign*width*.319
                g.box(pos(at, -depth/2, z), (width*.353, .97, .44), 'porcelain', .045, 1, angle=a)
                g.box(pos(at, -depth/2-.496, z), (width*.342, .04, .067), 'mint', 0, angle=a)
                count = (10, 6, 3)[g.lod]
                for i in range(count):
                    x = at+((i+.5)/count-.5)*width*.33
                    yy = -depth/2
                    h = g.rng.uniform(.36, 1.3)
                    r = width*.26/count
                    mats = ('fern', 'spruce', 'cherry', 'blossom') if (k+j) % 2 else ('fern', 'spruce')
                    finish = g.rng.choice(mats)
                    g.lathe(pos(x, yy, z+.1), [(r*.55, 0), (r, .32*h), (r*.77, .77*h), (0, h)],
                            finish, n=5, tint=g.rng.uniform(.59, 1))
                    if g.lod == 0 and i % 2:
                        g.lathe(pos(x, yy-.49, z+.36), [(0, -h*1.55), (.23, -h*.72), (.37, 0), (0, .34)],
                                'fern', n=5)
    return {'occlusion': {'distance': 1.3}}


def exchange(g):
    for sign, top in [(-1, 29), (1, 23)]:
        x = sign*8
        for side in (-1, 1):
            for depth in (-1, 1):
                a, b = x+side*3.21, depth*4.68
                path = [(a, b, 5.24), (a+side*.35, b, 9), (a+side*.37, b, top-3.6),
                        (a, b, top), (a-side*2.72, depth*2.24, top+1.25)]
                ribbon(g, path, [.44, .68, .74, .92, .12], .32, 'porcelain', (0, 1, 0))
                ribbon(g, [(px+side*.2, py, pz) for px, py, pz in path], .19, .12, 'aqua', (0, 1, 0))
        for z, w, m in [(top+.41, 7.5, 'gold'), (top+.62, 7.3, 'honey')]:
            g.box((x, 0, z), (w, 10.15, .16), m, .04, 1)
    for y in (-2.67, 2.67):
        for side in (-1, 1):
            path = [(x, y, 18+side*(1.59+1.14*sin(pi*(x+5)/10))) for x in range(-5, 6)]
            ribbon(g, path, .52, .35, 'porcelain', (0, 1, 0))
            ribbon(g, [(x, y*1.114, z) for x, y, z in path], .1, .14, 'aqua', (0, 1, 0))
    return {}


def terminal(g):
    # Four streamlined bay hoods. The pad, the doors and the cab remain clear.
    for x in (-9, -3, 3, 9):
        for anchor in (-2.58, 2.58):
            u = x+anchor
            spine = [(u, -6.86, 4.87), (u, -7.03, 5.8), (u, -7.72, 6.32),
                     (u, -8.77, 6.52), (u, -9.43, 6.54)]
            ribbon(g, spine, [.28, .28, .39, .39, .12], .33, 'gold', (1, 0, 0))
        g.box((x, -8.21, 6.78), (5.88, 2.6, .28), 'porcelain', .1, 2)
        g.box((x, -9.52, 6.74), (5.48, .06, .081), 'honey', 0)
        for i in range(3):
            g.box((x-1.81+i*.29, -9.57, 6.74), (.14, .07, .19), 'slate', 0)
    for i in range(4):
        g.box((8, 2, 14.56+i*.29), (5.95+.31*i, 6.85+.22*i, .13),
              'gold' if i < 3 else 'pearl', .03, 1)
    for i in range(8):
        g.box((1.8, -5.3+i*1.75, 7.48), (4.55, 1.65, .33), 'slate', 0)
        g.box((1.8, -5.3+i*1.75, 7.66), (4.33, 1.43, .04), 'cobalt', 0)
    return {}


def works(g):
    for x in (-7.5, 0, 7.5):
        for i in range(8):
            a = i*pi/4
            path = [(x+cos(a)*r, -5+sin(a)*r, z) for r, z in
                    [(2.6, 1.3), (2.51, 3.23), (2.16, 7.52), (2.86, 9.2)]]
            ribbon(g, path, [.6, .36, .26, .38], .24, 'porcelain', (-sin(a), cos(a), 0))
        for z, r, m in [(3.29, 2.64, 'gold'), (3.6, 2.6, 'aqua'), (9.21, 2.95, 'aqua')]:
            hoop(g, x, -5, z, r, .24, m, (24, 16, 10)[g.lod])
    return {}


def beacon(g):
    for i in range(8):
        a = i*pi/4
        path = [(r*cos(a), r*sin(a), z) for r, z in [(2.59, 1.3), (2.61, 2.43),
                                                     (2.08, 6.14), (3.12, 8.87)]]
        ribbon(g, path, [.41, .43, .21, .56], .29, 'porcelain', (-sin(a), cos(a), 0))
    for z, r, mat in [(8.74, 3.35, 'gold'), (8.97, 3.36, 'honey'), (11.24, 3.15, 'porcelain')]:
        hoop(g, 0, 0, z, r, .23, mat)
    return {}


def pavilions(g):
    """Low standing-seam roofs, skylights and brass cornices above the three galleries."""
    for i, x in enumerate([0, -43, 43]):
        y = -73
        light = ('aqua', 'mint', 'honey')[i]
        # Cover the original 12 m slab at 8.51 m, with all detail at roof level.
        g.box((x, y, 8.485), (12.27, 12.27, .16), 'slate', 0)
        for side in (-1, 1):
            for h, thickness, reach, mat in [(8.29, .26, 6.09, 'gold'), (8.42, .075, 6.14, light),
                                               (8.55, .14, 6.16, 'porcelain')]:
                g.box((x, y+side*reach, h), (2*reach+.12, .12, thickness), mat, 0)
                g.box((x+side*reach, y, h), (.12, 2*reach-.12, thickness), mat, 0)
            for k in (-4, 0, 4):
                g.box((x+k, y+side*6.02, 6.09), (.2, .19, 4.12), 'porcelain', 0)
                g.box((x+side*6.02, y+k, 6.09), (.19, .2, 4.12), 'porcelain', 0)
            for h, depth, mat in [(4.17, .24, 'gold'), (4.28, .056, light)]:
                g.box((x, y+side*6.1, h), (12.28, .13, depth), mat, 0)
                g.box((x+side*6.1, y, h), (.13, 12.07, depth), mat, 0)
            if g.lod != 2:
                for k in range(-5, 6):
                    g.box((x+k, y+side*4.8, 8.59), (.065, 2.4, .061), 'steel', 0)
        g.box((x, y, 8.59), (9.1, 7.24, .12), 'steel', 0)
        for k in range(-3, 4):
            offset = 1.26*k
            for side in (-1, 1):
                g.box((x+offset, y+side*1.77, 8.66), (1.14, 3.34, .075), 'spruce' if i == 1 else 'slate', 0)
            g.box((x+offset, y, 8.71), (1.13, .12, .09), light, 0)
        for side in (-1, 1):
            g.box((x+side*4.56, y, 8.64), (.17, 7.35, .14), 'gold', 0)
    return {}


def desk_objects(g):
    """Keep the sill clear. Both props sit on the 1.15 m worktop behind the resident."""
    # A ribbed copper planter with two whorls of folded, pointed leaves.
    n = 12 if g.lod == 0 else 8
    pot = (-.69, 1.306, 1.15)
    g.lathe(pot, [(.075, 0), (.103, .144), (.11, .144), (.11, .17), (0, .17)], 'coral', n=n)
    g.lathe(pot, [(.102, .128), (.104, .143)], 'gold', n=n)
    for i in range(10 if g.lod == 0 else 6):
        a = i * 2.4
        x, y = cos(a), sin(a)
        height, reach = (.17, .157) if i % 2 else (.29, .094)
        def leaf(d, w, h):
            return (d*x-y*w, d*y+x*w, .15+h*height)
        base, tip = leaf(.014, 0, 0), leaf(reach, 0, 1)
        mid = leaf(reach*.44, 0, .75)
        left, right = (leaf(reach*.61, w, .64) for w in (-.044, .044))
        g.add([base, left, mid, right, tip], [(0, 1, 2), (0, 2, 3), (2, 1, 4), (2, 4, 3),
              (0, 3, 4), (0, 4, 1)], 'fern' if i % 3 else 'spruce', at=pot, tint=.85+.08*(i % 4))

    # An enamel espresso cup with a fine rim, coffee and a loop handle.
    cup = (.19, 1.289, 1.15)
    g.lathe(cup, [(.043, 0), (.065, .038), (.068, .113), (.058, .113), (.058, .098)], 'porcelain', n=n)
    g.lathe(cup, [(.067, .096), (.069, .105)], 'gold', n=n)
    g.lathe(cup, [(.059, .099), (0, .099)], 'teak', n=n, tint=.23)
    if g.lod == 0:
        for i in range(6):
            def at(k):
                return (.251+.046*sin(k*pi/6), 1.289, 1.213+.035*cos(k*pi/6))
            g.pipe(at(i), at(i+1), .009, 'porcelain', n=5)


def studio(g):
    """Open-front, 2 x 3 m studio. Fitted to the room axes, separate from the robot."""
    g.box((0, .85, .205), (2.015, 1.72, .21), 'teak', 0)
    g.box((0, .85, 2.87), (2.015, 1.72, .28), 'porcelain', 0)
    g.box((0, 1.67, 1.5), (2.015, .075, 3), 'steel', 0)
    for s in (-1, 1):
        g.box((s*.986, .85, 1.5), (.04, 1.72, 3), 'steel', 0)
        g.box((s*.938, .871, 2.34), (.058, 1.56, .14), 'teak', 0)
        g.box((s*.926, 1.491, 1.4), (.04, .06, 1.79), 'pearl', 0)
        g.box((s*.913, .73, .39), (.055, 1.53, .05), 'aqua', 0)
    g.box((0, .76, 2.699), (1.24, .59, .079), 'pearl', .03, 1)
    g.box((0, 1.406, .69), (1.78, .39, .82), 'slate', .04, 1)
    g.box((0, 1.397, 1.11), (1.84, .45, .08), 'teak', .025, 1)
    for i in range(4):
        g.box((0, 1.196, .49+i*.163), (1.69, .043, .033), 'gold', 0)
    g.box((-.25, 1.52, 1.78), (1.18, .11, .81), 'slate', .04, 1)
    g.box((-.25, 1.45, 1.78), (1.06, .041, .668), 'display', 0)
    g.box((.58, 1.44, 1.72), (.37, .27, 1.13), 'slate', .02, 1)
    for i in range(5):
        g.box((.56, 1.295, 1.37+i*.16), (.23, .03, .057), 'honey' if i < 2 else 'aqua', 0)
    if g.lod < 2:
        desk_objects(g)
        # A floating library, brass spine labels and inset drawer handles.
        g.box((-.101, 1.5, 2.307), (1.58, .254, .039), 'gold', 0)
        for i in range(9):
            g.box((-.78+i*.17, 1.517, 2.46), (.119, .21, .265), ('teak', 'coral', 'gold', 'porcelain')[i % 4], 0)
            if g.lod == 0:
                g.box((-.78+i*.17, 1.406, 2.522), (.084, .014, .029), 'porcelain' if i % 4 != 3 else 'steel', 0)
        for i in range(3):
            for side in (-1, 1):
                g.box((side*.565, 1.189, .569+i*.163), (.21, .047, .026), 'porcelain', 0)
        for s in (-1, 1):
            for i in range(4):
                g.box((s*.958, .39+i*.29, 1.49), (.04, .08, 1.51), 'slate', 0)
    return {'occlusion': {'distance': .62, 'floor': .23}}
