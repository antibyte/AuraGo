"""The twelve humans of the low-poly pack; skeleton and clips live in characters.py (MIT).

Every character is its own design on the shared anatomy (anatomy.py, heads.py,
wardrobe.py): own build, face, hair, skin tone, outfit and silhouette.
"""
from math import sin, cos, pi, tau, radians
from mathutils import Vector, Matrix

from geometry import Mesh
from characters import humanoid_bones
from solids import Solid, tone, box, lathe, tube, extrude
from anatomy import Person, rigid, blend, vertical, emit, interp
from heads import Head, mix_hex, HEAD_ANGLES
import wardrobe as w

SKIN = {'porcelain': '#efc6a8', 'fair': '#dfa882', 'tan': '#c58b63', 'olive': '#b17e53',
        'brown': '#94603f', 'deep': '#6e452f'}
CHEST = {'chest': 1}


def face(person, iris='#4a3526', brow='#3a2519', hair=None, hair_paint=None, under=False, **options):
    head = Head(person, iris=iris, brow=brow, lips=options.pop('lips', None))
    head.skull()
    head.face(**options)
    if hair:
        head.hair(hair, hair_paint, under=under)
    return head


def freckles(head, paint):
    for x, y in ((.030, 1.648), (.044, 1.643), (.038, 1.634), (.056, 1.650), (.012, 1.650)):
        for s in (-1, 1):
            head.decal([(s * x - .0028, y), (s * x, y - .0028), (s * x + .0028, y), (s * x, y + .0028)], .0022, paint)


def shirt_front(person, paint, top=34, bottom=1.09, off=.0045):
    person.torso_surf.patch(person.g, [(bottom, -8, 8), (1.20, -11, 11), (1.37, -17, 17),
                                       (1.445, -28, 28), (1.492, -top, top)], paint, off=off)


def lapels(person, paint, low=1.19, wide=40, off=.0095):
    surf = person.torso_surf
    for s in (-1, 1):
        def span(y, a, b):
            return (y, a, b) if s > 0 else (y, -b, -a)
        surf.patch(person.g, [span(low, 8, 11), span(low + .11, 11, 26), span(1.405, 16, wide),
                              span(1.428, 18, wide - 12), span(1.468, 25, 42)], paint, off=off)


def zipper(person, y0, y1, paint='#c3cbd0', off=.008):
    person.torso_surf.strap(person.g, [(y0, 0), (y1, 0)], .010, paint, off=off)
    person.torso_surf.disc(person.g, y1, 0, .009, paint, off=off + .004, sides=4, squash=1.6)


def wrench(g, surf, v, a, paint='#b9c3c8'):
    n = surf.normal(v, a)
    at = surf.point(v, a) + n * .018
    outline = [(-.011, -.085), (.011, -.085), (.011, .045), (.028, .060), (.027, .095), (.012, .100),
               (.010, .074), (-.010, .074), (-.012, .100), (-.027, .095), (-.028, .060), (-.011, .045)]
    part = extrude(outline, -.006, .006, paint, axis='Z', material=1).transform(w.facing(n), at)
    rigid(g, part, surf.weights(v, a))


# -- civilians ------------------------------------------------------------------------

def civilian_a(g):
    """Man: open rust jacket over a cream tee, jeans, sneakers, swept side parting."""
    p = Person(g, skin=SKIN['fair'])
    jacket, rib, tee, jeans = '#bd4f38', '#333b44', '#eadfc6', '#41628a'
    torso = p.torso(jacket, hem=(.985, .012), sleeve='long', cuff=rib, lining='#5d3128')
    p.pants(lambda y, a: tone(jeans, 1.07) if .5 < y < .9 and (a < 50 or a > 310) else jeans,
            hem_y=.092, waist='#2b2f36', cuff=tone(jeans, .82))
    p.neck()
    torso.patch(g, [(1.000, -8, 8), (1.20, -11, 11), (1.37, -17, 17), (1.445, -28, 28), (1.492, -34, 34)],
                tee, off=.0045)
    for s in (-1, 1):
        torso.strap(g, [(1.005, s * 10), (1.20, s * 13.5), (1.37, s * 20), (1.455, s * 33)], .022,
                    tone(jacket, 1.18), off=.009)
        torso.strap(g, [(1.075, s * 34), (1.150, s * 54)], .016, tone(jacket, .72), off=.011)
        torso.strap(g, [(1.338, s * 21), (1.352, s * 62), (1.356, s * 100)], .010, tone(jacket, .78), off=.007)
    torso.band(g, .985, 1.020, rib, off=.008)
    torso.disc(g, 1.445, 0, .0085, '#cfa45a', off=.010)
    p.collar(jacket, opening=36, tip=1.428, under='#5d3128')
    for side in 'RL':
        p.legs[side].patch(g, [(.845, 30, 96), (.875, 30, 100)], tone(jeans, .82), off=.005)
    p.hands()
    p.shoes('sneaker', '#e7e2d6', '#f2efe6', '#bd4f38')
    face(p, hair='sidepart', hair_paint='#62402a')
    p.sockets()


