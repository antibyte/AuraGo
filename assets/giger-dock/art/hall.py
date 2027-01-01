"""Builds the dock in Blender: nave with displaced relief, banks, floor, cradle, hanging spines, hoses, lamps, craft."""
import math, os
import bpy, numpy as np
from mathutils import Matrix, Vector
import scene as s, mats
W = os.environ['DOCK_WORK'] + '/'                              # set by build.py
EYE, FOV, HORIZON = (0., -20., 4.2), 56., .56              # level camera with a shifted picture; the floor is z = 0
CRAFT = Vector((3.9, 2.2, 5.35))
POSE = Matrix.Rotation(math.radians(19), 4, 'X') @ Matrix.Rotation(math.radians(-36), 4, 'Z') @ Matrix.Rotation(math.radians(3), 4, 'X')
P = {}
SUN = {'sunR': (-.92, -.36, -.60), 'sunL': (.90, -.40, -.66)}


def panels():
    if not P:
        P.update(np.load(W + 'panels.npz'))
    return P


def curve(points, n):
    """Centripetal spline through points, resampled by arc length: positions and lengths."""
    p = np.array(points, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 60, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2]); q = np.array(out); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    u = np.linspace(0, l[-1], n)
    return np.stack([np.interp(u, l, q[:, k]) for k in range(q.shape[1])], 1), l[-1]


def frames(c):
    """Rotation minimising frames along a curve: tangent, side, up."""
    t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    a = np.array([0, 1., 0]) if abs(t[0, 1]) < .8 else np.array([1., 0, 0])
    v = a - t[0] * a.dot(t[0]); v /= np.linalg.norm(v); U = [v]
    for i in range(1, len(c)):
        v = U[-1] - t[i] * U[-1].dot(t[i]); U.append(v / np.linalg.norm(v))
    U = np.array(U); return t, np.cross(t, U), U


