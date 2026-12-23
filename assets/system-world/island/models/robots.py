"""Island residents: big-headed ivory robots with gold joints on the rig and clips of the v2 robots.
blender -b -P robots.py -- <out dir> [preview]   Node names, pivots and animations come from ui/3d/system-world/v2/robot-*.lodN.glb."""
import sys, os, math; HERE = os.path.dirname(__file__); sys.path.insert(0, os.path.join(HERE, '..'))
import numpy as np, bpy
from kit import *
from forms import *
SRC = os.path.normpath(os.path.join(HERE, '../../../../ui/3d/system-world/v2')); OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv


def blob(M, c, r, mat, n, p=2.0, y0=-1.0, y1=1.0, pinch=None, mats=None):
    """Superellipsoid slice (y0..y1 in unit heights) with optional pinch(t) -> radius factor."""
    k = max(n // 2, 4); a = np.linspace(math.asin(max(min(y0, 1), -1)), math.asin(max(min(y1, 1), -1)), k); w = np.linspace(0, TAU, n, endpoint=False); s, q = np.sin(w), np.cos(w); f = (np.abs(s) ** p + np.abs(q) ** p) ** (-1 / p)
    y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / max(p, 2)) if p > 2 else np.sin(a); rr = np.cos(a) ** (2 / max(p, 2)) if p > 2 else np.cos(a); g = np.ones(k) if pinch is None else np.array([pinch(v) for v in y])
    P = np.stack([c[0] + r[0] * rr[:, None] * g[:, None] * s * f, np.repeat((c[1] + r[1] * y)[:, None], n, 1), c[2] + r[2] * rr[:, None] * g[:, None] * q * f], -1); M.grid(P, mat, close_u=True, mats=(lambda i, j: mats(y[i])) if mats else None)


def ring(M, c, r, tube, mat, n, axis='y', squash=(1, 1)):
    w = np.linspace(0, TAU, n, endpoint=False); a, b = r * squash[0] * np.sin(w), r * squash[1] * np.cos(w); o = 0 * w
    P = {'y': np.stack([a, o, b], -1), 'x': np.stack([o, a, b], -1), 'z': np.stack([a, b, o], -1)}[axis] + np.array(c); M.tube(P, tube, mat, 6 if n > 20 else 4, closed=True, up={'y': (0, 1, 0), 'x': (1, 0, 0), 'z': (0, 0, 1)}[axis])


def disc(M, c, r, h, mat, n, axis=1, cap=None):
    """Bevelled button on the +-x side (axis = sign) or front (axis = 'z')."""
    prof = [(r, 0), (r, h * .6), (r * .88, h), (r * .0, h)]; m = M.mark(); M.revolve(prof, mat, n, mats=[mat, mat, cap or mat])
    if axis == 'z': M.move(m, lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1) + np.array(c))
    else: M.move(m, lambda v: np.stack([v[:, 1] * axis, -v[:, 0] * axis if axis > 0 else v[:, 0] * -axis, v[:, 2]], -1) + np.array(c))