def civilian_b(g):
    """Woman: belted mustard trench coat, white blouse, navy trousers, long ponytail, shoulder bag."""
    p = Person(g, female=True, skin=SKIN['brown'])
    coat, blouse, navy, plum = '#d39b36', '#f1ece0', '#2e3a56', '#7d3346'
    torso = p.torso(coat, sleeve='long', cuff=tone(coat, .78), grow=.006)
    p.pants(navy, width=.95, hem_y=.098, waist=tone(coat, .7))
    p.neck()
    shirt_front(p, blouse, off=.0045)
    lapels(p, tone(coat, 1.12), low=1.21, wide=44)
    w.skirt(p, coat, hem=.62, opening=9, flare=.022, top=1.135, lining='#8e6426', back_vent=.4)
    torso.band(g, 1.100, 1.150, '#6d4a26', off=.014)
    w.mounted(g, torso, 1.125, 12, (.040, .048, .016), '#e2c47a', off=.012)
    for s in (-1, 1):
        for y in (1.190, 1.265):
            w.button(p, torso, y, s * 24, '#5b3d22', radius=.012, off=.012)
    torso.strap(g, [(1.118, 14), (1.070, 26), (.990, 32)], .030, '#6d4a26', off=.022)
    p.collar(coat, opening=44, tip=1.430, under=tone(coat, .75))
    p.hands()
    p.shoes('shoe', '#7a4530', '#3a2a22', '#d9b36a')
    w.shoulder_bag(p, plum, strap=tone(plum, .85), side=-1, y=.985)
    head = face(p, iris='#3d2618', brow='#1f1715', hair='ponytail', hair_paint='#2a1f22', lips='#8e3f45')
    for s in (-1, 1):
        rigid(g, lathe([(0, -.010), (.010, 0), (0, .010)], 6, '#e2c47a', axis='Y',
                       center=(s * .093, 1.612, -.004), material=1), {'head': 1})
    p.sockets()


# -- mechanics ------------------------------------------------------------------------

def mechanic_a(g):
    """Burly man: blue bib overall over a grey tee, tool belt, work gloves, cap turned back, full beard."""
    p = Person(g, skin=SKIN['deep'], bulk=1.10, belly=.012)
    denim, tee, leather, orange = '#356a92', '#cfc8ba', '#8a5730', '#d8662c'
    torso = p.torso(tee, sleeve='short', cuff=tone(tee, .86), tuck=True)
    p.pants(denim, width=1.10, boot='#8d6236', boot_top=.25, boot_grow=.013, waist=denim)
    p.neck()
    torso.patch(g, [(1.090, -62, 62), (1.19, -56, 56), (1.285, -34, 34), (1.375, -32, 32)], denim, off=.009)
    torso.patch(g, [(1.090, 62, 298), (1.19, 130, 230)], denim, off=.009)
    w.pocket(p, torso, 1.235, -17, 17, .070, tone(denim, .88), off=.016)
    for s in (-1, 1):
        torso.strap(g, [(1.360, s * 27), (1.430, s * 34), (1.484, s * 66), (1.488, s * 110), (1.40, s * 150),
                        (1.28, s * 163), (1.17, s * 170)], .032, denim, off=.012)
        torso.disc(g, 1.352, s * 25, .014, '#e1b64f', off=.020, material=1)
    w.belt(p, leather, buckle='#b9c3c8', y=1.040, height=.050, off=.016)
    w.pouch(g, p.hips, 1.000, 62, (.085, .125, .060), tone(leather, 1.08), off=.012)
    w.pouch(g, p.hips, 1.010, 118, (.070, .095, .050), tone(leather, .9), off=.012)
    w.pouch(g, p.hips, 1.000, 236, (.095, .120, .055), leather, off=.012)
    wrench(g, p.hips, .990, -62)
    for x, paint in ((-.018, '#e2b23e'), (.018, '#c9472f')):
        n = p.hips.normal(1.0, 62)
        base = p.hips.point(1.06, 62) + n * .050 + Vector((0, 0, x))
        rigid(g, tube([base, base + Vector((.006, .060, 0))], [.012, .012], paint, sides=6), {'pelvis': 1})
    p.collar(tee, opening=4, top=1.508, tip=1.474, under=tone(tee, .85))
    for side in 'RL':
        p.legs[side].patch(g, [(.585, 52, 128), (.720, 52, 128)], tone(denim, .84), off=.008)
    p.hands('#4a4640')
    for side in 'RL':
        p.arms[side].band(g, .938, .975, '#c79a4a', off=.008)
    p.shoes('heavy', '#8d6236', '#3b342c', '#c79a4a')
    head = face(p, iris='#2d1d12', brow='#171110', hair='buzz', hair_paint='#1d1715', under=False,
                lips='#7c3f39')
    head.beard('#201918', 'short')
    head.moustache('#201918', droop=.012)
    w.ball_cap(head, orange, front=tone(orange, .8), turned=True)
    p.sockets()