def sheet(name, pos, mat, drop=None, wrap=False, aux=None):
    """Regular grid of points to a smooth mesh; drop: mask of points that open a hole."""
    h, w = pos.shape[:2]; idx = np.arange(h * w).reshape(h, w)
    a = idx[:-1] if wrap else idx[:-1, :-1]; r = np.roll(idx, -1, 1)
    q = np.stack([idx[:-1], r[:-1], r[1:], idx[1:]], -1).reshape(-1, 4) if wrap else np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    if drop is not None:
        q = q[~drop.ravel()[q].any(1)]
    me = bpy.data.meshes.new(name); me.vertices.add(h * w); me.vertices.foreach_set('co', pos.astype(np.float32).ravel())
    me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.astype(np.int32).ravel())
    me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32)); me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); me.materials.append(mat)
    if aux is not None:
        me.attributes.new('aux', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', aux.astype(np.float32).ravel())
    return me


def put(me, M=Matrix(), name=None):
    o = bpy.data.objects.new(name or me.name, me); o.matrix_world = M; bpy.context.collection.objects.link(o); return o


def tile(h, n, u):
    """Samples a height field with mirrored repeats; u in tiles."""
    m = np.abs((u + 1) % 2 - 1) if False else np.where(np.floor(u) % 2 == 0, u % 1, 1 - u % 1)
    return np.clip(m * (n - 1), 0, n - 1)


def sample(h, v, u):
    y, x = tile(h, h.shape[0], v), tile(h, h.shape[1], u); i, j = y.astype(int), x.astype(int); a, b = y - i, x - j
    i1, j1 = np.minimum(i + 1, h.shape[0] - 1), np.minimum(j + 1, h.shape[1] - 1)
    return (h[i, j] * (1 - a) + h[i1, j] * a) * (1 - b) + (h[i, j1] * (1 - a) + h[i1, j1] * a) * b


SECTION = [(11.6, -.4), (12.9, 5.), (13.3, 11.), (11.9, 17.5), (8.6, 23.2), (4.2, 27.), (0, 28.6)]


def bay(kind, mat, width, res):
    """One bay of wall and vault, right side; y 0..width."""
    nv = int(res * 42 / width); nu = res
    c, L = curve(SECTION, nv); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    nrm = np.stack([-t[:, 1], t[:, 0]], 1); nrm *= np.sign((nrm * (np.array([0, 9]) - c)).sum(1))[:, None]
    l = np.linspace(0, L, nv); V, U = np.meshgrid(l, np.linspace(0, 1, nu), indexing='ij')
    f = panels(); wall = f['wall1' if kind == 'A' else 'wall2']; per = width * 1.5
    h = sample(wall, 1 - V / per, U)
    up = np.clip((V - 24.5) / 2.5, 0, 1); up = up * up * (3 - 2 * up)
    vh = sample(f['vault'], U * 1.0 + .5, V / (width * 1.5) + .17)
    amp = 1.15 if kind == 'A' else .85
    rib = np.exp(-((U - .5) / .16) ** 2) if kind == 'A' else np.exp(-(np.minimum(U, 1 - U) / .07) ** 2) * .4
    d = (h * amp + rib * (.9 + .5 * np.sin(V * .9) ** 2) * (1 - .35 * up)) * (1 - up) + (vh * .9 + rib * .9) * up
    d += .05 * (sample(f['skin'], V / 2.2, U * width / 2.2) - .5)
    drop = (up > .55) & (vh < .10) & (rib < .55)
    if kind == 'B':                                          # lancet windows of bone lace between the arches
        zc, hh = 12.6, 6.6; z = c[:, None, 1] * np.ones((1, nu)); e = np.abs(z - zc) / hh; wid = .385 * np.sqrt(np.clip(1 - e ** 2.6, 0, 1))
        m = np.clip((wid - np.abs(U - .5)) / .035, -1, 2); inside = m > 0
        d = np.where(m > -1, d * np.clip(-m, 0, 1) + (1 - np.clip(-m, 0, 1)) * .62 + .34 * np.exp(-(m / .55) ** 2), d)
        lace = sample(f['skin'], V / 7.5, U * width / 7.5); bars = np.exp(-(np.abs(U - .5 + .05 * np.sin(V * 1.1)) / .022) ** 2) + np.exp(-(np.abs((V + 2.4 * np.abs(U - .5)) % 2.6 - 1.3) / .11) ** 2)
        d = np.where(inside & (m > .4), .42 + .22 * np.clip(bars, 0, 1) + .12 * lace, d)
        drop = drop | (inside & (m > .55) & (lace < .76) & (bars < .5))
    pos = np.zeros(d.shape + (3,)); pos[..., 0] = c[:, None, 0] + nrm[:, None, 0] * d; pos[..., 2] = c[:, None, 1] + nrm[:, None, 1] * d; pos[..., 1] = U * width
    return sheet('bay' + kind, pos, mat, drop)


def tube(points, radius, mat, rings=0, n=700, around=40, taper=None, name='hose', depth=.13):
    c, L = curve(points, n); t, a, b = frames(c); q = np.linspace(0, 1, n)
    r = np.full(n, radius) if taper is None else radius * taper(q)
    if rings:
        w = np.cos(q * L * rings * 2 * math.pi); r = r * (1 + depth * np.sign(w) * np.abs(w) ** .6)
    th = np.linspace(0, 2 * math.pi, around, endpoint=False)
    pos = c[:, None] + (a[:, None] * np.cos(th)[None, :, None] + b[:, None] * np.sin(th)[None, :, None]) * r[:, None, None]
    return put(sheet(name, pos[:, ::-1], mat, wrap=True)), (c, t, a, b)


def bend(src, points, mat, name, scale=1., roll=0., twist=0.):
    """Bends a part that was modelled along x around a curve."""
    d = np.load(src); p = d['p'].astype(float) * scale; c, L = curve(points, 900); t, a, b = frames(c); k = np.clip(p[:, 0] / L, 0, 1) * 899
    i = np.minimum(k.astype(int), 898); w = (k - i)[:, None]
    C, A, B = (q[i] * (1 - w) + q[i + 1] * w for q in (c, a, b)); g = roll + twist * k / 899
    y, z = p[:, 1] * np.cos(g) - p[:, 2] * np.sin(g), p[:, 1] * np.sin(g) + p[:, 2] * np.cos(g)
    o = s.mesh(src, mat, name); q = C + B * y[:, None] + A * z[:, None]
    me = o.data; me.attributes.remove(me.attributes['custom_normal']) if 'custom_normal' in me.attributes else None
    me.vertices.foreach_set('co', q.astype(np.float32).ravel()); me.update()
    # the frame may mirror the part; keep the faces outwards
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); v = bm.calc_volume(signed=True)
    if v < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free(); return o


