"""Island tram: ivory shell, brass bands, wrap-around glass, timber saloon. Keeps nodes, door clip, portals and floor of ui/3d/system-world/v2/tram.lodN.glb.
blender -b -P tram.py -- <out dir> [preview]"""
import sys, os, math; HERE = os.path.dirname(__file__); sys.path.insert(0, os.path.join(HERE, '..'))
import numpy as np, bpy
from kit import *
from forms import *
SRC = os.path.normpath(os.path.join(HERE, '../../../../ui/3d/system-world/v2')); OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv
KEYS_L = [(.24, 3.62), (.5, 3.88), (1.0, 4.03), (1.35, 4.03), (2.2, 3.93), (3.05, 3.66), (3.3, 3.52), (3.45, 3.38)]; KEYS_W = [(.24, 1.30), (.5, 1.385), (1.0, 1.425), (1.35, 1.425), (2.2, 1.415), (3.05, 1.375), (3.3, 1.33), (3.45, 1.24)]; EXP = 3.6


def at(y, a, off=0.0):
    """Body surface: a = 0 at +z (front), clockwise seen from above; off = outward offset."""
    L, W = float(spline(KEYS_L, y)) + off, float(spline(KEYS_W, y)) + off; s, c = np.sin(a), np.cos(a); return np.stack([W * np.sign(s) * np.abs(s) ** (2 / EXP), np.full_like(s, y), L * np.sign(c) * np.abs(c) ** (2 / EXP)], -1)


def angles(n, z0, z1, side):
    """Angles whose points run evenly along the side from z0 to z1 (door edges stay exact)."""
    z = np.linspace(z0, z1, n); a = np.arccos(np.sign(z) * np.abs(z / 4.03) ** (EXP / 2)); return a if side > 0 else TAU - a


def around(n, end, edge=.84):
    """Outline from the door edge on one side round the nose to the other door edge."""
    a = math.acos((edge / 4.03) ** (EXP / 2)); t = np.linspace(-1, 1, n); t = np.sign(t) * (.55 * np.abs(t) + .45 * np.abs(t) ** 3); return t * a if end > 0 else math.pi + t * a


def band(M, ys, a, out, mat, thick=.0, closed=False):
    P = np.array([at(y, a, out) for y in ys]); M.grid(P, mat, close_u=closed)
    if thick: I = np.array([at(y, a, out - thick) for y in ys]); M.grid(I[:, ::-1], mat, close_u=closed); [M.grid(np.array([P[k], I[k]]) if k else np.array([I[0], P[0]]), mat, close_u=closed) for k in (0, -1)]


def rail(M, y, a, r, mat, q, out=.0, closed=False): M.tube(at(y, a, out), r, mat, {0: 8, 1: 6, 2: 4}[q], closed=closed)