def mechanic_b(g):
    """Woman: orange overall tied at the waist, grey tank top, long gloves, goggles, bandana, bun."""
    p = Person(g, female=True, skin=SKIN['porcelain'])
    suit, tank, glove, teal = '#d5772b', '#5d6b73', '#6e4327', '#2f8f88'
    torso = p.torso(tank, sleeve='bare', tuck=True)
    p.pants(suit, width=1.12, flare=.06, boot='#4a3a30', boot_top=.24, boot_grow=.012, waist=suit)
    p.neck()
    torso.patch(g, [(1.405, -7, 7), (1.428, -22, 22), (1.458, -36, 36), (1.490, -46, 46)], p.skin, off=.0035)
    for s in (-1, 1):
        torso.strap(g, [(1.402, s * 6), (1.428, s * 24), (1.460, s * 39), (1.492, s * 74), (1.486, s * 120), (1.40, s * 148)],
                    .024, tank, off=.008)
    # sleeves of the overall knotted around the waist
    p.hips.band(g, 1.045, 1.110, tone(suit, .9), off=.020)
    front = p.hips.point(1.070, 0).z
    weights = {'pelvis': 1}
    rigid(g, lathe([(0, -.032), (.036, -.020), (.042, .008), (.026, .032), (0, .036)], 8, tone(suit, .82),
                   center=(0, 1.072, front + .026)).jitter(.06, 3), weights)
    for s in (-1, 1):
        rigid(g, tube([(s * .020, 1.062, front + .030), (s * .052, .985, front + .040), (s * .070, .905, front + .030)],
                      [.028, .030, .022], tone(suit, 1.06), sides=6, smooth=3, flat=.55),
              blend(('pelvis', .75), ('thigh_R' if s > 0 else 'thigh_L', .25)))
    w.pouch(g, p.hips, .985, 100, (.075, .110, .050), glove, off=.010)
    wrench(g, p.hips, .985, -48)
    for side, s in (('R', 1), ('L', -1)):
        p.legs[side].patch(g, [(.66, 55, 125), (.79, 55, 125)], tone(suit, .86), off=.008)
    p.hands(glove)
    for side in 'RL':
        p.arms[side].band(g, .945, 1.070, glove, off=.006)
        p.arms[side].band(g, 1.064, 1.086, tone(glove, 1.3), off=.010)
    p.shoes('heavy', '#4a3a30', '#2c2723', '#b98a4a')
    head = face(p, iris='#3f7a55', brow='#8a4320', lips='#c4625c')
    freckles(head, '#c98563')
    head.hair('bun', '#b0522a')
    head.shell(lambda a: interp([(0, 1.742), (60, 1.732), (90, 1.718), (180, 1.690)], abs(a)),
               lambda a, t: .033 if t > 0 else .026, teal, top=1.772, rows=3, jitter=.03, sink=-.006)
    w.goggles(head, y=1.752, frame='#3d4248', glass='#3f8fa5')
    p.sockets()


# -- pilots ---------------------------------------------------------------------------

def pilot_a(g):
    """Man: brown bomber jacket with shearling collar, khaki trousers, tall boots, headset."""
    p = Person(g, skin=SKIN['olive'])
    leather, fleece, khaki, rib = '#74452a', '#ead9b4', '#747150', '#3b2c24'
    torso = p.torso(leather, hem=(1.000, .006), sleeve='long', cuff=rib, grow=.008)
    p.pants(khaki, width=1.02, boot='#43291b', boot_top=.36, boot_grow=.012, waist='#3b3a2a')
    p.neck()
    torso.band(g, 1.000, 1.055, rib, off=.012)
    zipper(p, 1.052, 1.415, off=.009)
    for s in (-1, 1):
        w.pocket(p, torso, 1.105, s * 44 - 14, s * 44 + 14, .080, tone(leather, 1.10), tone(leather, .8), off=.010)
        torso.strap(g, [(1.355, s * 4), (1.372, s * 46), (1.372, s * 96)], .011, tone(leather, .74), off=.009)
    torso.disc(g, 1.325, 34, .026, '#d8b24a', off=.014, sides=8)
    torso.disc(g, 1.325, 34, .013, '#2f4a6e', off=.020, sides=8)
    # shearling collar: a thick roll on the shoulders
    for s in (-1, 1):
        pts = [torso.at(y, s * a, o) for y, a, o in ((1.380, 6, .022), (1.450, 34, .026), (1.482, 72, .024),
                                                     (1.490, 120, .022), (1.490, 180, .022))]
        rigid(g, tube(pts, [.013, .034, .033, .030, .028], fleece, sides=7, smooth=3, flat=.62).jitter(.05, 9),
              blend(('chest', .75), ('neck', .25)))
    for side in 'RL':
        p.arms[side].band(g, 1.285, 1.325, '#a8402f', off=.007)
        p.legs[side].patch(g, [(.660, 62, 120), (.775, 62, 120)], tone(khaki, .9), off=.011)
        p.legs[side].patch(g, [(.755, 58, 124), (.790, 58, 124)], tone(khaki, .78), off=.016)
    p.hands()
    p.shoes('boot', '#43291b', '#241a15', '#43291b')
    head = face(p, iris='#31200f', brow='#251a12', hair='quiff', hair_paint='#33241c', lips='#8c4d40')
    w.headset(head)
    p.sockets()


