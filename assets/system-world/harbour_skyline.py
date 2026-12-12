"""Bay-side skyline beyond the visitor's island. All elevations are in metres."""
from math import cos, pi, sin
from random import Random

from harbour_architecture import hoop, ribbon


def headland(g, x, y, radius, height, seed):
    rng = Random(seed)
    # A weathered ridgeline. Offset the summit, cut radial gullies and vary the
    # height continuously across several scales, including the distant LOD.
    n, rows = [(42, 13), (31, 10), (19, 7)][g.lod]
    phase = rng.random()*5
    def point(a, t):
        scallop = .91+.08*sin(4*a+phase)+.08*cos(7*a-1)+.032*sin(15*a)
        u = t*scallop*cos(a)-.19*(1-t)
        v = t*scallop*sin(a)+.11*(1-t)
        crest = .79 + .17*cos(8*u+3*v+phase) + .08*sin(11*v-3*u)
        erosion = .6*abs(sin(5*a+2*t)) + .29*abs(sin(17*a+4*t)) + .11*abs(cos(29*a-2*t))
        h = height*(1-t**1.67)*crest*(1-erosion*t*(1-t)*.65)
        h += height*.037*(sin(u*44)+sin(31*v-12*u))*min(1, t*9)
        return (x+radius*u, y+radius*.8*v, h-4)
    for k in range(rows):
        for i in range(n):
            t, t1, a, b = 1-k/rows, 1-(k+1)/rows, 2*pi*i/n, 2*pi*(i+1)/n
            p, q, r, s = point(a, t), point(b, t), point(b, t1), point(a, t1)
            g.add([p, q, r, s] if t1 else [p, q, r], [(0, 1, 2), (0, 2, 3)] if t1 else [(0, 1, 2)],
                  'coast', tint=.56+.36*t+.08*rng.random())


def crossing(g):
    """Twin inclined pylons on the west approach, two cable fans per pylon."""
    # The span runs from the peninsula's western quay out to the headland.
    def at(x, y, z):
        return (-144-x*.88-y*.475, 169-x*.475+y*.88, z)
    for y, z, width, depth, finish in [(0, 10, 10, 2, 'steel'), (0, 11.15, 9.9, .4, 'slate'),
                                        (-4.98, 11.75, .32, 1, 'pearl'), (4.98, 11.75, .32, 1, 'pearl')]:
        g.beam(at(0, y, z), at(324, y, z), width, finish, depth, bevel=0)
    # A curved descent onto the quay, with a solid abutment at either end.
    for side in (-1, 1):
        path = [at(-k*5, side*4.92, 11.74-12.65*(k/9)**1.5) for k in range(10)]
        ribbon(g, path, .37, .88, 'pearl', (-.475, .88, 0))
    path = [at(-k*5, 0, 10.36-12.65*(k/9)**1.5) for k in range(10)]
    ribbon(g, path, 10, 2.27, 'steel', (-.475, .88, 0))
    for x in (-19, 0, 41, 98, 226, 283, 315):
        g.cyl(at(x, 0, 1.5 if x >= 0 else .5), 3.2, 16 if x >= 0 else 13, 'steel', top=2.5, n=8)
        g.cyl(at(x, 0, -.5), 4.65, 5.8, 'slate', n=8)
    for x in (98, 226):
        for side in (-1, 1):
            path = [at(x, side*y, z) for y, z in [(2, 2), (6.6, 11), (4.4, 33), (.33, 54)]]
            ribbon(g, path, [3.8, 3, 2.5, 1.4], 2.25, 'porcelain', (.88, .475, 0))
            ribbon(g, [(u, v+side*1.05, z) for u, v, z in path], .39, .58, 'honey', (.88, .475, 0))
        g.cyl(at(x, 0, 54.45), .85, 1.24, 'honey', n=6)
        for side in (-1, 1):
            count = (13, 9, 6)[g.lod]
            for k in range(count):
                f = (k+1)/count
                g.pipe(at(x, -4.7+4.4*f, 25+27*f), at(x+side*(7+56*f), -4.88, 11.6),
                       .154, 'porcelain', n=4)