def head(q, role):
    M = Mesh(); n = {0: 56, 1: 30, 2: 16}[q]; C = np.array([0, .315, .0]); R = np.array([.43, .372, .405]); w = np.linspace(0, TAU, n, endpoint=False)
    s, c = np.sin(w), np.cos(w); f = (np.abs(s) ** 2.7 + np.abs(c) ** 2.7) ** (-1 / 2.7); edge = np.stack([.86 * f * s, .60 * f * c - .07], -1)   # visor outline in tangent units
    circ = np.stack([s, c], -1); rows, kinds = [], []
    def at(t, lift, blend=0.0):   # t = 1 at the visor edge; directions beyond it relax toward a circle and wrap to the back
        d = edge * (1 - blend) + circ * .95 * blend; a = np.arctan(np.linalg.norm(d, axis=1)) * t; u = d / np.linalg.norm(d, axis=1, keepdims=True); v = np.stack([u[:, 0] * np.sin(a), u[:, 1] * np.sin(a), np.cos(a)], -1); return C + v * (R + lift) * np.array([1, 1, 1])
    for t in np.linspace(.0, .97, {0: 9, 1: 5, 2: 3}[q]): rows.append(at(max(t, 1e-3), -.004 - .012 * t ** 6)); kinds.append('visor')
    for t, l in ((1.0, -.012), (1.02, .012), (1.06, .016), (1.09, .008)): rows.append(at(t, l)); kinds.append('bronze')
    kinds[-1] = 'white'; far = math.pi / np.arctan(np.linalg.norm(edge, axis=1)).min(); tail = np.linspace(0, 1, {0: 18, 1: 10, 2: 6}[q])[1:]
    a0 = np.arctan(np.linalg.norm(edge, axis=1)) * 1.09
    for t in tail:
        a = a0 + (math.pi - 1e-3 - a0) * t; u = edge / np.linalg.norm(edge, axis=1, keepdims=True); b = smooth(0, .5, t); ang = np.arctan2(u[:, 0], u[:, 1]); ang = np.unwrap(ang) * (1 - b) + w * b if b > 0 else ang; v = np.stack([np.sin(ang) * np.sin(a), np.cos(ang) * np.sin(a), np.cos(a)], -1); rows.append(C + v * (R + .006)); kinds.append('white')
    G = np.array(rows); M.grid(G, 'white', close_u=True, mats=lambda i, j: kinds[min(i + 1, len(kinds) - 1)] if kinds[i] != 'visor' else ('visor' if kinds[i + 1] == 'visor' else 'visor'))
    # Eyes float on the visor glass; every role has its own expression.
    def eye(cx, shape):   # a domed patch on the glass: rows run across the stroke, columns along it, so the outline stays clean
        m, k = {0: (30, 9), 1: (14, 5), 2: (7, 3)}[q]; u = np.linspace(-1, 1, m); G = []
        for v in np.linspace(-1, 1, k):
            row = []
            for t in u * .9995:
                if shape == 'arc': a = t * 1.15; w_ = .026 * math.sqrt(1 - abs(t) ** 8); x, y = cx + (.082 + v * w_) * math.sin(a), -.012 + (.070 + v * w_) * math.cos(a)
                else: hw, hh, e = (.044, .082, 2.5) if shape == 'oval' else (.036, .086, 3.2); y, x = t * hh, cx + v * hw * (1 - abs(t) ** e) ** (1 / e)
                d = np.array([x * 2.55, y * 2.9 - .02, 1.0]); d /= np.linalg.norm(d); row.append(C + d * (R + .0035 + .004 * (1 - v * v) * (1 - t ** 8)))
            G.append(row)
        M.grid(np.array(G) if shape == 'arc' else np.array(G)[::-1], 'aqua')   # upright patches run the other way round
    for sx in (-1, 1): eye(sx * .125, {'technician': 'oval', 'courier': 'arc', 'archivist': 'pill'}[role])
    if role != 'technician' and q < 2: M.tube([C + (lambda d: d / np.linalg.norm(d))(np.array([.17 * math.sin(a), -.30 - .055 * math.cos(a), 1.0])) * (R + .001) for a in np.linspace(-1, 1, 9)], .0085, 'aqua', 5, flat=.4, up=(0, 0, 1))
    # Ear drums, crown seam, neck.
    for sx in (-1, 1):
        disc(M, (sx * .398, .305, .0), .15, .045, 'bronze', n // 2, sx, 'dark')
        if q < 2: ring(M, (sx * .447, .305, 0), .092, .013, 'aqua', n // 2, 'x'); disc(M, (sx * .441, .305, 0), .05, .02, 'white', n // 3, sx)
    if q == 0:
        for sx in (-1, 1): a = np.linspace(.55, 2.75, 24); M.tube(np.stack([0 * a + sx * .13, C[1] + (R[1] + .004) * np.sin(a) * .957, C[2] - (R[2] + .004) * np.cos(a + math.pi) * -.957], -1), .0045, 'dark', 4)
        if role == 'courier': M.tube([(.33, .56, -.10), (.37, .76, -.13)], .008, 'bronze', 6); blob(M, (.372, .775, -.131), (.021, .021, .021), 'aqua', 10)
    M.revolve([(.10, -.06), (.105, .0), (.085, .02)], 'dark', n // 3); return M


def torso(q, role):
    M = Mesh(); n = {0: 48, 1: 26, 2: 14}[q]
    blob(M, (0, .33, .0), (.276, .235, .208), 'white', n, 2.4, -.86, 1, lambda y: 1 - .16 * max(-y, 0) ** 1.5 - .05 * max(y, 0)); blob(M, (0, .10, .0), (.182, .14, .152), 'dark', n, 2.2)
    M.revolve([(.12, .53), (.135, .55), (.12, .575), (.09, .58)], 'bronze', n // 2)
    for sx in (-1, 1):   # shoulder yokes: a gold collar on the shell and a dark bellows into the arm's ball joint
        M.tube([(sx * .17, .415, 0), (sx * .36, .42, 0)], .062, 'dark', n // 2); disc(M, (sx * .222, .413, 0), .098, .036, 'bronze', n // 2, sx, 'dark')
        if q == 0: ring(M, (sx * .275, .418, 0), .064, .009, 'dark', 20, 'x'); ring(M, (sx * .295, .419, 0), .064, .009, 'dark', 20, 'x')
    if q < 2:
        for y, r in ((.045, .168), (.10, .186), (.155, .184)): ring(M, (0, y, 0), r, .012, 'bronze', n // 2, 'y', (1, .85))
        disc(M, (0, .36, .188), .062, .022, 'bronze', n // 2, 'z', 'dark'); ring(M, (0, .36, .212), .038, .010, 'aqua', n // 2, 'z'); blob(M, (0, .36, .211), (.014, .014, .006), 'aqua', 8)
    if q == 0:
        for sx in (-1, 1): a = np.linspace(-.9, 1.1, 18); M.tube(np.stack([0 * a + sx * .125, .33 + .238 * np.sin(a), .206 * np.cos(a) * .885], -1), .0035, 'dark', 4); disc(M, (sx * .17, .245, .148), .014, .008, 'bronze', 8, 'z')
    if role == 'courier':   # leather satchel with strap
        M.box((0, .30, -.275), (.36, .36, .17), 'leather', bevel=.045 if q < 2 else 0); M.box((0, .40, -.285), (.38, .15, .19), 'leather', bevel=.045 if q < 2 else 0)
        if q < 2: M.box((0, .33, -.386), (.05, .07, .014), 'bronze', bevel=.004); [M.tube([(sx * .13, .16, -.2), (sx * .165, .30, .17), (sx * .15, .47, .16), (sx * .12, .55, -.02), (sx * .12, .46, -.22)], .018, 'leather', 6, flat=.5) for sx in (-1, 1)]
    elif role == 'archivist':   # silk scarf
        M.revolve([(.125, .50), (.17, .52), (.178, .555), (.15, .59), (.115, .59)], 'red', n // 2)
        if q < 2: sweep(M, curve([(.09, .55, .13), (.12, .44, .215), (.105, .28, .225), (.12, .13, .205)], 12), .095, .014, 1, mat='red', rim='red', up=(0, .1, 1), bulge=.05)
    else:   # power pack with two gold cells
        M.box((0, .32, -.235), (.30, .30, .11), 'white', bevel=.035 if q < 2 else 0)
        for sx in (-1, 1): M.tube([(sx * .075, .20, -.30), (sx * .075, .44, -.30)], .045, 'bronze', n // 3); M.tube([(sx * .075, .27, -.30), (sx * .075, .37, -.30)], .047, 'aqua', n // 3, caps=False)
    return M


def pelvis(q, role):
    M = Mesh(); n = {0: 40, 1: 22, 2: 12}[q]; blob(M, (0, .0, .0), (.222, .118, .168), 'white', n, 2.3); ring(M, (0, .098, 0), .150, .017, 'bronze', n // 2, 'y', (1, .85))
    if role == 'technician' and q < 2: ring(M, (0, .035, 0), .222, .022, 'leather', n, 'y', (1, .78)); [M.box((sx * .19, -.0, .09), (.075, .11, .06), 'leather', yaw=sx * .7, bevel=.014) for sx in (-1, 1)]
    return M


def limb(part, q, sx):
    M = Mesh(); n = {0: 30, 1: 18, 2: 9}[q]; j = {0: 20, 1: 12, 2: 7}[q]
    if part == 'leg':
        blob(M, (0, 0, 0), (.088, .088, .088), 'bronze', j); M.revolve([(.05, -.40), (.083, -.385), (.100, -.33), (.114, -.22), (.112, -.13), (.092, -.075), (.052, -.05)], 'white', n)
        if q == 0: ring(M, (0, -.345, 0), .099, .007, 'bronze', n); disc(M, (sx * .108, -.17, 0), .036, .012, 'bronze', 14, sx)
        M.revolve([(.045, -.47), (.05, -.38)], 'dark', j)
    if part == 'shin':
        blob(M, (0, 0, 0), (.072, .072, .072), 'bronze', j); blob(M, (0, .0, .045), (.052, .062, .045), 'white', j); M.revolve([(.07, -.415), (.105, -.40), (.116, -.35), (.108, -.25), (.092, -.13), (.078, -.075), (.05, -.05)], 'white', n)
        if q == 0: ring(M, (0, -.315, 0), .118, .008, 'bronze', n); M.box((0, -.21, .102), (.012, .11, .01), 'aqua', bevel=.003)
        M.revolve([(.05, -.47), (.05, -.40)], 'dark', j)
    if part == 'foot':
        k = {0: 14, 1: 8, 2: 5}[q]; z = np.linspace(-.105, .262, k); t = np.linspace(0, 1, k); wd = .098 * np.maximum(np.sin(t * math.pi), 0) ** .34 * (.86 + .22 * smooth(.3, .8, t)); hi = .015 - .085 * smooth(.35, 1, t); m = {0: 14, 1: 8, 2: 6}[q]; a = np.linspace(0, math.pi, m)
        P = np.array([[(w_ * math.cos(b), -.098 + (h_ + .098) * math.sin(b) ** .8, z_) for b in a] for z_, w_, h_ in zip(z, wd, hi)]); M.grid(P, 'white', caps=False)
        S = np.array([[(w_ * 1.06 * x, y, z_ * 1.03) for x, y in ((-1, -.098), (-1.0, -.13), (1.0, -.13), (1, -.098))] for z_, w_ in zip(z, wd)]); M.grid(S, 'rubber', smooth_=False, caps=True); blob(M, (0, .0, 0), (.062, .062, .062), 'bronze', j)
    if part == 'arm':
        blob(M, (0, 0, 0), (.098, .098, .098), 'bronze', j); blob(M, (sx * .02, .015, 0), (.118, .115, .118), 'white', n, 2, -.15, 1); w = np.linspace(0, TAU, n, endpoint=False); cap = lambda k: np.stack([sx * .02 + .1167 * k * np.sin(w), 0 * w - .0022, .1167 * k * np.cos(w)], -1); M.grid(np.array([cap(.02), cap(1)]), 'dark', close_u=True);   # closes the cap from below
        M.revolve([(.04, -.265), (.058, -.255), (.072, -.21), (.076, -.14), (.066, -.09), (.045, -.07)], 'white', n); M.revolve([(.036, -.32), (.038, -.25)], 'dark', j)
    if part == 'forearm':
        blob(M, (0, 0, 0), (.058, .058, .058), 'bronze', j); M.revolve([(.055, -.25), (.079, -.235), (.082, -.19), (.074, -.12), (.060, -.065), (.038, -.045)], 'white', n)
        if q == 0: ring(M, (0, -.205, 0), .083, .007, 'bronze', n); ring(M, (0, -.105, 0), .0725, .005, 'aqua', n)
        blob(M, (0, -.305, 0), (.050, .062, .038), 'dark', j)
        for i, (dx, L) in enumerate(((-.030, .10), (0, .115), (.030, .10))): M.tube([(dx, -.345, .006), (dx * 1.15, -.345 - L * .45, .016), (dx * 1.05, -.345 - L * .85, .042)], [.0175, .0165, .0135], 'dark', 7 if q == 0 else 4) if q < 2 else None
        M.tube([(-sx * .042, -.30, .012), (-sx * .076, -.345, .038), (-sx * .070, -.385, .056)], [.018, .017, .013], 'dark', 7 if q == 0 else 4) if q < 2 else None
    return M


MATS.update({'visor': ((.008, .009, .012), .05, .1, 0), 'leather': ((.30, .13, .055), .6, 0, 0)})
random.seed(3)
for role in os.environ.get('ROLES', 'technician,courier,archivist').split(','):
    for q in (0,) if LOOK else (0, 1, 2):
        reset(); bpy.ops.import_scene.gltf(filepath=f'{SRC}/robot-{role}.lod{q}.glb'); made = []
        parts = {'head': head(q, role), 'torso': torso(q, role), 'structure': pelvis(q, role)}
        for s, sx in (('l', -1), ('r', 1)):
            for p in ('leg', 'shin', 'foot', 'arm', 'forearm'): parts[f'{p}_{s}'] = limb(p, q, sx)
        for ob in list(bpy.data.objects):
            if ob.type != 'MESH': continue
            if ob.name == 'parcel':   # the carried box keeps its place and size; courier and shell code address it by name
                lo = np.array(ob.bound_box).min(0); hi = np.array(ob.bound_box).max(0); c, e = (lo + hi) / 2, hi - lo; B = Mesh(); y = lambda v: (v[0], v[2], -v[1]); s = (e[0], e[2], e[1]); c = y(c)
                B.box(c, s, 'leather', bevel=.02 if q < 2 else 0); B.box(c, (s[0] * 1.012, s[1] * 1.012, s[2] * .16), 'bronze', bevel=.004 if q == 0 else 0); B.box(c, (s[0] * .16, s[1] * 1.012, s[2] * 1.012), 'bronze', bevel=.004 if q == 0 else 0)
                t = B.build('tmp_parcel'); ob.data = t.data; bpy.data.objects.remove(t); made.append(ob); ob.hide_render = LOOK; continue
            if ob.name not in parts: print('EXTRA', ob.name); bpy.data.objects.remove(ob); continue
            t = parts[ob.name].build('tmp_' + ob.name); ob.data = t.data; bpy.data.objects.remove(t); made.append(ob)
        print('TRIS', role, q, sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made), len(made))
        if LOOK:
            for a in bpy.data.actions: print('ACTION', a.name)
            preview(f'{OUT}/robot-{role}', [('front', (1.6, 1.75, 4.2), (0, 1.12, 0), 50), ('back', (-2.2, 1.9, -3.6), (0, 1.12, 0), 50)], size=(700, 900), samples=32)
        else:
            os.makedirs(OUT, exist_ok=True); path = f'{OUT}/robot-{role}-lod{q}.glb'; bake_ao(made, distance=.5, samples=32, ground=None); bpy.ops.object.select_all(action='SELECT')
            bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_all_vertex_colors=False); print('EXPORT', path, os.path.getsize(path) // 1024)