def pilot_b(g):
    """Woman: navy airline uniform with gold stripes, tie, peaked cap, low bun."""
    p = Person(g, female=True, skin=SKIN['tan'])
    navy, shirt, gold, tie = '#253556', '#eef0ea', '#dbb04a', '#7c2f3a'
    torso = p.torso(navy, hem=(1.000, .004), sleeve='long', grow=.006, lining='#141d31')
    p.pants(tone(navy, .88), width=.96, waist='#141b2c')
    p.neck()
    shirt_front(p, shirt, bottom=1.21)
    torso.patch(g, [(1.215, -1, 1), (1.33, -5.5, 5.5), (1.455, -3.5, 3.5)], tie, off=.0095)
    torso.disc(g, 1.462, 0, .012, tie, off=.012, sides=4)
    lapels(p, tone(navy, 1.28), low=1.19, wide=38, off=.012)
    for y in (1.150, 1.070):
        w.button(p, torso, y, 7, gold, radius=.012)
    for s in (-1, 1):
        torso.strap(g, [(1.090, s * 36), (1.092, s * 66)], .016, tone(navy, 1.3), off=.010)
        for a in (70, 84, 98):
            torso.strap(g, [(1.466, s * (a - 3)), (1.478, s * (a + 3))], .011, gold, off=.020)
        torso.strap(g, [(1.466, s * 62), (1.482, s * 106)], .050, '#161f35', off=.012)
    # wings badge
    for s in (-1, 1):
        torso.patch(g, [(1.352, -34 + s * 1, -33 + s * 1), (1.364, -34 + min(0, s * 12), -34 + max(0, s * 12))],
                    gold, off=.013)
    torso.disc(g, 1.358, -34, .012, gold, off=.017, sides=8)
    p.collar(shirt, opening=18, top=1.515, tip=1.462, under='#c9ccc6')
    for side in 'RL':
        for y in (.972, .995, 1.018):
            p.arms[side].band(g, y, y + .012, gold, off=.006)
    p.hands()
    p.shoes('shoe', '#20242e', '#14161c', '#3a4050')
    head = face(p, iris='#3a2414', brow='#1c1414', lips='#a4474a')
    head.hair('bun', '#241b1e', under=True)
    w.peaked_cap(head, navy, '#161f35', '#11141c', badge=gold, height=.048, spread=.010)
    for s in (-1, 1):
        rigid(g, lathe([(0, -.007), (.008, 0), (0, .007)], 6, gold, center=(s * .092, 1.612, -.004), material=1),
              {'head': 1})
    p.sockets()


# -- explorers ------------------------------------------------------------------------

def explorer_a(g):
    """Man: fedora, red neckerchief, khaki pocket vest, rolled sleeves, backpack with bedroll."""
    p = Person(g, skin=SKIN['tan'], bulk=1.03)
    shirt, vest, trousers, boot, red = '#5e7a4c', '#b69355', '#6e4e34', '#4a2e1d', '#c2462f'
    torso = p.torso(shirt, sleeve='rolled', cuff=tone(shirt, 1.18), tuck=True)
    p.pants(trousers, width=1.05, boot=boot, boot_top=.40, boot_grow=.012, cuff=tone(boot, 1.5),
            waist=trousers)
    p.neck()
    w.vest(p, vest, opening=20, bottom=1.075)
    for s in (-1, 1):
        w.pocket(p, torso, 1.115, s * 46 - 16, s * 46 + 16, .072, tone(vest, .9), off=.017)
        w.pocket(p, torso, 1.300, s * 34 - 11, s * 34 + 11, .050, tone(vest, .9), flap=False, off=.017)
    w.belt(p, '#3f2a1c', y=1.052, height=.046, off=.012)
    w.pouch(g, p.hips, .995, 108, (.085, .105, .052), '#8a5d34', off=.008)
    w.mounted(g, p.hips, .965, 248, (.040, .165, .030), '#4a2e1d', off=.012)
    w.mounted(g, p.hips, 1.065, 248, (.028, .065, .026), '#c9a25a', off=.012)
    w.scarf(p, red)
    w.backpack(p, '#8c6b3d', '#a98550', roll='#35766e', width=.30, height=.33, depth=.135, y=1.275)
    for side in 'RL':
        p.legs[side].patch(g, [(.665, 62, 122), (.775, 62, 122)], tone(trousers, 1.15), off=.010)
    p.hands()
    p.shoes('boot', boot, '#241a12', boot)
    head = face(p, iris='#3a5a68', brow='#4a2f1c', hair='crew', hair_paint='#6d4527', under=True,
                lips='#9c5446')
    head.beard('#6d4527', 'full')
    head.moustache('#62391f', droop=.010, size=1.1)
    w.brim_hat(head, '#7c5433', '#3f2a1c', brim=.190, crown=.098, y=1.743, tilt=-.10, feather='#c2462f')
    p.sockets()