def build(res=520, movers=True, hall=True):
    """Returns the objects in groups: hall, movers (craft, hoses, cradle)."""
    M = dict(pearl=mats.pearl(), lens=mats.smoked(), belly=mats.dark('belly'), light=mats.glow(strength=1.6), cabin=mats.seat(), bone=mats.bone(), dark=mats.dark(),
             rubber=mats.rubber(), egg=mats.glow((1., .42, .10), 9.), ivory=mats.bone('ivory', .55), bronze=mats.dark('bronze', 1., (.055, .047, .036), .9), floor=mats.floor())
    G = {'hall': [], 'movers': [], 'craft': [], 'lamps': []}
    f = panels()
    if hall:
        A, B = bay('A', M['dark'], 7., res), bay('B', M['dark'], 7., res)
        for i in range(-5, 12):
            for side in (1, -1):
                S = Matrix.Diagonal((side, 1, 1, 1))
                G['hall'] += [put(A if i % 2 else B, Matrix.Translation((0, i * 7., 0)) @ S)]
        # arches: a chain of vertebrae with hoses at both sides, every second bay
        vm = s.mesh(W + 'm-vert.npz', M['ivory'], 'vert').data; bpy.data.objects.remove(bpy.data.objects['vert'])
        c, L = curve([(x * (1 - 1.75 / 13.), z * .955 + .3) for x, z in SECTION], 400); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
        n = 31; st = L / n
        for i in range(-4, 11, 2):
            y = (i + 1) * 7. + 3.5
            for side in (1, -1):
                for k in range(n + 1):
                    j = min(int(k / n * 399), 399); ang = math.atan2(t[j, 0], t[j, 1])
                    T = Matrix.Translation((side * c[j, 0], y, c[j, 1])) @ Matrix.Rotation(side * ang, 4, 'Y') @ Matrix.Rotation(math.pi / 2 * (1 + side), 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Z')
                    G['hall'].append(put(vm, T @ Matrix.Scale(st * 1.16 * (1 - .25 * k / n), 4) @ Matrix.Diagonal((1.25, 1.25, 1.04, 1))))
        for dy, r, off in ((.95, .17, .62), (-.95, .17, .62), (1.45, .10, .9), (-1.45, .10, .9)):
            h = tube([(x * (1 - (1.75 - off) / 13.), dy + .12 * math.sin(z * .7), z * (.955 + off * .02) + .2) for x, z in SECTION], r, M['rubber'], 4.5, 2600, 20, name='arch hose', depth=.16)[0]
            me = h.data; bpy.data.objects.remove(h); G.setdefault('pulse', []).append(me) if r < .12 else None
            for i in range(-4, 11, 2):
                for side in (1, -1):
                    G['hall'].append(put(me, Matrix.Translation((0, (i + 1) * 7. + 3.5, 0)) @ Matrix.Diagonal((side, 1, 1, 1))))
        # the far end: a screen of bone in front of the light
        n = 900; u = np.linspace(-1, 1, n); V, U = np.meshgrid(u, u, indexing='ij'); h = sample(f['vault'], (V + 1) * .62 + .05, (U + 1) * .5)
        G['hall'].append(put(sheet('screen', np.stack([U * 14, 58 - h * 2.2, 14 + V * 15], -1), M['dark'], h < .10)))
        for k in range(20):                                    # the keel of the screen, a giant spine
            G['hall'].append(put(vm, Matrix.Translation((0, 54.6 + .5 * math.sin(k * .5), 1. + k * 1.55)) @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(1.75, 4)))
        # banks with the frieze on the side that faces the water
        n = 3200; U = np.linspace(0, 11, n); prof = np.array([(0, -.5), (0, 1.0), (.25, 1.22), (1.2, 1.28), (4.5, 1.30)]); pc, pl = curve(prof, 260); V = np.linspace(0, 1, 260)
        h = sample(f['frieze'], np.clip(1.18 - V[:, None] * 2.45, 0, 1) * np.ones((1, n)), np.ones((260, 1)) * U[None]); fade = np.clip((.50 - V) / .12, 0, 1)[:, None]
        pos = np.zeros((260, n, 3)); pos[..., 0] = pc[:, None, 0] - h * .34 * fade; pos[..., 2] = pc[:, None, 1]; pos[..., 1] = U * 7.
        pos[..., 2] += (1 - fade) * .05 * sample(f['floor'], V[:, None] * np.ones((1, n)) * 1.0, np.ones((260, 1)) * U[None] * 1.5)
        bank = sheet('bank', pos[::-1], M['bronze'])
        for side in (1, -1):
            G['hall'].append(put(bank, Matrix.Translation((side * 8.3, -34, 0)) @ Matrix.Diagonal((side, 1, 1, 1))))
        # floor: wet plates
        n = 900; u = np.linspace(0, 1, n); V, U = np.meshgrid(u, u, indexing='ij'); pos = np.stack([(U - .5) * 17.6, -34 + V * 104, .035 * (sample(f['floor'], V * 14.2, U * 2.4) - .62)], -1)
        G['hall'].append(put(sheet('floor', pos, M['floor'])))
        # hanging spines
        for x, y, z0, n, k, lean in ((-5.6, 6., 8.6, 22, 1.05, .6), (-8.6, 17., 9.5, 20, 1.0, -.4), (8.4, 20., 11., 18, 1.05, -.5), (.6, 33., 14.5, 16, 1.0, .3)):
            for i in range(n):
                q = i / n; zz = z0 + i * .86 * k * 1.0; sc = k * (.45 + .55 * min(1, q * 3.2))
                G['hall'].append(put(vm, Matrix.Translation((x + lean * math.sin(q * 3.), y + .4 * math.sin(q * 4 + x), zz)) @ Matrix.Rotation(.12 * math.cos(q * 3), 4, 'Y') @ Matrix.Rotation(i * .10 + x, 4, 'Z') @ Matrix.Scale(sc, 4) @ Matrix.Diagonal((1, 1, k / sc, 1))))
        # lamps on the banks
        pm = s.mesh(W + 'm-pod.npz', M['bronze'], 'pod').data; em = s.mesh(W + 'm-egg.npz', M['egg'], 'egg').data
        for o in ('pod', 'egg'):
            bpy.data.objects.remove(bpy.data.objects[o])
        for side in (1, -1):
            for y in (-5.5, 1.5, 8.5, 15.5, 22.5, 29.5, 36.5):
                T = Matrix.Translation((side * 8.75, y, 1.27)) @ Matrix.Scale(.95, 4)
                G['hall'].append(put(pm, T)); G['lamps'].append(put(em, T))
    if movers:
        cr = Matrix.Translation(CRAFT) @ POSE
        for n in ('shell', 'lens', 'belly', 'light', 'cabin'):
            o = s.mesh(W + f'm-{n}.npz', M[{'shell': 'pearl'}.get(n, n)], n); o.matrix_world = cr; G['craft'].append(o)
        # cradle: two pairs of horns that close around the craft
        H = W + 'm-horn.npz'
        for name, pts, k, roll in (
                ('hornL1', [(-3.3, 6.2, -.25), (-5.0, 5.9, 3.8), (-4.9, 5.0, 8.0), (-2.6, 3.8, 11.8), (1.6, 3.0, 13.4)], 1.10, 1.57),
                ('hornL2', [(-1.3, 13., -.25), (-2.9, 12.8, 3.8), (-2.6, 12.2, 7.8), (-.4, 11.6, 11.0), (3.2, 11.2, 12.2)], 1.06, 1.57),
                ('hornR1', [(9.3, 5.6, .9), (11.0, 5.4, 4.6), (11.2, 5.0, 8.8), (9.2, 4.4, 12.6), (5.2, 3.8, 14.2)], 1.16, -1.57),
                ('hornR2', [(8.3, 13.6, .7), (9.9, 13.4, 4.2), (9.9, 13.0, 8.2), (8.2, 12.4, 11.4), (5.0, 12., 12.6)], 1.06, -1.57)):
            G['hall'].append(bend(H, pts, M['bone'], name, k, roll))
        # supply hoses from the banks to the sockets
        for i, (sock, base, sag) in enumerate((((1.05, 1.3), (8.9, 3.4, .9), 1.), ((1.5, -1.1), (6.9, -3.3, -1.7), .12), ((-1.05, 1.3), (-.6, 9.5, .2), 1.), ((-1.5, -1.1), (-3.3, 5.4, 1.0), 1.))):   # HOSES in giger-dock-scene.js
            a = cr @ Vector((sock[0], sock[1], -.62)); b = cr @ Vector((sock[0], sock[1], -1.35)); e = Vector(base)
            m1 = b.lerp(e, .35) + Vector((0, 0, -1.5 * sag)); m2 = b.lerp(e, .72) + Vector((0, 0, -1.25 * sag))
            G['movers'].append(tube([tuple(v) for v in (a, b, m1, m2, e)], .20, M['rubber'], 9, 900, 40, name=f'hose{i}')[0]); G.setdefault('hosepaths', []).append([tuple(v) for v in (a, b, m1, m2, e)])
    return G, M


def lights(only=None):
    """Light groups; each call lights one of them."""
    for o in [o for o in bpy.data.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    on = lambda n: only is None or n in only
    s.world((0, 0, 0), 0.)
    for name, side in (('sunR', -1), ('sunL', 1)):
        if on(name):
            l = bpy.data.lights.new('sun', 'SUN'); l.energy = 14.; l.angle = math.radians(1.0); l.color = (1, 1, 1); o = bpy.data.objects.new('sun', l); bpy.context.collection.objects.link(o)
            o.rotation_euler = Vector(SUN[name]).to_track_quat('-Z', 'Y').to_euler()
    if on('key'):
        for loc, at, sz, e, col, sy in (((1.5, -3., 24.), (4., 2., 4.), 6., 5200, (.93, .97, 1.), 11.), ((-8.5, -13., 12.), (4., 2., 5.), 2.2, 420, (.86, .93, 1.), 8.)):
            o = s.area(loc, at, sz, e, col, sy); o.data.shape = 'ELLIPSE'
    if on('fill'):
        s.world((.50, .60, .66), .16)
        s.area((0, 72., 14.), (0, 0, 10.), 30., 16000, (.80, .92, 1.), 30.)
    glow = on('amber')
    for m, e in (('glow', 1.6), ('glow.001', 9.)):
        if m in bpy.data.materials:
            bpy.data.materials[m].node_tree.nodes['Emission'].inputs[1].default_value = e if glow else 0.


VIEWS = {'wide': dict(eye=EYE, fov=FOV, horizon=HORIZON), 'tall': dict(eye=(3.5, -29., 4.2), fov=25., horizon=.60)}


def view(w, h, kind='wide'):
    v = VIEWS[kind]; EYE, FOV, HORIZON = v['eye'], v['fov'], v['horizon']
    c = s.camera(EYE, (EYE[0], EYE[1] + 1, EYE[2]), FOV); c.data.sensor_fit = 'HORIZONTAL'; c.data.angle = math.radians(FOV)
    c.data.shift_y = (HORIZON - .5) * h / w; return c