def shell(q):
    M = Mesh(); n = {0: 72, 1: 36, 2: 18}[q]; full = np.linspace(0, TAU, n * 2, endpoint=False); full = full + .0
    for end in (1, -1):
        a = around(n, end); low = {0: 9, 1: 5, 2: 3}[q]
        band(M, np.linspace(.24, 1.30, low), a, 0, 'white'); band(M, np.linspace(.9, 1.34, 3), a, -.09, 'wood'); band(M, [1.30, 1.36], a, .012, 'bronze', .11)
        rail(M, .42, a, .022, 'bronze', q, .008); rail(M, 1.12, a, .014, 'aqua', q, .006); rail(M, 1.20, a, .010, 'bronze', q, .006)
        band(M, np.linspace(1.36, 3.05, {0: 9, 1: 5, 2: 3}[q]), a, -.035, 'glass')
        # Mullions lean with the glass; the two at the nose frame the windscreen.
        spots = [a[0], a[-1]] + [v for side in (-1, 1) for v in ([angles(2, end * z, end * z, side)[0] for z in (1.72, 2.60, 3.38)])]
        for v in spots:
            ys = np.linspace(1.34, 3.08, {0: 12, 1: 7, 2: 4}[q]); P = np.array([at(y, np.array([v]), -.03)[0] for y in ys]); edge = 1.0 * smooth(.45, 0, np.abs(ys - 3.08)) + .45 * smooth(.3, 0, np.abs(ys - 1.34)); T = at(2.2, np.array([v - .01, v + .01])); d = T[1] - T[0]; d /= np.linalg.norm(d); nrm = np.array([d[2], 0, -d[0]]); w = .035 * (1 + edge)
            sweep(M, P, w * 2, .055, min(q + 1, 2), 3 if q else 5, 'bronze', 'bronze', nrm * np.sign(nrm @ P[0]), 0)
        # Headlamps and nose badge.
        z0 = 1 if end > 0 else -1
        for sx in (-1, 1):
            p = at(.80, np.array([.42 * sx if end > 0 else math.pi - .42 * sx]))[0]; m = M.mark(); M.revolve([(.15, -.02), (.155, .045), (.125, .06), (.115, .035), (0, .04)], 'bronze', {0: 28, 1: 16, 2: 8}[q], mats=['bronze', 'bronze', 'bronze', 'warm']); yaw = math.atan2(p[0] / 1.42 ** 2 * 2.0, p[2] / 4.03 * 1.0); c_, s_ = math.cos(yaw), math.sin(yaw)
            M.move(m, lambda v: (lambda u: np.stack([u[:, 0] * c_ + u[:, 2] * s_, u[:, 1], -u[:, 0] * s_ + u[:, 2] * c_], -1) + p)(np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)))
        if q < 2: arc = np.linspace(-.62, .62, 20) + (0 if end > 0 else math.pi); band(M, [3.10, 3.24], arc, .022, 'dark', .03); band(M, [3.155, 3.185], arc[4:-4], .026, 'aqua')
    # Cornice, roof dome with a glazed spine and brass ribs.
    band(M, np.linspace(3.05, 3.30, 4), full, .0, 'white', closed=True); rail(M, 3.05, full, .024, 'bronze', q, .004, True); rail(M, 3.31, full, .018, 'bronze', q, .008, True)
    k = {0: 13, 1: 8, 2: 5}[q]; top = lambda t, a, up=0: at(3.30, a) * np.array([1 - t, 0, 1 - t * .42]) + np.array([0, 3.30 + .60 * math.sin(min(t * 1.02, 1) * math.pi / 2) ** .9 + up, 0]); T = np.linspace(0, .68, k); M.grid(np.array([top(t, full) for t in T]), 'white', close_u=True); M.tube(top(.68, full, .012), .03, 'bronze', 6 if q < 2 else 4, closed=True)
    M.grid(np.array([top(t, full, .004) for t in np.linspace(.68, .999, 4)]), 'glass', close_u=True); M.grid(np.array([top(t, full, -.09) for t in np.linspace(0, .66, max(k // 2, 3))])[:, ::-1], 'plaster', close_u=True); M.tube(top(.64, full, -.12), .02, 'warm', 5, closed=True)
    if q < 2:
        for z in np.linspace(-1.75, 1.75, 6): x = np.linspace(-.44, .44, 9); M.tube(np.stack([x, 3.868 + .045 * np.cos(x / .44 * 1.45), 0 * x + z], -1), .016, 'bronze', 5)
        for z in np.linspace(-2.9, 2.9, 5):
            for sx in (-1, 1): a = angles(1, z, z, sx); M.tube(np.array([top(t, a, .008)[0] for t in np.linspace(.02, .67, 9)]), .013, 'bronze', 5)
    # Door bay: frame posts, threshold, header.
    for sx in (-1, 1):
        for z in (-.86, .86): M.box((sx * 1.385, 2.0, z), (.09, 2.32, .10), 'bronze', bevel=.012 if q < 2 else 0)
        M.box((sx * 1.38, .80, 0), (.16, .10, 1.84), 'bronze', bevel=.01 if q < 2 else 0); M.box((sx * 1.36, .56, 0), (.07, .56, 1.84), 'white', bevel=.01 if q < 2 else 0); M.box((sx * 1.39, 3.10, 0), (.09, .13, 1.84), 'white', bevel=.01 if q < 2 else 0)
        if q < 2: M.box((sx * 1.40, .87, 0), (.12, .03, 1.60), 'aqua')
    # Saloon.
    fl = at(1.0, np.linspace(0, TAU, n, endpoint=False), -.05); F = np.array([np.stack([fl[:, 0] * s, 0 * fl[:, 0] + .9, fl[:, 2] * s], -1) for s in (1, .001)]); M.grid(F, 'wood', close_u=True, uv=np.stack([F[..., 0], F[..., 2]], -1)); M.grid(np.array([at(.86, full, -.12) * [1, 0, 1] + [0, .30, 0], np.array([[0, .30, 0]]).repeat(len(full), 0)])[:, ::-1], 'dark', close_u=True)
    for ex in (-1, 1):
        for sx in (-1, 1):
            z0, z1 = .98, 3.02; m_ = 'wood'
            for i, x in enumerate((.74, .87, 1.0, 1.13) if q < 2 else (.93,)): M.box((sx * x, 1.335 + .012 * i, ex * (z0 + z1) / 2), (.115 if q < 2 else .5, .04, z1 - z0), m_, bevel=.012 if q == 0 else 0)
            for i, y in enumerate((1.50, 1.63, 1.76) if q < 2 else (1.6,)): M.box((sx * (1.215 + .02 * i), y, ex * (z0 + z1) / 2), (.03, .11 if q < 2 else .34, z1 - z0), m_, bevel=.01 if q == 0 else 0)
            if q < 2:
                for z in (z0 + .06, (z0 + z1) / 2, z1 - .06): M.tube([(sx * .72, .9, ex * z), (sx * .70, 1.12, ex * z), (sx * .76, 1.29, ex * z), (sx * 1.14, 1.32, ex * z), (sx * 1.24, 1.50, ex * z), (sx * 1.27, 1.84, ex * z)], .018, 'bronze', 6)
            if q < 2: M.tube([(sx * .60, .9, ex * .93), (sx * .60, 2.0, ex * .93), (sx * .60, 3.05, ex * .93), (sx * .56, 3.50, ex * .93)], .021, 'bronze', 8)
        if q < 2: M.revolve([(.17, .9), (.13, .98), (.06, 1.1), (.055, 1.62), (.15, 1.72), (.24, 1.75), (.24, 1.78), (.0, 1.80)], 'bronze', 24, at=(0, 0, ex * 3.42), mats=['bronze'] * 6 + ['aqua'])
    # Bogies.
    for ez in (-1, 1):
        M.box((0, .36, ez * 2.35), (1.5, .24, 1.9), 'dark', bevel=.05 if q < 2 else 0)
        for z in (1.80, 2.90):
            for sx in (-1, 1): m = M.mark(); M.revolve([(.0, -.05), (.24, -.05), (.26, -.02), (.26, .05), (.0, .06)], 'dark', {0: 28, 1: 16, 2: 8}[q], mats=['bronze', 'dark', 'dark', 'bronze']); M.move(m, lambda v: np.stack([v[:, 1] + sx * .74, .28 - v[:, 0], v[:, 2] + ez * z], -1))
    return M


def door(sx, q):
    M = Mesh(); x = sx * 1.452; b = .012 if q < 2 else 0
    M.box((x, 1.10, 0), (.045, .46, 1.60), 'white', bevel=b); M.box((x, 3.08, 0), (.045, .12, 1.60), 'bronze', bevel=b); M.box((x, 2.17, 0), (.018, 1.72, 1.50), 'glass')
    for z in (-.775, -.028, .028, .775): M.box((x, 2.17, z), (.05, 1.74, .05), 'bronze', bevel=b)
    M.box((x, 1.345, 0), (.052, .05, 1.60), 'bronze', bevel=b)
    if q < 2: M.box((x + sx * .024, 1.12, 0), (.012, .03, 1.56), 'aqua'); [M.tube([(x + sx * .02, 1.72, z), (x + sx * .055 * .3, 1.78, z), (x + sx * .055 * .3, 2.42, z), (x + sx * .02, 2.48, z)], .014, 'bronze', 6) for z in (-.11, .11)]
    return M


for q in (0,) if LOOK else (0, 1, 2):
    reset(); bpy.ops.import_scene.gltf(filepath=f'{SRC}/tram.lod{q}.glb'); parts = {'structure': shell(q), 'door_l': door(-1, q), 'door_r': door(1, q)}; made = []
    for ob in list(bpy.data.objects):
        if ob.type != 'MESH': continue
        if ob.name not in parts: print('EXTRA', ob.name); continue
        t = parts[ob.name].build('tmp_' + ob.name); ob.data = t.data; bpy.data.objects.remove(t); made.append(ob)
    print('TRIS', q, sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made), sorted(o.name for o in bpy.data.objects))
    for o in made: c = np.array(o.bound_box); print('BOUNDS', o.name, c.min(0).round(2), c.max(0).round(2))
    if LOOK: preview(f'{OUT}/tram', [('side', (7.6, 3.4, 8.6), (0, 1.9, 0), 42), ('front', (2.2, 2.0, 10.5), (0, 1.9, 0), 42), ('in', (0, 2.3, -2.5), (0, 2.1, 6), 20)], size=(1000, 700), samples=24)
    else:
        path = f'{OUT}/tram-lod{q}.glb'; bake_ao(made, distance=2, samples=32, ground=0.0); bpy.ops.object.select_all(action='SELECT')
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_extras=True, export_animations=True, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_all_vertex_colors=False); print('EXPORT', path, os.path.getsize(path) // 1024)