def explorer_b(g):
    """Woman: shorts, tall socks and hiking boots, teal shirt, binoculars, rope pack, long braid."""
    p = Person(g, female=True, skin=SKIN['deep'])
    shirt, shorts, sock, boot, mustard, rust = '#2f837a', '#c3a36c', '#e2b34a', '#6a452c', '#e0a43a', '#b4533a'
    torso = p.torso(shirt, sleeve='short', cuff=tone(shirt, 1.2), tuck=True)
    p.pants(shorts, width=1.08, short=.75, boot=sock, boot_top=.36, boot_grow=.006, cuff=tone(sock, .82),
            waist=shorts)
    p.neck()
    torso.strap(g, [(1.095, 0), (1.445, 0)], .024, tone(shirt, 1.2), off=.006)
    for y in (1.16, 1.26, 1.345):
        w.button(p, torso, y, 0, '#e9dcbd', radius=.008, off=.010)
    for s in (-1, 1):
        w.pocket(p, torso, 1.262, s * 36 - 13, s * 36 + 13, .050, tone(shirt, .92), off=.012)
    for side in 'RL':
        leg = p.legs[side]
        leg.band(g, .705, .752, tone(shorts, 1.14), off=.012)
        w.pocket(p, leg, .775, 56, 126, .082, tone(shorts, .9), off=.009)
    w.belt(p, '#5a3a24', y=1.050, height=.042, off=.010)
    w.pouch(g, p.hips, .998, 250, (.070, .095, .045), '#8a5d34', off=.006)
    p.collar(shirt, opening=30, top=1.515, tip=1.446, under=tone(shirt, .75))
    w.scarf(p, mustard, tail=False)
    w.backpack(p, rust, tone(rust, .82), width=.255, height=.30, depth=.125, y=1.270, strap='#4a3022')
    for k in range(2):
        coil = [Vector((.070 * cos(a), 1.265 + .082 * sin(a), 0)) for a in (tau * i / 12 for i in range(12))]
        z = p.torso_surf.point(1.27, 180).z - .140 - .017 * k
        rigid(g, tube([c + Vector((.016 * k - .008, .006 * k, z)) for c in coil], .0125, '#d8c08a', sides=4,
                      closed=True), CHEST)
    # binoculars on a neck strap
    z = torso.point(1.245, 0).z + .035
    for s in (-1, 1):
        rigid(g, lathe([(0, -.050), (.029, -.048), (.029, -.006), (.023, .000), (.026, .030), (0, .032)], 7,
                       ['#2e3438', '#3d454b', '#2e3438', '#3d454b', '#6fb0bd'], center=(s * .032, 1.232, z),
                       material=1), CHEST)
        rigid(g, tube([(s * .032, 1.280, z), torso.at(1.385, s * 16, .012), torso.at(1.468, s * 34, .012),
                       torso.at(1.492, s * 80, .008)], .0065, '#3a2a1e', sides=4, smooth=2, flat=.6), CHEST)
    rigid(g, box((0, 1.232, z), (.028, .030, .022), '#2e3438', .006), CHEST)
    p.hands()
    p.arms['L'].band(g, .945, .975, '#c0392b', off=.006)
    p.shoes('boot', boot, '#2f2218', boot)
    head = face(p, iris='#2b180c', brow='#140f10', lips='#8a3f42')
    head.hair('braid', '#1b1416')
    head.shell(lambda a: interp([(0, 1.745), (60, 1.734), (90, 1.708), (180, 1.672)], abs(a)),
               lambda a, t: .027 if t > 0 else .020, mustard, top=1.775, rows=3, jitter=.04, sink=-.006)
    rigid(g, tube([(.050, 1.742, -.122), (.085, 1.690, -.150), (.092, 1.625, -.150)], [.022, .018, .004], mustard,
                  sides=5, smooth=3, flat=.35), {'head': 1})
    p.sockets()


# -- security --------------------------------------------------------------------------

def radio(g, person, a, y=1.335, side=1):
    surf = person.torso_surf
    center, n = w.mounted(g, surf, y, a, (.052, .095, .036), '#1f262b', off=.014, weights=CHEST)
    rigid(g, tube([center + Vector((.014, .045, 0)), center + Vector((.020, .125, -.006))], [.007, .004],
                  '#1f262b', sides=5), CHEST)
    rigid(g, box(center + n * .022 + Vector((0, .016, 0)), (.030, .022, .006), '#54d67a', .002,
                 rotation=w.facing(n), material=3), CHEST)


def security_a(g):
    """Man: navy uniform, black stab vest with badge and radio, duty belt, peaked cap."""
    p = Person(g, skin=SKIN['brown'], bulk=1.08)
    navy, vest, black, gold = '#34496e', '#232b33', '#1b2026', '#e0b44c'
    torso = p.torso(navy, sleeve='long', cuff=tone(navy, .78), tuck=True)
    p.pants(tone(navy, .82), width=1.02, boot=black, boot_top=.27, boot_grow=.012, waist=black)
    p.neck()
    w.vest(p, vest, opening=1.5, bottom=1.090, off=.016, trim=tone(vest, 1.5))
    for a in (-40, 0, 40):
        w.pocket(p, torso, 1.105, a - 15, a + 15, .085, tone(vest, 1.28), tone(vest, 1.55), off=.022)
    torso.disc(g, 1.345, -28, .028, gold, off=.025, sides=6, material=1, squash=1.2)
    torso.disc(g, 1.345, -28, .012, '#2b3a58', off=.031, sides=6)
    torso.patch(g, [(1.318, 14, 46), (1.340, 14, 46)], '#e8e6dc', off=.022)
    radio(g, p, 40, y=1.390)
    w.belt(p, black, buckle='#b9c3c8', y=1.042, height=.052, off=.016)
    for a, size in ((52, (.050, .090, .045)), (126, (.075, .085, .048)), (232, (.085, .100, .050)),
                    (306, (.046, .085, .042))):
        w.pouch(g, p.hips, 1.015, a, size, tone(black, 1.25), off=.014)
    n = p.hips.normal(1.0, 268)
    base = p.hips.point(1.03, 268) + n * .034
    rigid(g, tube([base, base + Vector((-.030, -.300, -.010))], .016, '#14181c', sides=6), {'pelvis': .6, 'thigh_L': .4})
    rigid(g, lathe([(0, -.005), (.022, 0), (.022, .016), (0, .020)], 8, gold, center=(base.x, base.y - .002, base.z),
                   material=1), {'pelvis': 1})
    p.collar(navy, opening=14, top=1.516, tip=1.458)
    for side in 'RL':
        p.arms[side].patch(g, [(1.265, -38, 38), (1.335, -38, 38)], gold, off=.006)
        p.arms[side].patch(g, [(1.276, -26, 26), (1.324, -26, 26)], '#2b3a58', off=.009)
    p.hands('#20262c')
    p.shoes('boot', black, '#0f1215', black)
    head = face(p, iris='#2a180d', brow='#161010', hair='buzz', hair_paint='#171213', lips='#8a4640')
    head.moustache('#1a1414', droop=.006)
    w.peaked_cap(head, tone(navy, .9), black, '#111418', badge=gold, height=.055, spread=.014)
    p.sockets()


