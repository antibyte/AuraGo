"""Rig, animate and export the giant Aura Drift spider (ui/3d/aura-drift/landmarks-v1/spider.glb).

    blender --background --factory-startup --python-exit-code 1 --python assets/aura-drift/landmarks/spider_rig.py -- \
        --raw <dir with spider_b.glb> [--review <dir>] [--stage analyze|build]

VARCO rigs only humanoids and quadrupeds, so the eight-legged rig is authored here:
1. import the raw mesh, turn its front to +X (Blender; glTF +X), scale to a 20 m leg span, decimate;
2. find the legs: geodesic distance from the top of the cephalothorax; the body is a measured disc (cephalothorax),
   an ellipsoid (abdomen) and a head box (landmarks.json spider.body); every vertex outside the body belongs to the
   leg through whose gate (the exit point of a foot's shortest path) its own shortest path leaves the body; feet are
   the long geodesic extremes; the centre line is the centroid of each geodesic band of a leg; knee = highest centre,
   ankle = strongest bend after it. VARCO dropped spider_b's front-left leg: the unpaired leg is mirrored (with UVs);
3. bones: root > body > thorax / abdomen, three bones per leg (femur, tibia, tarsus) under the thorax;
4. weights: bands along each leg (blends at knee and ankle, thorax at the hip), thorax/abdomen split at the waist;
5. clips walk (in place, alternating tetrapod gait), idle and rear, authored with IK foot targets and baked to FK;
6. export with WebP textures; rig.json records joints and the measured walk speed.
"""
import argparse
import heapq
import json
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

SPEC = common.ROSTER['spider']
BODY = SPEC['body']
CEPH = Vector(BODY['ceph'])
AB_C, AB_R = Vector(BODY['abdomen']['centre']), Vector(BODY['abdomen']['radii'])
HEAD = BODY['head_box']
WAIST_X = BODY['waist_x']
FPS = 30
WALK_FRAMES, IDLE_FRAMES, REAR_FRAMES = 30, 90, 48
DUTY = 0.56           # stance share of the cycle
SPEED = 5.0           # ground speed of the walk clip in m/s (a planted foot slides back at this speed)
STEP = SPEED * DUTY * WALK_FRAMES / FPS   # distance a foot slides during its stance
LIFT = 1.1            # swing height of a foot
ZMAX = 0.3            # feet are below this share of the height
SUPPRESS = 0.3        # a found foot suppresses this share of the span (its own leg) on the surface
GATE_R = 1.7          # an exit point belongs to the leg whose gate is nearest, within this radius
BIN = 0.35            # geodesic band width for leg centre lines
BLEND = 0.45          # half width of the weight blend at knee and ankle
DEBUG = bool(os.environ.get('SPIDER_DEBUG'))

parser = argparse.ArgumentParser()
parser.add_argument('--raw', required=True)
parser.add_argument('--review', default='')
parser.add_argument('--stage', default='build', choices=['analyze', 'build'])
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 1. mesh
def prepare():
    common.reset()
    raw = Path(args.raw) / (SPEC['raw'] + '.glb')
    mesh = common.import_raw(raw)
    common.place(mesh, SPEC['yaw'], *SPEC['size'])
    common.decimate(mesh, SPEC['triangles'])
    mesh.name = 'spider-body'
    return mesh, raw


# ---------------------------------------------------------------- 2. analysis
def graph(mesh):
    verts = [v.co.copy() for v in mesh.data.vertices]
    adj = [[] for _ in verts]
    for e in mesh.data.edges:
        a, b = e.vertices
        d = (verts[a] - verts[b]).length
        adj[a].append((b, d))
        adj[b].append((a, d))
    return verts, adj