def city_block(g, x, y, width, h, style, rng):
    n = (14, 10, 7)[g.lod]
    facade = rng.choice(['cobalt', 'lagoon', 'indigo'])
    accent = rng.choice(['mint', 'honey', 'aqua', 'pearl'])
    if style == 0:
        g.cyl((x, y, h/2), width*.54, h, facade, top=width*.42, n=n)
        g.cyl((x, y, h+1), width*.45, 2, 'porcelain', top=width*.29, n=n)
        for z in (.23, .7, .97):
            hoop(g, x, y, h*z, width*(.55-.12*z), .48, accent, n)
    elif style == 1:
        for i, size in enumerate([1, .84, .64, .48]):
            g.box((x, y, (.125+i*.25)*h), (width*size, width*.76*size, .25*h), facade, 0)
            g.box((x, y, (.25+i*.25)*h), (width*size+.36, width*.76*size+.26, .87), 'gold', 0)
            if i == 3:
                g.box((x, y, h+.65), (width*.46, width*.35, .63), accent, 0)
        g.cyl((x, y, h+3), .66, 6, 'steel', top=.2, n=5)
    else:
        g.box((x, y, h/2), (width, width*.78, h), facade, 0)
        g.box((x, y, h+.35), (width*1.04, width*.82, .67), 'steel', 0)
        g.box((x, y, h+1.5), (width*.72, width*.52, 1.95), 'slate', 0)
        g.box((x, y-width*.394, h*.74), (width+.06, .16, .37), accent, 0)
        if h > 25:
            for side in (-1, 1):
                g.box((x+side*width*.38, y-width*.41, h*.52), (1.1, 1, h*1.04), 'porcelain', 0)


def estuary(g):
    # Both quays meet the feet of the seeded skyline. They sit just below the tower podiums.
    for y, span, length in [(188, 284, 128), (298, 586, 92)]:
        g.box((0, y, -3.64), (span, length, 2.18), 'slate', 0)
        g.box((0, y-length/2, -2.04), (span, 1.16, 1.3), 'steel', 0)
        g.box((0, y-length/2-.6, -1.73), (span, .19, .23), 'honey', 0)
    for i in range(-10, 11):
        rng = Random(5231+i)
        # A low promenade runs east-west in front of the first row.
        x = i*13.4
        g.box((x, 126.5, -.43), (12.95, 4.1, 4.65), 'steel', 0)
        g.box((x, 124.42, 1.1), (12.1, .17, .84), 'cobalt', 0)
        g.box((x, 126.5, 2), (13.22, 4.84, .31), 'porcelain', 0)
        if g.lod != 2:
            for j in range(3):
                g.cyl((x-4+j*4, 126, 3.27), 1.62, 2.61, rng.choice(['spruce', 'fern']), top=.62, n=5)
    for i in range(-15, 16):
        rng = Random(318+i)
        x = i*18.6
        city_block(g, x, 330, rng.uniform(13, 19), rng.uniform(16, 74), rng.randrange(3), rng)
        if abs(i) >= 9:
            city_block(g, x, 262.5, 15, rng.uniform(10, 27), 2, rng)
    for i in range(-5, 6):
        x = i * 23
        # The lower city fills the channel between the towers with a promenade
        # of warm roof lines and shorter glass rotundas.
        for j in range(3):
            y = 157 + 29*j
            rng = Random(621+i*8+j)
            city_block(g, x+rng.uniform(-2, 2), y, rng.uniform(8, 12), rng.uniform(5, 17), rng.randrange(3), rng)
        g.box((x, 229, -.52), (2, 36, 4.3), 'steel', 0)
    for i, x in enumerate([-226, -177, -124, -66, -22, 38, 101, 153, 215]):
        rng = Random(712+i)
        city_block(g, x, 295 if i % 2 else 302, 21, [76, 59, 98, 65, 82, 106, 67, 55, 88][i], i % 2, rng)
    return {'occlusion': {'distance': 9, 'samples': (12, 9, 6)}}


def strait(g):
    crossing(g)
    for i, (x, y, r, h) in enumerate([(-448, 9, 112, 42), (-388, 95, 74, 25),
                                      (-460, 190, 133, 68), (-331, 338, 162, 72),
                                      (-115, 545, 212, 75), (104, 498, 149, 70),
                                      (312, 397, 143, 99), (417, 216, 92, 63),
                                      (520, 50, 131, 98), (391, -73, 63, 24)]):
        headland(g, x, y, r, h, i+781)
    return {'occlusion': {'distance': 15, 'samples': (12, 9, 6)}}
