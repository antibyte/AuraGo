"""Builds the duel weapons (metres at figure scale, shaft along +Z = glTF +Y, cutting edge along X, origin = right hand).

    blender --background --factory-startup --python-exit-code 1 --python weapons.py -- <out dir>

Writes weapons.blend, weapons.glb and a look sheet. All textures are generated here.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index('--') + 1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = np.random.RandomState(7)
S = 256


# ------------------------------------------------------------------ textures
def noise(w, h, fx, fy, seed, octaves=4):
    r = np.random.RandomState(seed)
    out = np.zeros((h, w))
    amp = 1.0
    for o in range(octaves):
        gx, gy = max(2, int(fx * 2 ** o)), max(2, int(fy * 2 ** o))
        g = r.rand(gy, gx)
        y, x = np.mgrid[0:h, 0:w]
        u, v = x / w * gx, y / h * gy
        i, j = u.astype(int), v.astype(int)
        a, b = u - i, v - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        g00, g10 = g[j % gy, i % gx], g[j % gy, (i + 1) % gx]
        g01, g11 = g[(j + 1) % gy, i % gx], g[(j + 1) % gy, (i + 1) % gx]
        out += amp * ((g00 * (1 - a) + g10 * a) * (1 - b) + (g01 * (1 - a) + g11 * a) * b)
        amp *= 0.55
    out -= out.min()
    return out / out.max()


def image(name, arr, data=False):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    px = np.ones((h, w, 4), np.float32)
    px[:, :, :3] = np.clip(arr, 0, 1) if arr.ndim == 3 else np.clip(arr, 0, 1)[:, :, None]
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def normal_from(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-dx, -dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def mat(name, base, rough, metal, normal=None, emit=None, tint=(1, 1, 1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Metallic'].default_value = metal
    if isinstance(base, np.ndarray):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(name + '_col', base)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*base, 1)
    if isinstance(rough, np.ndarray):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(name + '_orm', np.dstack([np.ones_like(rough), rough, np.full_like(rough, metal)]), True)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    else:
        b.inputs['Roughness'].default_value = rough
    if normal is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(name + '_nrm', normal, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit[0], 1)
        b.inputs['Emission Strength'].default_value = emit[1]
    return m


def lerp3(a, b, t):
    return np.array(a)[None, None] * (1 - t[:, :, None]) + np.array(b)[None, None] * t[:, :, None]


grain = noise(S, S, 26, 2, 3) * 0.7 + noise(S, S, 60, 3, 4) * 0.3
WOOD = mat('wood', lerp3((.13, .070, .034), (.36, .215, .115), grain ** 1.3), 0.50 + 0.30 * (1 - grain), 0.0, normal_from(grain, 1.6))
DARKWOOD = mat('darkwood', lerp3((.045, .024, .015), (.17, .092, .050), grain ** 1.4), 0.45 + 0.30 * (1 - grain), 0.0, normal_from(grain, 1.6))
scr = noise(S, S, 70, 3, 5) * 0.6 + noise(S, S, 7, 9, 6) * 0.4
STEEL = mat('steel', lerp3((.50, .51, .53), (.80, .81, .83), noise(S, S, 14, 3, 8)), 0.17 + 0.24 * scr, 1.0, normal_from(scr, 0.35))
pit = noise(S, S, 9, 9, 11)
IRON = mat('iron', lerp3((.13, .13, .14), (.33, .33, .34), pit), 0.34 + 0.30 * pit, 1.0, normal_from(noise(S, S, 22, 22, 12), 1.8))
GOLD = mat('gold', lerp3((.62, .38, .10), (.98, .72, .27), noise(S, S, 6, 6, 9)), 0.20 + 0.22 * noise(S, S, 14, 14, 10), 1.0, normal_from(noise(S, S, 18, 18, 13), 0.7))
y, x = np.mgrid[0:S, 0:S] / S
wrap = np.abs(((y * 9 + x * 1.0) % 1) - 0.5) * 2
LEATHER = mat('leather', lerp3((.030, .014, .008), (.16, .080, .042), np.clip(1 - wrap ** 3, 0, 1) * (0.6 + 0.4 * noise(S, S, 20, 20, 14))), 0.62, 0.0, normal_from(np.sqrt(np.clip(1 - wrap ** 2, 0, 1)), 3.4))
weave = 0.5 + 0.25 * np.sin(x * 2 * math.pi * 32) * np.sin(y * 2 * math.pi * 32) + 0.25 * noise(S, S, 8, 8, 15)
ACCENT = mat('accent', lerp3((.42, .42, .42), (.95, .95, .95), weave), 0.75, 0.0, normal_from(weave, 0.8))
GEM = mat('gem', (.75, .88, 1.0), 0.08, 0.0, emit=((.65, .85, 1.0), 1.6))


# ------------------------------------------------------------------ geometry helpers
def finish(bm, name, material, smooth=True, sharp=35):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    if smooth:
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp):
                e.smooth = False
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material)
    scene.collection.objects.link(ob)
    return ob


def lathe(name, prof, material, seg=20, sx=1.0, sy=1.0, vscale=220.0, uscale=1.0, turn=0.0, sharp=35):
    """prof = [(z, r)] from bottom to top; caps are closed."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings = []
    for z, r in prof:
        rings.append([bm.verts.new((math.cos(turn + 2 * math.pi * i / seg) * r * sx, math.sin(turn + 2 * math.pi * i / seg) * r * sy, z)) for i in range(seg)])
    acc = [0.0]
    for (z0, r0), (z1, r1) in zip(prof, prof[1:]):
        acc.append(acc[-1] + math.hypot(z1 - z0, r1 - r0))
    for k in range(len(prof) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            for l, (u, v) in zip(f.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                l[uv].uv = (u / seg * uscale, acc[v] * vscale)
    for ring in (rings[0][::-1], rings[-1]):
        f = bm.faces.new(ring)
        for l in f.loops:
            l[uv].uv = (0.5 + l.vert.co.x * 150, 0.5 + l.vert.co.y * 150)
    return finish(bm, name, material, sharp=sharp)


def blade(name, stations, material, fuller=0.0, vscale=60.0):
    """stations = [(z, half width, half thickness)]; hexagonal section with a sunk fuller, the last one is the point."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rows = []
    for z, w, t in stations:
        pts = [(w, 0), (w * .52, t), (w * .20, t * (1 - fuller)), (-w * .20, t * (1 - fuller)), (-w * .52, t), (-w, 0),
               (-w * .52, -t), (-w * .20, -t * (1 - fuller)), (w * .20, -t * (1 - fuller)), (w * .52, -t)]
        rows.append([bm.verts.new((px, py, z)) for px, py in pts])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            for l in f.loops:
                l[uv].uv = (0.5 + l.vert.co.x * 90 + (0.3 if l.vert.co.y < 0 else 0), l.vert.co.z * vscale)
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return finish(bm, name, material, sharp=14)


def box(name, size, at, material, bevel=0.0003, seg=2, rot=None, taper=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if taper:
            k = 1 + taper * abs(v.co.x) / (size[0] / 2)
            v.co.y *= k
            v.co.z *= k
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=.6)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        for l in f.loops:
            c = l.vert.co
            l[uv].uv = ((c.y if ax == 0 else c.x) * 70 + .3, (c.y if ax == 2 else c.z) * 70 + .3)
    m = Matrix.Translation(at) @ (rot.to_4x4() if rot else Matrix.Identity(4))
    bm.transform(m)
    return finish(bm, name, material, sharp=40)


def tube(name, pts, radius, material, taper=None, seg=12, flat=1.0):
    """Sweeps a circle along points in the XZ plane."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    P = [Vector(p) for p in pts]
    rows, acc = [], 0.0
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        side = Vector((0, 1, 0))
        n = t.cross(side).normalized()
        r = radius * (taper(i / (len(P) - 1)) if taper else 1)
        rows.append(([bm.verts.new(p + (n * math.cos(a) + side * math.sin(a) * flat) * r) for a in [2 * math.pi * k / seg for k in range(seg)]], acc))
        if i < len(P) - 1:
            acc += (P[i + 1] - p).length
    for (a, va), (b, vb) in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            for l, (u, v) in zip(f.loops, ((i, va), (i + 1, va), (i + 1, vb), (i, vb))):
                l[uv].uv = (u / seg, v * 150)
    bm.faces.new(rows[0][0][::-1])
    bm.faces.new(rows[-1][0])
    return finish(bm, name, material)


def ball(name, r, at, material, seg=16, squash=1.0):
    prof = [(math.sin(a) * r * squash, max(1e-5, math.cos(a) * r)) for a in np.linspace(-math.pi / 2, math.pi / 2, 11)]
    ob = lathe(name, prof, material, seg=seg)
    ob.data.transform(Matrix.Translation(at))
    return ob


def ribbon(name, pts, width, material, thick=0.00008):
    """A thin hanging cloth strip: points give the centre line, width along the local side."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rows = []
    for i, (p, side) in enumerate(pts):
        p, s = Vector(p), Vector(side).normalized() * width / 2 * (1 - .25 * i / len(pts))
        rows.append((bm.verts.new(p - s), bm.verts.new(p + s)))
    for i in range(len(rows) - 1):
        f = bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
        for l, u in zip(f.loops, ((0, i), (1, i), (1, i + 1), (0, i + 1))):
            l[uv].uv = (u[0] * .5, u[1] * .12)
    g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    del g
    return finish(bm, name, material)


def join(name, parts, base, tip, extra=()):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    ob.location = (0, 0, 0)
    for n, at in ((name + '_base', base), (name + '_tip', tip), *extra):
        e = bpy.data.objects.new(n, None)
        e.empty_display_size = .002
        scene.collection.objects.link(e)
        e.parent = ob
        e.location = at
    return ob


# ------------------------------------------------------------------ spear
R = .00074
parts = [
    lathe('shaft', [(-.0205, R * .95), (-.010, R), (.010, R * 1.02), (.0300, R * .96), (.0445, R * .84)], WOOD, 16, vscale=60),
    lathe('butt', [(-.0225, .0001), (-.0222, .00050), (-.0205, R * 1.22), (-.0178, R * 1.22), (-.0175, R * 1.02)], IRON, 16),
    lathe('wrap1', [(-.0050, R * 1.0), (-.0047, R * 1.22), (.0047, R * 1.22), (.0050, R * 1.0)], LEATHER, 16, vscale=110),
    lathe('wrap2', [(.0120, R * 1.0), (.0123, R * 1.22), (.0222, R * 1.20), (.0225, R * 1.0)], LEATHER, 16, vscale=110),
    lathe('socket', [(.0385, R * 1.05), (.0388, R * 1.42), (.0397, R * 1.42), (.0400, R * 1.14), (.0440, R * .98), (.0462, .00050), (.0470, .00034)], STEEL, 16),
    blade('leaf', [(.0452, .00042, .00034), (.0468, .00095, .00040), (.0484, .00172, .00042), (.0502, .00196, .00040), (.0530, .00150, .00034), (.0560, .00072, .00026), (.0582, .00004, .00004)], STEEL, .28, 90),
    lathe('band', [(.0372, R * 1.0), (.0374, R * 1.30), (.0384, R * 1.30), (.0386, R * 1.0)], ACCENT, 16, vscale=150),
]
for s, ph in ((1, 0.0), (-1, 1.3)):
    parts.append(ribbon(f'pennon{s}', [((s * (.0008 + .0004 * k + .0003 * math.sin(k * .9 + ph)), .0004 * math.sin(k * 1.1 + ph), .0380 - .0013 * k), (.3, 1, .1 * math.sin(k + ph))) for k in range(7)], .0013, ACCENT))
join('spear', parts, (0, 0, .0455), (0, 0, .0582))


# ------------------------------------------------------------------ swords
def sword(name, guard_z, length, width, grip, guard, metal, royal):
    z0 = guard_z + .0006
    st = [(z0, width, .00046)]
    for k in np.linspace(.08, .86, 7):
        st.append((z0 + length * k, width * (1 - .34 * k), .00046 * (1 - .35 * k)))
    st += [(z0 + length * .95, width * .42, .00024), (z0 + length, .00004, .00004)]
    p = [blade('b', st, STEEL, .42, 26),
         blade('ricasso', [(z0 - .0004, width * 1.04, .00062), (z0 + .0040, width * 1.04, .00058), (z0 + .0052, width * .55, .00040)], metal, 0, 60),
         lathe('grip', [(guard_z - grip, .00062), (guard_z - grip * .75, .00080), (guard_z - grip * .5, .00086), (guard_z - grip * .2, .00078), (guard_z - .0003, .00070)], LEATHER, 16, sx=1.12, sy=.92, vscale=85),
         lathe('ring', [(guard_z - grip * .52 - .0005, .0008), (guard_z - grip * .52 - .0004, .00100), (guard_z - grip * .52 + .0004, .00100), (guard_z - grip * .52 + .0005, .0008)], metal, 16, sx=1.12, sy=.95),
         lathe('collar', [(guard_z - grip - .0007, .00055), (guard_z - grip - .0005, .00088), (guard_z - grip + .0003, .00088), (guard_z - grip + .0005, .0006)], metal, 16)]
    pz = guard_z - grip - .0020
    p.append(lathe('pommel', [(pz - .0016, .0002), (pz - .0014, .00080), (pz - .0006, .00140), (pz + .0004, .00150), (pz + .0011, .00105), (pz + .0014, .0006)], metal, 18, sy=.72))
    g = guard
    pts = [(x, 0, guard_z + (.0011 if royal else .0006) * (abs(x) / g) ** 2 * (1 if royal else 1.8)) for x in np.linspace(-g, g, 17)]
    p.append(tube('guard', pts, .00072, metal, taper=lambda u: .78 + .75 * abs(2 * u - 1) ** 3, seg=12, flat=.85))
    p.append(box('block', (.0040, .0020, .0019), (0, 0, guard_z), metal, .0003))
    if royal:
        for s in (-1, 1):
            p.append(ball('tip', .00115, (s * g, 0, guard_z + .0011), metal, 12))
            p.append(tube('lug', [(s * width * .8, 0, z0 + .0052), (s * width * 1.7, 0, z0 + .0060), (s * width * 2.2, 0, z0 + .0082)], .00042, metal, taper=lambda u: 1.15 - .95 * u, seg=8))
        for sy in (-1, 1):
            p.append(ball('gem', .00072, (0, sy * .0010, guard_z), GEM, 12))
            p.append(ball('gem2', .00058, (0, sy * .0010, pz), GEM, 12))
    return join(name, p, (0, 0, z0 + length * .12), (0, 0, z0 + length))


sword('longsword', .0050, .0620, .00200, .0170, .0092, IRON, False)
sword('greatsword', .0056, .0740, .00245, .0215, .0118, GOLD, True)

# ------------------------------------------------------------------ war hammer: a siege maul with a rook-like head
H = .00092
hz = .0400
parts = [
    lathe('haft', [(-.0310, H * .95), (-.02, H), (.02, H * 1.04), (.0350, H * 1.10), (.0462, H * 1.0)], DARKWOOD, 16, vscale=60),
    lathe('foot', [(-.0332, .0002), (-.0329, .0009), (-.0318, H * 1.45), (-.0296, H * 1.45), (-.0292, H * 1.0)], IRON, 16),
    lathe('grip1', [(-.0225, H), (-.0222, H * 1.18), (-.0085, H * 1.18), (-.0082, H)], LEATHER, 16, vscale=95),
    lathe('grip2', [(-.0045, H), (-.0042, H * 1.18), (.0060, H * 1.18), (.0063, H)], LEATHER, 16, vscale=95),
    lathe('collar', [(.0318, H), (.0321, H * 1.7), (.0338, H * 1.7), (.0348, H * 1.2)], IRON, 16),
    box('core', (.0098, .0076, .0080), (0, 0, hz), IRON, .0007, 3),
    lathe('cap', [(hz + .0038, .0022), (hz + .0046, .0022), (hz + .0052, .0012), (hz + .0076, .00065), (hz + .0098, .00004)], STEEL, 16),
]
for s in (-1, 1):
    parts.append(box('face', (.0030, .0098, .0102), (s * .0058, 0, hz), STEEL, .0008, 3))
    parts.append(box('neck', (.0016, .0068, .0072), (s * .0044, 0, hz), GOLD, .0003))
    for dy in (-.0031, 0, .0031):                                   # merlons of a tower on both striking faces
        for dz in (-.0033, 0, .0033):
            if dy or dz:
                parts.append(box('stud', (.0014, .0019, .0020), (s * .0076, dy, hz + dz), STEEL, .00035, 2))
for s in (-1, 1):
    parts.append(box('lang', (.0016, .0004, .0150), (0, s * .00105, .0290), IRON, .00012))
parts.append(lathe('band', [(.0212, H * 1.02), (.0214, H * 1.25), (.0226, H * 1.25), (.0228, H * 1.02)], ACCENT, 16, vscale=150))
join('warhammer', parts, (0, 0, hz - .004), (0, 0, hz + .004), (('warhammer_face', (.0084, 0, hz)),))

# ------------------------------------------------------------------ crozier
C = .00078
top = .0420
spiral = []
for u in np.linspace(0, 1, 46):
    a = math.radians(-180 + 560 * u)
    r = .0084 * (1 - u) ** .85 + .0016
    spiral.append((.0084 + .0016 + math.cos(a) * r - .0, 0, top + .0105 + math.sin(-a) * r * 1.0))
stem = [(0, 0, z) for z in np.linspace(.0380, top + .0088, 7)]
parts = [
    lathe('staff', [(-.0480, C * .9), (-.02, C), (.02, C), (.0385, C * 1.05)], DARKWOOD, 16, vscale=60),
    lathe('ferrule', [(-.0505, .0002), (-.0500, .0007), (-.0480, C * 1.35), (-.0445, C * 1.35), (-.0440, C)], GOLD, 16),
    lathe('knop', [(.0340, C), (.0344, C * 1.6), (.0352, C * 1.6), (.0358, C * 1.15), (.0366, .0019), (.0376, .0023), (.0386, .0019), (.0394, C * 1.15), (.0400, C * 1.7), (.0406, C * 1.2)], GOLD, 18),
    lathe('ring1', [(-.0075, C), (-.0073, C * 1.35), (-.0063, C * 1.35), (-.0061, C)], GOLD, 16),
    lathe('ring2', [(.0061, C), (.0063, C * 1.35), (.0073, C * 1.35), (.0075, C)], GOLD, 16),
    tube('crook', stem + spiral[1:], .00105, GOLD, taper=lambda u: 1.12 - .62 * u, seg=12),
    ball('gem', .0024, (spiral[-1][0] - .0004, 0, spiral[-1][2]), GEM, 18),
]
for i in range(9, 40, 5):                                             # leaves on the outside of the crook
    p, q = Vector(spiral[i]), Vector(spiral[i + 1])
    c = Vector((.0100, 0, top + .0105))
    o = (p - c).normalized()
    parts.append(tube(f'leaf{i}', [p + o * .0006 + (q - p) * 0, p + o * .0013 + (q - p) * .25, p + o * .0018 + (q - p) * .7, p + o * .0020 + (q - p) * 1.25, p + o * .0018 + (q - p) * 1.75], .00066, GOLD, taper=lambda u: 1.0 - .72 * u * u, seg=8, flat=1.5))
parts.append(lathe('band', [(.0300, C * 1.02), (.0302, C * 1.30), (.0316, C * 1.30), (.0318, C * 1.02)], ACCENT, 16, vscale=150))
join('crozier', parts, (0, 0, .034), (.010, 0, top + .0105), (('crozier_gem', (spiral[-1][0] - .0004, 0, spiral[-1][2])), ('crozier_foot', (0, 0, -.0505))))

for o in list(scene.objects):
    if o.type == 'MESH':
        o.data.validate()
print('TRIS', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH'})
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'weapons.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'weapons.glb'), export_format='GLB', export_image_format='WEBP', export_image_quality=82,
                          export_animations=False, export_apply=False, export_yup=True)
print('GLB', os.path.getsize(os.path.join(OUT, 'weapons.glb')))

# ------------------------------------------------------------------ look sheet
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 24
scene.render.resolution_x, scene.render.resolution_y = 1500, 1100
w = bpy.data.worlds.new('w')
scene.world = w
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (.30, .32, .36, 1)
for i, n in enumerate(('spear', 'longsword', 'greatsword', 'warhammer', 'crozier')):
    scene.objects[n].location = ((i - 2) * .022, 0, 0)
    scene.objects[n].rotation_euler = (0, 0, math.radians(24))
for loc, e, sz in (((.12, -.16, .16), .55, .09), ((-.2, -.10, .02), .22, .12), ((.0, .2, .12), .45, .05)):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size = e, sz
    lo = bpy.data.objects.new('l', l)
    lo.location = loc
    lo.rotation_euler = (Vector((0, 0, .01)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(lo)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
cam.data.type, cam.data.ortho_scale, cam.data.clip_start = 'ORTHO', .15, .001
cam.location = (0, -.4, .012)
cam.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.filepath = os.path.join(OUT, 'weapons.png')
bpy.ops.render.render(write_still=True)