def dijkstra(adj, seed, limit=math.inf):
    dist = {seed: 0.0}
    pred = {seed: -1}
    heap = [(0.0, seed)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist[u]:
            continue
        for v, w in adj[u]:
            nd = d + w
            if nd < limit and nd < dist.get(v, math.inf):
                dist[v] = nd
                pred[v] = u
                heapq.heappush(heap, (nd, v))
    return dist, pred


def inside_body(p):
    if p.z > BODY['floor'] and math.hypot(p.x - CEPH.x, p.y - CEPH.y) < BODY['hip_radius']:
        return True
    q = p - AB_C
    if (q.x / AB_R.x) ** 2 + (q.y / AB_R.y) ** 2 + (q.z / AB_R.z) ** 2 < 1.0:
        return True
    return HEAD[0] <= p.x <= HEAD[1] and abs(p.y) < HEAD[2] and p.z > HEAD[3]


def analyse(mesh):
    verts, adj = graph(mesh)
    lo, hi = common.bounds(mesh)
    height = hi.z - lo.z
    span = max(hi.x - lo.x, hi.y - lo.y)
    near = [i for i, p in enumerate(verts) if math.hypot(p.x - CEPH.x, p.y - CEPH.y) < 1.0]
    seed = max(near, key=lambda i: verts[i].z)
    dmap, pmap = dijkstra(adj, seed)
    dist = [dmap.get(i, math.inf) for i in range(len(verts))]
    pred = [pmap.get(i, -1) for i in range(len(verts))]
    inside = [inside_body(p) for p in verts]
    order = sorted((i for i in range(len(verts)) if math.isfinite(dist[i])), key=lambda i: dist[i])
    exitv = [-1] * len(verts)
    for v in order:
        if inside[v]:
            continue
        p = pred[v]
        exitv[v] = v if p == -1 or inside[p] else exitv[p]
    # feet: geodesic extremes outside the body; each suppresses its own leg; legs are the long ones
    suppressed = set()
    extremes = []
    for i in sorted((i for i in order if not inside[i] and verts[i].z < ZMAX * height), key=lambda i: -dist[i]):
        if i in suppressed:
            continue
        extremes.append(i)
        if DEBUG:
            print('EXTREME', i, round(dist[i], 2), [round(c, 2) for c in verts[i]], flush=True)
        if len(extremes) == 12:
            break
        suppressed.update(dijkstra(adj, i, SUPPRESS * span)[0])
    tips = [i for i in extremes if dist[i] >= 0.75 * dist[extremes[0]]]
    assert len(tips) in (7, 8), f'found {len(tips)} legs'
    gates = [exitv[t] for t in tips]
    label = [None] * len(verts)
    for v in order:
        if inside[v] or exitv[v] < 0:
            continue
        e = verts[exitv[v]]
        best = min(range(len(tips)), key=lambda k: (verts[gates[k]] - e).length)
        if (verts[gates[best]] - e).length < GATE_R:
            label[v] = best
    legs = []
    for k, tip in enumerate(tips):
        g0 = dist[gates[k]]
        bands = {}
        for v in order:
            if label[v] == k:
                bands.setdefault(int((dist[v] - g0) / BIN), []).append(verts[v])
        line = []
        for b in sorted(bands):
            pts = bands[b]
            if len(pts) >= 3 and (dist[tip] - g0) - (b + 0.5) * BIN > 0.2:
                line.append(((b + 0.5) * BIN, sum(pts, Vector()) / len(pts)))
        line.append((dist[tip] - g0, verts[tip].copy()))
        print('LEG', k, [round(c, 2) for c in verts[tip]], 'gate', [round(c, 2) for c in verts[gates[k]]],
              'labelled', sum(1 for x in label if x == k), 'line', len(line), flush=True)
        assert len(line) >= 5, 'leg centre line too short'
        leg = joints_of(line)
        leg.update({'index': k, 'tip_vertex': tip, 'gate': gates[k], 'g0': g0, 'mirror_of': None})
        legs.append(leg)
    info = {'span': span, 'height': height, 'seed': seed, 'verts': verts, 'dist': dist, 'label': label,
            'legs': legs}
    name_legs(info)
    return info


def joints_of(line):
    """line: [(relative geodesic distance, centre)] from the hip to the tip."""
    pts = [c for _, c in line]
    ds = [d for d, _ in line]
    n = len(pts)
    knee = max(range(1, max(2, n * 3 // 4)), key=lambda i: pts[i].z)
    a, b = pts[knee], pts[-1]
    ab = b - a

    def off(p):
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        return (p - (a + ab * t)).length
    tail = list(range(knee + 1, n - 1))
    ankle = max(tail, key=lambda i: off(pts[i])) if tail else n - 2
    if not tail or off(pts[ankle]) < 0.3:
        ankle = min(n - 2, knee + max(1, int((n - 1 - knee) * 0.55)))
    hip = pts[0]
    return {'line': pts, 'd': ds, 'hip': hip.copy(), 'knee': pts[knee].copy(), 'ankle': pts[ankle].copy(),
            'tip': pts[-1].copy(), 'dk': ds[knee], 'da': ds[ankle], 'dt': ds[-1],
            'side': 'L' if hip.y > 0 else 'R'}


def mirrored(p):
    return Vector((p.x, -p.y, p.z))


def name_legs(info):
    legs = info['legs']
    sides = {s: sorted([l for l in legs if l['side'] == s], key=lambda l: -l['hip'].x) for s in 'LR'}
    if len(legs) == 7:
        short = 'L' if len(sides['L']) == 3 else 'R'
        full = 'R' if short == 'L' else 'L'
        assert len(sides[short]) == 3 and len(sides[full]) == 4
        # the full-side leg whose mirrored tip has no partner on the short side is copied across
        gap = max(sides[full], key=lambda l: min((mirrored(l['tip']) - o['tip']).length for o in sides[short]))
        copy = {key: (mirrored(val) if isinstance(val, Vector) else val) for key, val in gap.items()}
        copy['line'] = [mirrored(p) for p in gap['line']]
        copy.update({'side': short, 'mirror_of': gap['index'], 'index': len(legs)})
        legs.append(copy)
        sides[short] = sorted(sides[short] + [copy], key=lambda l: -l['hip'].x)
    for s in 'LR':
        assert len(sides[s]) == 4, f'{s} has {len(sides[s])} legs'
        for n, leg in enumerate(sides[s]):
            leg['name'] = f'leg{n + 1}.{s}'


def mirror_leg(mesh, info):
    """Copy the faces of the source leg to the other side (mirror y) with UVs; open ends are pulled into the body."""
    import bmesh
    copies = [l for l in info['legs'] if l['mirror_of'] is not None]
    if not copies:
        return
    leg = copies[0]
    src = leg['mirror_of']
    label = info['label']
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.verts.ensure_lookup_table()
    uv = bm.loops.layers.uv.active
    # the source leg's faces: mostly labelled with it, or close to its centre line (extended 1.2 m into the body),
    # never in the head box and never touching another leg; this closes the label holes at the base and the knee
    source = info['legs'][src]
    hip = source['line'][0]
    inward = Vector((CEPH.x - hip.x, CEPH.y - hip.y, 0.0)).normalized()
    line = [hip + inward * 1.2] + source['line']

    def near_line(p):
        best = math.inf
        for a, b in zip(line, line[1:]):
            ab = b - a
            t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.length_squared)))
            best = min(best, (p - (a + ab * t)).length)
        return best

    faces = []
    for f in bm.faces:
        labs = [label[v.index] for v in f.verts]
        if any(l is not None and l != src for l in labs):
            continue
        c = f.calc_center_median()
        if HEAD[0] <= c.x <= HEAD[1] and abs(c.y) < HEAD[2]:
            continue
        if labs.count(src) >= 2 or ((c - hip).length < 6.0 and near_line(c) < 1.25):
            faces.append(f)
    chosen = set(faces)
    used = sorted({v.index for f in faces for v in f.verts})
    boundary = {i for i in used if any(lf not in chosen for lf in bm.verts[i].link_faces)}
    base = len(bm.verts)
    coords = {i: bm.verts[i].co.copy() for i in used}
    new = {}
    for i in used:
        q = mirrored(coords[i])
        if i in boundary:
            pull = Vector((CEPH.x - q.x, CEPH.y - q.y, 0.0))
            q = q + pull.normalized() * 0.35
        new[i] = bm.verts.new(q)
    for f in faces:
        nf = bm.faces.new([new[v.index] for v in reversed(f.verts)])
        nf.material_index = f.material_index
        nf.smooth = f.smooth
        for nl, ol in zip(nf.loops, reversed(f.loops)):
            nl[uv].uv = ol[uv].uv
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()
    for k, i in enumerate(used):
        info['verts'].append(mesh.data.vertices[base + k].co.copy())
        info['dist'].append(max(info['dist'][i], 0.0) if label[i] == src else source['g0'] - 0.3)
        info['label'].append(leg['index'])
    print('MIRROR', leg['name'], 'from', info['legs'][src]['name'], len(faces), 'faces', flush=True)


def weights(info):
    """Per vertex {bone: weight}: leg bands along the geodesic distance, thorax/abdomen split at the waist."""
    legs = info['legs']
    femurs = []
    for leg in legs:
        inward = Vector((CEPH.x - leg['hip'].x, CEPH.y - leg['hip'].y, 0.0)).normalized()
        femurs.append((leg['name'], leg['hip'] + inward * 1.0, leg['knee']))

    def seg_dist(p, a, b):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        return (p - (a + ab * t)).length
    out = []
    for v, p in enumerate(info['verts']):
        k = info['label'][v]
        a = 1.0 - smooth(WAIST_X - 0.6, WAIST_X + 0.6, p.x)
        if k is None:
            w = {'abdomen': a, 'thorax': 1.0 - a}
            r = math.hypot(p.x - CEPH.x, p.y - CEPH.y)
            if 2.3 < r < 4.2 and not (HEAD[0] <= p.x <= HEAD[1] and abs(p.y) < HEAD[2]):
                # leg bases inside the body disc follow their femur a little
                name, fa, fb = min(femurs, key=lambda f: seg_dist(p, f[1], f[2]))
                share = smooth(2.3, BODY['hip_radius'], r) * (1.0 - smooth(0.45, 0.95, seg_dist(p, fa, fb)))
                if share > 0.0:
                    w = {b: val * (1.0 - share) for b, val in w.items()}
                    w[f'{name}.femur'] = share
            out.append(w)
            continue
        leg = legs[k]
        n = leg['name']
        d = info['dist'][v] - leg['g0']
        wk, wa = smooth(leg['dk'] - BLEND, leg['dk'] + BLEND, d), smooth(leg['da'] - BLEND, leg['da'] + BLEND, d)
        t = 1.0 - smooth(-0.05, 0.6, d)
        out.append({f'{n}.femur': (1.0 - wk) * (1.0 - t), f'{n}.tibia': wk * (1.0 - wa) * (1.0 - t),
                    f'{n}.tarsus': wa * (1.0 - t), 'thorax': t})
    return out


# ---------------------------------------------------------------- review renders
def review_labels(mesh, info, out_dir, tag='labels'):
    import colorsys
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    cols = [colorsys.hsv_to_rgb(k / 8.0, 0.85, 1.0) + (1.0,) for k in range(8)]
    attr = mesh.data.color_attributes.get('review') or mesh.data.color_attributes.new('review', 'FLOAT_COLOR', 'POINT')
    for v in mesh.data.vertices:
        k = info['label'][v.index]
        if k is None:
            c = (0.2, 0.2, 0.2, 1) if v.co.x < WAIST_X else (0.65, 0.65, 0.65, 1)
        else:
            leg = info['legs'][k]
            c = cols[int(leg['name'][3]) - 1 + (0 if leg['side'] == 'L' else 4)]
        attr.data[v.index].color = c
    extra = []
    for leg in info['legs']:
        for key in ('hip', 'knee', 'ankle'):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.35, location=leg[key], segments=8, ring_count=5)
            extra.append(bpy.context.active_object)
    bpy.context.scene.display.shading.color_type = 'VERTEX'
    render_views(out / tag, size=info['span'], centre=Vector((0, 0, info['height'] / 2)), keep_shading=True)
    for o in extra:
        bpy.data.objects.remove(o, do_unlink=True)
    mesh.data.color_attributes.remove(attr)