def security_b(g):
    """Woman: hi-vis vest with reflective bands over a light shirt, ball cap, ponytail, duty belt."""
    p = Person(g, female=True, skin=SKIN['fair'])
    shirt, hivis, silver, black, navy = '#8ea9c1', '#d3df3c', '#d9e0e4', '#232a33', '#2b3a5c'
    torso = p.torso(shirt, sleeve='short', cuff=tone(shirt, .82), tuck=True)
    p.pants(black, width=.98, boot='#181c21', boot_top=.25, boot_grow=.011, waist=black)
    p.neck()
    w.vest(p, hivis, opening=4, bottom=1.075, off=.014, trim=tone(hivis, .72))
    torso.band(g, 1.145, 1.185, silver, off=.019, material=1)
    torso.band(g, 1.102, 1.124, silver, off=.020, material=1)
    torso.patch(g, [(1.300, 140, 220), (1.352, 138, 222)], navy, off=.020)
    for s in (-1, 1):
        torso.strap(g, [(1.180, s * 30), (1.29, s * 30), (1.40, s * 38), (1.462, s * 50), (1.488, s * 80),
                        (1.488, s * 106), (1.462, s * 134), (1.30, s * 150), (1.18, s * 150)], .022, silver,
                    off=.019, material=1)
    torso.disc(g, 1.345, -34, .022, '#e0b44c', off=.022, sides=6, material=1, squash=1.2)
    radio(g, p, 40, y=1.368)
    w.belt(p, '#15191e', buckle='#b9c3c8', y=1.040, height=.046, off=.012)
    w.pouch(g, p.hips, 1.005, 238, (.075, .095, .046), '#20262d', off=.010)
    w.pouch(g, p.hips, 1.005, 130, (.050, .085, .040), '#20262d', off=.010)
    n = p.hips.normal(1.0, 92)
    base = p.hips.point(1.015, 92) + n * .032
    rigid(g, lathe([(0, -.090), (.017, -.088), (.017, .040), (.028, .062), (.028, .088), (0, .090)], 8,
                   ['#20262d', '#8c979e', '#8c979e', '#aab4ba', '#ffe2ad'], center=(base.x, base.y - .06, base.z),
                   material=1).rotate(pi, 'X', (base.x, base.y - .06, base.z)), {'pelvis': .7, 'thigh_R': .3})
    p.collar(shirt, opening=26, top=1.514, tip=1.458)
    p.hands('#22282e')
    p.shoes('boot', '#181c21', '#0f1215', '#181c21')
    head = face(p, iris='#35658a', brow='#9a7430', lips='#c1575a')
    head.hair('ponytail', '#e0b860', under=True)
    w.ball_cap(head, navy, front=tone(navy, .8))
    head.decal([(-.001, 1.752), (.012, 1.764), (-.001, 1.776), (-.014, 1.764)], .030, hivis, sink=-.020)
    p.sockets()


# -- troopers --------------------------------------------------------------------------

def helmet(g, table, paint, pole=1.853):
    """Closed hard helmet as its own surface; returns it so visors can be set into it."""
    surf = vertical(HEAD_ANGLES, [(y, cz, rx, f, b, {'head': 1}) for y, cz, rx, f, b in table], power=.8)
    surf.mesh(g, paint, caps=(True, False), jitter=.012, material=0)
    top = list(surf.rings[-1][1])
    n = len(top)
    emit(g, top + [Vector((0, pole, -.012))], [[i, (i + 1) % n, n] for i in range(n)],
         paint(pole, 0) if callable(paint) else paint, [{'head': 1}] * (n + 1))
    return surf


def pauldron(g, side, paint, rim, size=1.0, stripe=None):
    s = 1 if side == 'R' else -1
    dome = lathe([(.092, -.052), (.098, -.038), (.086, .006), (.058, .038), (0, .052)], 10,
                 [rim, paint, paint, paint], axis='Y')
    dome.scale((size, size, size * 1.06)).rotate(-s * .50, 'Z').move((s * .246, 1.392, 0))
    if stripe:
        dome.cut((0, 0, -.022), (0, 0, 1)).cut((0, 0, .022), (0, 0, 1))
        dome.paint(stripe, lambda c, n: abs(c.z) < .022 and c.y > 1.37)
    rigid(g, dome, blend(('upper_arm_' + side, .78), ('chest', .22)))