def render_views(prefix, size, centre, frames=None, keep_shading=False, views=None):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    if not keep_shading:
        scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 768, 512
    cam = bpy.data.objects.get('review-cam') or bpy.data.objects.new('review-cam', bpy.data.cameras.new('review-cam'))
    if cam.name not in scene.collection.objects:
        scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = size * 1.12
    scene.camera = cam
    all_views = {'top': Vector((0, 0.001, 1)), 'side': Vector((0, -1, 0.05)), 'front': Vector((1, 0, 0.1)),
                 'q': Vector((1, -1, 0.7))}
    for name in views or all_views:
        d = all_views[name].normalized()
        cam.location = centre + d * size * 3
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        for f in frames or [None]:
            if f is not None:
                scene.frame_set(f)
            scene.render.filepath = f'{prefix}-{name}' + ('' if f is None else f'-{f:03d}') + '.png'
            bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- 3. bones and weights
GROUP_A = {'leg1.L', 'leg2.R', 'leg3.L', 'leg4.R'}       # alternating tetrapod gait


def build_rig(mesh, info):
    arm = bpy.data.armatures.new('spider-rig')
    rig = bpy.data.objects.new('spider', arm)
    bpy.context.scene.collection.objects.link(rig)
    common.select_only([rig])
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones

    def bone(name, head, tail, parent=None, connect=False, deform=True):
        b = eb.new(name)
        b.head, b.tail = Vector(head), Vector(tail)
        b.roll = 0.0
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        b.use_deform = deform
        return b
    up = Vector((0, 0, 1))
    bone('root', (0, 0, 0), (0, 0, 1.5))
    bone('body', (WAIST_X, 0, CEPH.z), (WAIST_X, 0, CEPH.z + 1.5), 'root')
    bone('thorax', (WAIST_X, 0, CEPH.z), (HEAD[1] - 0.6, 0, CEPH.z - 0.4), 'body')
    bone('abdomen', (WAIST_X, 0, CEPH.z + 0.3), (AB_C.x - AB_R.x * 0.8, AB_C.y, AB_C.z), 'body')
    for leg in info['legs']:
        n = leg['name']
        bone(f'{n}.femur', leg['hip'], leg['knee'], 'thorax')
        bone(f'{n}.tibia', leg['knee'], leg['ankle'], f'{n}.femur', True)
        bone(f'{n}.tarsus', leg['ankle'], leg['tip'], f'{n}.tibia', True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # skin
    w = weights(info)
    for g in list(mesh.vertex_groups):
        mesh.vertex_groups.remove(g)
    groups = {}
    for v, table in enumerate(w):
        items = sorted(((b, x) for b, x in table.items() if x > 1e-4), key=lambda t: -t[1])[:4]
        total = sum(x for _, x in items)
        for b, x in items:
            g = groups.get(b) or groups.setdefault(b, mesh.vertex_groups.new(name=b))
            g.add([v], x / total, 'REPLACE')
    mesh.parent = rig
    mod = mesh.modifiers.new('Armature', 'ARMATURE')
    mod.object = rig
    return rig


def solve_leg(rig, leg, target):
    """Analytic two-segment IK in armature space: femur hip->knee, tibia+tarsus as one rigid knee->tip segment
    (the ankle keeps its rest angle). The knee stays in the leg's rest plane (carried by the thorax) on the side
    where it rests, so the legs keep arching upward. Writes the pose matrices of femur and tibia."""
    n = leg['name']
    bones = rig.data.bones
    fb, tb = rig.pose.bones[f'{n}.femur'], rig.pose.bones[f'{n}.tibia']
    H0, K0, P0 = bones[f'{n}.femur'].head_local, bones[f'{n}.femur'].tail_local, bones[f'{n}.tarsus'].tail_local
    thorax = rig.pose.bones['thorax'].matrix @ bones['thorax'].matrix_local.inverted()
    rt = thorax.to_3x3()
    H = thorax @ H0
    l1, l2 = (K0 - H0).length, (P0 - K0).length
    D = target - H
    d = max(abs(l1 - l2) + 1e-3, min(l1 + l2 - 1e-3, D.length))
    Dn = D.normalized()
    knee_rest = rt @ (K0 - H0)
    n0 = rt @ (K0 - H0).cross(P0 - H0)
    nrm = (n0 - Dn * n0.dot(Dn)).normalized()
    w = nrm.cross(Dn)
    if w.dot(knee_rest - Dn * knee_rest.dot(Dn)) < 0:
        w = -w
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    K = H + Dn * a + w * h
    T = H + Dn * d
    r1 = knee_rest.rotation_difference(K - H).to_matrix()
    fm = Matrix.Translation(H) @ (r1 @ rt @ bones[f'{n}.femur'].matrix_local.to_3x3()).to_4x4()
    seg = r1 @ rt @ (P0 - K0)
    r2 = seg.rotation_difference(T - K).to_matrix()
    tm = Matrix.Translation(K) @ (r2 @ r1 @ rt @ bones[f'{n}.tibia'].matrix_local.to_3x3()).to_4x4()
    fb.matrix = fm
    bpy.context.view_layer.update()
    tb.matrix = tm
    bpy.context.view_layer.update()
    for pb in (fb, tb):
        pb.location = Vector()


# ---------------------------------------------------------------- 4. clips
def set_bone(rig, name, loc=None, rot=None, frame=0):
    """Key a bone with an offset (loc) and a rotation about its head (rot, Euler XYZ), both given in armature axes
    and relative to the parent (the conjugation with the rest orientation turns them into bone-local values)."""
    pb = rig.pose.bones[name]
    rest = rig.data.bones[name].matrix_local.to_3x3()
    inv = rest.inverted()
    pb.location = inv @ Vector(loc) if loc is not None else Vector()
    pb.rotation_quaternion = (inv @ rot.to_matrix() @ rest).to_quaternion() if rot is not None else (1, 0, 0, 0)
    pb.keyframe_insert('location', frame=frame)
    pb.keyframe_insert('rotation_quaternion', frame=frame)


def ease(s):
    return s * s * (3 - 2 * s)


def author(rig, info, name, frames, pose_fn):
    """Create an action, key every frame with pose_fn(f) -> {bone: (loc, rot)}, return the action."""
    from mathutils import Euler
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = action
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    keyed = ['root', 'body', 'thorax', 'abdomen']
    for f in range(frames + 1):
        bpy.context.scene.frame_set(f)
        pose = pose_fn(f)
        for b in keyed:
            loc, rot = pose.get(b, (None, None))
            set_bone(rig, b, loc, Euler(rot, 'XYZ') if rot is not None else None, f)
        bpy.context.view_layer.update()
        for leg in info['legs']:
            n = leg['name']
            off, _ = pose.get(f'ik.{n}', (None, None))
            solve_leg(rig, leg, rig.data.bones[f'{n}.tarsus'].tail_local + Vector(off or (0, 0, 0)))
            for part in ('femur', 'tibia', 'tarsus'):
                pb = rig.pose.bones[f'{n}.{part}']
                pb.keyframe_insert('location', frame=f)
                pb.keyframe_insert('rotation_quaternion', frame=f)
    return action


def walk_pose(info):
    def fn(f):
        u0 = f / WALK_FRAMES
        out = {'body': ((0, 0, 0.14 * math.cos(4 * math.pi * u0)), (math.radians(1.6) * math.sin(2 * math.pi * u0), 0, 0)),
               'abdomen': (None, (0, math.radians(2.0) * math.sin(4 * math.pi * u0), math.radians(3.5) * math.sin(2 * math.pi * u0)))}
        for leg in info['legs']:
            u = (u0 + (0.0 if leg['name'] in GROUP_A else 0.5)) % 1.0
            if u < DUTY:
                dx, dz = STEP / 2 - STEP * (u / DUTY), 0.0
            else:
                s = (u - DUTY) / (1 - DUTY)
                dx, dz = -STEP / 2 + STEP * ease(s), LIFT * math.sin(math.pi * s)
            out[f'ik.{leg["name"]}'] = ((dx, 0, dz), None)
        return out
    return fn


def idle_pose(info):
    def bump(f, a, b):
        return math.sin(math.pi * (f - a) / (b - a)) if a <= f <= b else 0.0

    def fn(f):
        u = f / IDLE_FRAMES
        out = {'body': ((0, 0, 0.09 * math.sin(2 * math.pi * u)), (0, 0, math.radians(2.0) * math.sin(2 * math.pi * u))),
               'abdomen': (None, (0, math.radians(3.0) * math.sin(2 * math.pi * u), 0))}
        for leg in info['legs']:
            n = leg['name']
            lift = 0.0
            if n == 'leg1.L':
                lift = 0.7 * bump(f, 14, 32)
            elif n == 'leg1.R':
                lift = 0.7 * bump(f, 50, 68)
            elif n == 'leg2.L':
                lift = 0.35 * bump(f, 70, 84)
            out[f'ik.{n}'] = ((0.25 * lift, 0, lift), None)
        return out
    return fn


def rear_pose(info):
    def fn(f):
        t = f / REAR_FRAMES
        e = smooth(0.0, 0.3, t) * (1.0 - smooth(0.72, 1.0, t))
        wave = math.sin(2 * math.pi * 3 * t) * smooth(0.25, 0.4, t) * (1.0 - smooth(0.62, 0.75, t))
        out = {'body': ((0.3 * e, 0, 1.4 * e), (0, -math.radians(24) * e, 0)),
               'abdomen': (None, (0, math.radians(12) * e, 0))}
        for leg in info['legs']:
            n = leg['name']
            if n.startswith('leg1'):
                out[f'ik.{n}'] = ((2.2 * e, (0.6 if n.endswith('L') else -0.6) * e, 6.0 * e + 0.8 * wave), None)
            elif n.startswith('leg2'):
                out[f'ik.{n}'] = ((1.2 * e, 0, 3.2 * e - 0.6 * wave), None)
        return out
    return fn


def measure_walk(rig, action):
    """Ground speed of the walk clip: a planted foot slides back at the walking speed."""
    rig.animation_data.action = action
    scene = bpy.context.scene
    name = 'leg3.L.tarsus'
    xs = []
    for f in range(WALK_FRAMES + 1):
        scene.frame_set(f)
        xs.append((rig.matrix_world @ rig.pose.bones[name].tail).x)
    return SPEED, xs


def main():
    mesh, raw = prepare()
    info = analyse(mesh)
    mirror_leg(mesh, info)
    print('ANALYSIS', json.dumps({l['name']: {k: [round(c, 2) for c in l[k]] for k in ('hip', 'knee', 'ankle', 'tip')}
                                  for l in sorted(info['legs'], key=lambda l: l['name'])}), flush=True)
    if args.review:
        review_labels(mesh, info, args.review)
    if args.stage == 'analyze':
        return
    common.surface(mesh, SPEC['base_px'], SPEC['normal_px'], SPEC['roughness'], SPEC['metallic'])
    rig = build_rig(mesh, info)
    if os.environ.get('SPIDER_POSECHECK') and args.review:
        centre = Vector((0, 0, info['height'] / 2 + 1))
        rig.data.pose_position = 'REST'
        render_views(Path(args.review) / 'check-rest', size=info['span'] * 1.05, centre=centre, views=['side', 'q'])
        rig.data.pose_position = 'POSE'
        render_views(Path(args.review) / 'check-ik', size=info['span'] * 1.05, centre=centre, views=['side', 'q'])
        for pb in rig.pose.bones:
            for c in pb.constraints:
                c.mute = True
        bpy.context.view_layer.update()
        render_views(Path(args.review) / 'check-noik', size=info['span'] * 1.05, centre=centre, views=['side', 'q'])
        return
    common.select_only([rig])
    bpy.ops.object.mode_set(mode='POSE')
    skin = mesh.modifiers['Armature']
    skin.show_viewport = False          # authoring only updates the pose; the mesh is evaluated again below
    clips = {}
    for name, frames, fn in (('walk', WALK_FRAMES, walk_pose(info)), ('idle', IDLE_FRAMES, idle_pose(info)),
                             ('rear', REAR_FRAMES, rear_pose(info))):
        act = author(rig, info, name, frames, fn)
        clips[name] = {'duration': round(frames / FPS, 3), 'action': act}
    bpy.ops.object.mode_set(mode='OBJECT')
    skin.show_viewport = True
    speed, xs = measure_walk(rig, clips['walk']['action'])
    print('WALK', speed, 'foot x', [round(x, 2) for x in xs[::5]], flush=True)
    if args.review:
        for name in ('walk', 'idle', 'rear'):
            rig.animation_data.action = clips[name]['action']
            n = {'walk': WALK_FRAMES, 'idle': IDLE_FRAMES, 'rear': REAR_FRAMES}[name]
            render_views(Path(args.review) / f'clip-{name}', size=info['span'] * 1.05,
                         centre=Vector((0, 0, info['height'] / 2 + 1)), frames=[0, n // 4, n // 2, 3 * n // 4],
                         views=['side', 'q'])
    rig.animation_data.action = None
    for name, c in clips.items():
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, c['action'])
    # the runtime centres its collision capsule on the spider's position: put the body centre on the origin
    body_x = [p.x for i, p in enumerate(info['verts']) if info['label'][i] is None]
    tail, head = min(body_x), max(body_x)
    shift = -(tail + head) / 2
    rig.location.x = shift
    body = {'body_length': round(head - tail, 3), 'body_radius': round(min(AB_R.y, AB_R.z) * 0.85, 3),
            'origin_shift_x': round(shift, 3), 'height': round(info['height'], 3),
            'leg_span': round(info['span'], 3)}
    common.OUT.mkdir(parents=True, exist_ok=True)
    path = common.OUT / 'spider.glb'
    common.select_only([rig, mesh])
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_skins=True, export_all_influences=False, export_def_bones=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
        export_anim_slide_to_zero=True, export_reset_pose_bones=True, export_image_format='WEBP',
        export_image_quality=80, export_texcoords=True, export_normals=True, export_tangents=False,
        export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
    stats = common.glb_stats(path)
    print('EXPORT', json.dumps({k: stats[k] for k in ('bytes', 'triangles', 'joints', 'clips')}), flush=True)
    report = {
        'raw_sha256': common.sha256(raw), 'walk_speed': speed, 'fps': FPS, **body,
        'clips': {n: c['duration'] for n, c in clips.items()},
        'legs': {l['name']: {k: [round(c, 3) for c in l[k]] for k in ('hip', 'knee', 'ankle', 'tip')}
                 | ({'mirror_of': info['legs'][l['mirror_of']]['name']} if l['mirror_of'] is not None else {})
                 for l in sorted(info['legs'], key=lambda l: l['name'])},
    }
    (common.HERE / 'spider' / 'rig.json').parent.mkdir(exist_ok=True)
    (common.HERE / 'spider' / 'rig.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8', newline='\n')


main()