def limb_armour(p, g, paint, accent, knee_off=.028):
    for side in 'RL':
        arm, leg = p.arms[side], p.legs[side]
        arm.patch(g, [(.978, -179, 179), (1.095, -179, 179)], paint, off=.012)
        arm.band(g, 1.072, 1.092, accent, off=.016)
        arm.patch(g, [(1.190, -75, 75), (1.320, -75, 75)], paint, off=.012)
        leg.patch(g, [(.640, 32, 140), (.740, 24, 148), (.850, 40, 130)], paint, off=.013)
        leg.patch(g, [(.650, 68, 106), (.830, 68, 106)], accent, off=.019)
        leg.patch(g, [(.505, 36, 134), (.555, 24, 146), (.610, 40, 130)], accent, off=knee_off)
        leg.patch(g, [(.240, 15, 165), (.470, 24, 150)], paint, off=.015)


def trooper_a(g):
    """Line trooper in white and teal full armour with a domed, visored helmet."""
    p = Person(g, skin='#c58b63', bulk=1.06)
    white, under, teal, dark = '#dfe3df', '#323b45', '#2b9a93', '#4a555f'
    torso = p.torso(under, sleeve='long', tuck=True)
    p.pants(under, width=1.02, boot=white, boot_top=.24, boot_grow=.014, cuff=teal, waist=under)
    p.neck(under)
    torso.patch(g, [(1.245, -52, 52), (1.365, -62, 62), (1.440, -48, 48), (1.478, -30, 30)], white, off=.024)
    torso.patch(g, [(1.245, 126, 234), (1.365, 118, 242), (1.440, 130, 230)], white, off=.022)
    torso.patch(g, [(1.150, -36, 36), (1.215, -44, 44)], white, off=.016)
    torso.patch(g, [(1.095, -32, 32), (1.138, -34, 34)], white, off=.016)
    torso.patch(g, [(1.338, -16, 16), (1.410, -24, 24)], teal, off=.031)
    rigid(g, box(torso.at(1.375, 0, .034), (.050, .014, .012), '#4fe3f0', .003, material=3), CHEST)
    for s in (-1, 1):
        torso.strap(g, [(1.300, s * 54), (1.430, s * 58), (1.466, s * 66)], .034, teal, off=.020)
        torso.strap(g, [(1.466, s * 114), (1.430, s * 128), (1.36, s * 146)], .034, teal, off=.014)
    w.belt(p, dark, buckle=teal, y=1.040, height=.055, off=.018)
    for a, size in ((55, (.070, .085, .045)), (128, (.080, .095, .050)), (232, (.080, .095, .050)),
                    (305, (.070, .085, .045))):
        w.pouch(g, p.hips, 1.000, a, size, white, teal, off=.016)
    for side in 'RL':
        pauldron(g, side, white, teal, size=1.02)
    limb_armour(p, g, white, teal)
    p.hands(dark)
    p.shoes('heavy', white, dark, teal)
    # power pack
    z = torso.point(1.31, 180).z - .023
    rigid(g, box((0, 1.310, z), (.215, .250, .062), dark, .022), CHEST)
    for s in (-1, 1):
        rigid(g, lathe([(0, -.105), (.030, -.100), (.030, .100), (0, .112)], 8, [teal, white, teal],
                       center=(s * .068, 1.320, z - .014)), CHEST)
    rigid(g, box((0, 1.305, z - .034), (.030, .120, .012), '#4fe3f0', .004, material=3), CHEST)
    table = [(1.505, .022, .066, .098, .052), (1.552, .012, .102, .130, .092), (1.625, .000, .122, .136, .130),
             (1.700, -.004, .127, .137, .140), (1.765, -.006, .120, .128, .134), (1.815, -.008, .094, .098, .106),
             (1.842, -.010, .052, .054, .062)]
    skull = helmet(g, table, lambda y, a: white)
    skull.patch(g, [(1.630, -62, 62), (1.668, -76, 76), (1.712, -68, 68)], '#1d3442', off=.006, material=2,
                weights={'head': 1})
    skull.strap(g, [(1.672, -50), (1.672, 50)], .011, '#4fe3f0', off=.012, material=3)
    skull.strap(g, [(1.724, -74), (1.734, 0), (1.724, 74)], .020, teal, off=.010)
    ridge = [(.137, 1.722), (.138, 1.770), (.108, 1.826), (.045, 1.862), (-.020, 1.866), (-.090, 1.850),
             (-.138, 1.790), (-.155, 1.700), (-.150, 1.625), (-.125, 1.630), (-.122, 1.740), (-.070, 1.815),
             (.040, 1.825), (.110, 1.760), (.115, 1.722)]
    rigid(g, extrude(ridge, -.022, .022, teal, axis='X'), {'head': 1})
    skull.patch(g, [(1.530, -34, 34), (1.600, -44, 44)], dark, off=.010)
    for x in (-.026, 0, .026):
        z = skull.point(1.562, 0).z + .012
        rigid(g, box((x, 1.562, z), (.010, .050, .012), white, .002), {'head': 1})
    for s in (-1, 1):
        rigid(g, lathe([(0, -.006), (.042, 0), (.036, .026), (0, .030)], 8, [dark, dark, teal], axis='X').scale(
            (s, 1, 1)).move((s * .122, 1.645, -.006)), {'head': 1})
    p.sockets()


def trooper_b(g):
    """Recon trooper (woman): gunmetal and orange armour, T visor helmet with crest, one heavy pauldron."""
    p = Person(g, female=True, skin='#c58b63', bulk=1.03)
    steel, under, orange, dark = '#7c8892', '#2b323b', '#df7a2c', '#495561'
    torso = p.torso(under, sleeve='long', tuck=True)
    p.pants(under, width=1.0, boot=steel, boot_top=.40, boot_grow=.012, cuff=orange, waist=under)
    p.neck(under)
    torso.patch(g, [(1.265, -48, 48), (1.335, -58, 58), (1.410, -50, 50), (1.470, -30, 30)], steel, off=.020)
    torso.patch(g, [(1.245, 128, 232), (1.365, 120, 240), (1.440, 132, 228)], steel, off=.020)
    torso.patch(g, [(1.105, -40, 40), (1.215, -26, 26)], dark, off=.014)
    torso.strap(g, [(1.270, 44), (1.350, 8), (1.430, -28), (1.474, -52)], .030, orange, off=.027)
    rigid(g, box(torso.at(1.385, 30, .032), (.030, .030, .012), '#ff9a2e', .004, material=3), CHEST)
    p.hips.band(g, 1.048, 1.095, dark, off=.016)
    w.mounted(g, p.hips, 1.072, 0, (.075, .052, .022), orange, off=.014)
    for a in (110, 250):
        w.pouch(g, p.hips, 1.010, a, (.065, .090, .045), dark, steel, off=.012)
    # cloth half skirt on the left hip and a thigh holster on the right
    w.skirt(p, tone(orange, .72), hem=.66, opening=42, flare=.004, top=1.060, sides=(-1,), trim=orange)
    w.mounted(g, p.legs['R'], .730, 90, (.075, .170, .062), dark, off=.012, weights={'thigh_R': 1})
    w.mounted(g, p.legs['R'], .830, 90, (.050, .055, .045), steel, off=.014, weights={'thigh_R': 1})
    p.legs['R'].band(g, .690, .722, orange, off=.014)
    pauldron(g, 'R', orange, dark, size=1.18, stripe='#f1ead9')
    pauldron(g, 'L', steel, dark, size=.80)
    limb_armour(p, g, steel, orange, knee_off=.030)
    p.hands(dark)
    p.shoes('heavy', steel, dark, orange)
    z = torso.point(1.33, 180).z - .017
    rigid(g, box((0, 1.335, z), (.165, .200, .056), dark, .018), CHEST)
    rigid(g, box((0, 1.365, z - .031), (.085, .022, .012), '#ff9a2e', .004, material=3), CHEST)
    rigid(g, tube([(-.060, 1.420, z), (-.066, 1.640, z - .014)], [.009, .005], dark, sides=5), CHEST)
    rigid(g, lathe([(0, -.014), (.014, 0), (0, .014)], 6, orange, center=(-.066, 1.648, z - .015)), CHEST)
    table = [(1.512, .026, .046, .088, .040), (1.558, .014, .086, .122, .084), (1.625, .000, .112, .132, .122),
             (1.700, -.004, .118, .130, .134), (1.762, -.006, .112, .122, .130), (1.808, -.008, .086, .092, .102),
             (1.834, -.010, .046, .048, .060)]
    skull = helmet(g, table, lambda y, a: steel, pole=1.846)
    skull.patch(g, [(1.652, -68, 68), (1.712, -70, 70)], '#1d2a33', off=.006, material=2, weights={'head': 1})
    skull.patch(g, [(1.548, -10, 10), (1.660, -12, 12)], '#1d2a33', off=.009, material=2, weights={'head': 1})
    skull.strap(g, [(1.684, -54), (1.684, 54)], .013, '#ff9a2e', off=.012, material=3)
    skull.strap(g, [(1.565, 0), (1.670, 0)], .010, '#ff9a2e', off=.014, material=3)
    skull.strap(g, [(1.722, -92), (1.730, -40), (1.732, 0), (1.730, 40), (1.722, 92)], .018, orange, off=.012)
    for s in (-1, 1):
        skull.patch(g, [(1.530, s * 44 - 14, s * 44 + 14), (1.625, s * 56 - 14, s * 56 + 14)], dark, off=.012)
        rigid(g, lathe([(0, -.006), (.034, 0), (.028, .024), (0, .028)], 8, [dark, dark, orange], axis='X').scale(
            (s, 1, 1)).move((s * .112, 1.650, -.006)), {'head': 1})
    crest = extrude([(.085, 1.820), (.045, 1.880), (-.090, 1.885), (-.150, 1.790), (-.110, 1.770), (-.060, 1.825)],
                    -.011, .011, orange, axis='X', bevel=.005)
    rigid(g, crest, {'head': 1})
    p.sockets()


DESIGNS = {
    'civilian-a': civilian_a, 'civilian-b': civilian_b, 'mechanic-a': mechanic_a, 'mechanic-b': mechanic_b,
    'pilot-a': pilot_a, 'pilot-b': pilot_b, 'explorer-a': explorer_a, 'explorer-b': explorer_b,
    'security-a': security_a, 'security-b': security_b, 'trooper-a': trooper_a, 'trooper-b': trooper_b}


def humanoid(entry):
    g = Mesh(entry['id'])
    DESIGNS[entry['design']](g)
    g.bone = None
    return g, humanoid_bones()
