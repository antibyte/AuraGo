"""Aura Drift car geometry (Blender 5.x, MIT, AuraGo contributors).

    blender -b -P build_geometry.py -- --raw DIR --work DIR [--cars cars.json] [--body 27000] [ids...]

Reads the raw Tripo mesh DIR/<id>.glb (its SHA-256 must match <id>/generation.json), cuts the four wheels
into one shared tyre mesh and the moving parts (softeis cone, maehkoenig gnome hat, couch lamp) out of the
body, tags the lamp lenses, decimates, adds wheel wells and the anchors and writes WORK/<id>-geo.glb (no
textures) and WORK/<id>-polys.json (UV polygons of lenses and driver, for build_textures.py).
Run build_textures.py afterwards. The roster with every hand-measured number is cars.json.
"""

import argparse
import hashlib
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

HERE = os.path.dirname(os.path.abspath(__file__))
WHEEL = 3200


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(description="Aura Drift car geometry")
    ap.add_argument("--raw", required=True, help="folder with the raw Tripo GLBs <id>.glb")
    ap.add_argument("--work", required=True, help="scratch folder for <id>-geo.glb and <id>-polys.json")
    ap.add_argument("--cars", default=os.path.join(HERE, "cars.json"))
    ap.add_argument("--body", type=int, default=27000, help="triangle target of the body")
    ap.add_argument("ids", nargs="*")
    return ap.parse_args(argv)


def panel_normals(me, rounds=16, limit=0.93):
    """Vertex normals of the raw mesh, averaged along the panels but not across creases: calm reflections."""
    count = len(me.vertices)
    n = np.empty(count * 3, np.float32)
    me.vertices.foreach_get("normal", n)
    n = n.reshape(-1, 3).astype(np.float64)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    a, b = e.reshape(-1, 2).T
    for _ in range(rounds):
        w = np.clip(((n[a] * n[b]).sum(1) - limit) / (1 - limit), 0, 1)
        acc = n.copy()
        for k in range(3):
            acc[:, k] += np.bincount(a, w * n[b, k], count) + np.bincount(b, w * n[a, k], count)
        n = acc / np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-9)
    return n


def transfer_normals(low, high, crease, inset=0.22):
    """Corner normals of ``low`` from the raw mesh.

    Every corner looks a little inside its own triangle, so a window corner never picks up the normal of the
    body next to it; then the corners of a vertex are averaged over the faces whose angle has a cosine above ``crease``.
    """
    n = panel_normals(high)
    high.calc_loop_triangles()
    tris = [tuple(t.vertices) for t in high.loop_triangles]
    co = [v.co.copy() for v in high.vertices]
    tree = BVHTree.FromPolygons(co, tris)
    corner = [None] * len(low.loops)
    around = [[] for _ in low.vertices]
    for f in low.polygons:
        f.use_smooth = True
        c, fn = f.center.copy(), f.normal.copy()
        for li in f.loop_indices:
            vi = low.loops[li].vertex_index
            at, _, ti, _ = tree.find_nearest(low.vertices[vi].co.lerp(c, inset))
            v = fn
            if ti is not None:
                t = tris[ti]
                w = poly_3d_calc([co[k] for k in t], at)
                q = Vector(sum(w[k] * n[t[k]] for k in range(3)))
                if q.length > 1e-6 and q.normalized().dot(fn) > 0.86:
                    v = q.normalized()
            corner[li] = v
            around[vi].append((li, fn, f.area))
    out = list(corner)
    for group in around:
        rest = list(group)
        while rest:  # connected corners share one normal, so the exporter keeps them as one vertex
            part = [rest.pop()]
            for li, fn, _ in part:
                near = [g for g in rest if fn.dot(g[1]) > crease and corner[li].dot(corner[g[0]]) > crease]
                part += near
                rest = [g for g in rest if g not in near]
            total = sum((corner[li] * area for li, _, area in part), Vector((0, 0, 0)))
            for li, _, _ in part:
                out[li] = total.normalized() if total.length > 1e-12 else corner[li]
    low.normals_split_custom_set(out)


def build(car, C, raw, work, BODY):
    P = C[car]
    src = os.path.join(raw, car + ".glb")
    want = json.load(open(os.path.join(HERE, car, "generation.json")))["tripo"]["raw_mesh_sha256"]
    if hashlib.sha256(open(src, "rb").read()).hexdigest() != want:
        raise SystemExit("%s: raw mesh does not match generation.json" % src)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    o = [o for o in bpy.data.objects if o.type == "MESH"][0]
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    img = [i for i in bpy.data.images if "basecolor" in i.name][0]
    W = img.size[0]
    px = np.empty(W * W * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(W, W, 4)  # linear? sRGB bytes as stored
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    uvl = bm.loops.layers.uv.active
    pf = bm.faces.layers.int.new("tag")
    TAG = dict(body=0, paint=1, head=2, brake=3, wheel=4, part=5, man=6)

    def hsv(rgb):
        r, g, b = rgb
        mx = max(rgb)
        mn = min(rgb)
        d = mx - mn
        if d < 1e-6:
            return 0, 0, mx
        h = ((g - b) / d) % 6 if mx == r else (b - r) / d + 2 if mx == g else (r - g) / d + 4
        return h / 6, d / mx, mx

    def tex(f):
        u = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
        return px[min(W - 1, max(0, int(u.y * W))), min(W - 1, max(0, int(u.x * W))), :3]

    h0, h1 = P["hue"]

    def isPaint(f):
        h, s, v = hsv([float(c) for c in tex(f)])
        ok = (h0 <= h <= h1) if h0 < h1 else (h >= h0 or h <= h1)
        return ok and s > 0.33 and v > 0.05

    ctr = lambda f: f.calc_center_median()
    paint = {f.index: isPaint(f) for f in bm.faces}
    bm.faces.ensure_lookup_table()
    wheelDefs = []
    for pos in ("front", "rear"):
        cx, R = P[pos][:2]
        # optional: hub height (raw wheels that do not all touch the ground) and the tyre's inner edge
        cz = P[pos][2] if len(P[pos]) > 2 else R
        ymin = P[pos][3] if len(P[pos]) > 3 else 0.04
        for side in (1, -1):
            ys = [
                v.co.y * side
                for v in bm.verts
                if v.co.y * side > ymin
                and abs(v.co.x - cx) < R * 0.45
                and v.co.z < cz - R * 0.8
                and math.hypot(v.co.x - cx, v.co.z - cz) < R * 1.03
            ]
            yin, yout = float(np.percentile(ys, 1)), float(np.percentile(ys, 99.5))
            wheelDefs.append(dict(pos=pos, cx=cx, R=R, cz=cz, side=side, yin=yin, yout=yout))
    print("WHEELS", [(w["pos"], w["side"], round(w["yin"], 3), round(w["yout"], 3)) for w in wheelDefs])
    wheelFaces = {}
    for i, w in enumerate(wheelDefs):
        sel = []
        for f in bm.faces:
            if paint[f.index]:
                continue
            c = ctr(f)
            if c.y * w["side"] < w["yin"] - 0.004 or abs(c.x - w["cx"]) > w["R"] * 1.05:
                continue
            if all(
                math.hypot(v.co.x - w["cx"], v.co.z - w["cz"]) <= w["R"] * 1.03
                and v.co.y * w["side"] >= w["yin"] - 0.008
                for v in f.verts
            ):
                sel.append(f)
        wheelFaces[i] = sel
    # --- wheel mesh (outward = +y side) ---
    si = [i for i, w in enumerate(wheelDefs) if w["pos"] == P["src"] and w["side"] == 1][0]
    w = wheelDefs[si]

    def extract(faces, name, fn):
        b = bmesh.new()
        ul = b.loops.layers.uv.new("UVMap")
        m = {}
        for f in faces:
            vs = []
            for v in f.verts:
                if v not in m:
                    m[v] = b.verts.new(fn(v.co))
                vs.append(m[v])
            try:
                nf = b.faces.new(vs)
            except ValueError:
                continue
            nf.smooth = True
            for l, k in zip(nf.loops, f.loops):
                l[ul].uv = k[uvl].uv
        return b, ul

    midy = (w["yin"] + w["yout"]) / 2
    fl = wheelFaces[si]
    if P.get("half") == "front":  # the half without the brake caliper, which stays on the body
        fl = [f for f in fl if ctr(f).x > w["cx"]]
    elif P.get("half"):
        fl = [f for f in fl if ctr(f).z < w["cz"]]
    wb, wul = extract(fl, "wheel", lambda c: Vector(((c.x - w["cx"]) / w["R"], c.y - midy, (c.z - w["cz"]) / w["R"])))
    if P.get("half"):
        g = bmesh.ops.duplicate(wb, geom=wb.verts[:] + wb.edges[:] + wb.faces[:])
        bmesh.ops.rotate(
            wb,
            verts=[v for v in g["geom"] if isinstance(v, bmesh.types.BMVert)],
            cent=(0, 0, 0),
            matrix=Matrix.Rotation(math.pi, 3, "Y"),
        )
        bmesh.ops.remove_doubles(wb, verts=wb.verts, dist=0.006)
    dark = min(
        (f for f in fl if 0.8 < math.hypot(ctr(f).x - w["cx"], ctr(f).z - w["cz"]) / w["R"] < 0.97),
        key=lambda f: sum(float(c) for c in tex(f)),
    )
    duv = sum((l[uvl].uv for l in dark.loops), Vector((0, 0))) / len(dark.loops)
    half = (w["yout"] - w["yin"]) / 2
    N = 28

    def ring(r, y):
        return [
            wb.verts.new((math.cos(k * 2 * math.pi / N) * r, y, math.sin(k * 2 * math.pi / N) * r)) for k in range(N)
        ]

    rr = [ring(0.93, half * 0.45), ring(0.965, -half * 0.1), ring(0.955, -half * 0.88), ring(0.6, -half * 0.96)]
    cen = wb.verts.new((0, -half * 0.9, 0))
    dk = ring(0.66, -half * 0.12)
    cc = wb.verts.new((0, -half * 0.12, 0))
    nf = []
    for a, b in zip(rr, rr[1:]):
        for k in range(N):
            j = (k + 1) % N
            nf.append(wb.faces.new((a[k], a[j], b[j], b[k])))
    for k in range(N):
        j = (k + 1) % N
        nf.append(wb.faces.new((rr[3][k], rr[3][j], cen)))
        nf.append(wb.faces.new((dk[j], dk[k], cc)))
    for f in nf:
        f.smooth = True
        for l in f.loops:
            l[wul].uv = duv
    for f in nf:
        f.normal_update()
        c = f.calc_center_median()
        out = Vector((c.x, 0, c.z)) if abs(f.normal.y) < 0.5 else Vector((0, 1 if c.y > -half * 0.3 else -1, 0))
        if f.normal.dot(out) < 0:
            f.normal_flip()
    kill = set()
    for s in wheelFaces.values():
        kill.update(s)
    # --- moving parts ---
    parts = {}

    if "parts" in P:
        for name, spec in P["parts"].items():
            if name == "cone":
                b, pv = spec
                sel = [
                    f
                    for f in bm.faces
                    if f not in kill
                    and all(b[0] < v.co.x < b[1] and b[2] < v.co.y < b[3] and v.co.z > b[4] - 0.004 for v in f.verts)
                ]
                V = [v.co for f in sel for v in f.verts]
                cx = (max(v.x for v in V) + min(v.x for v in V)) / 2
                pivot = Vector((cx, 0, b[4]))
            elif name == "gnome":  # the red hat only: hue red, above the face
                sel = [
                    f
                    for f in bm.faces
                    if f not in kill
                    and (
                        lambda q, h: h[1] > 0.45
                        and (h[0] < 0.04 or h[0] > 0.95)
                        and q.z > 0.55
                        and abs(q.y) < 0.16
                        and h[2] > 0.12
                    )(ctr(f), hsv([float(c) for c in tex(f)]))
                ]
                z0 = min(ctr(f).z for f in sel)
                V = [v.co for f in sel for v in f.verts]
                low = [v for v in V if v.z < z0 + 0.03]
                pivot = Vector((sum(v.x for v in low) / len(low), sum(v.y for v in low) / len(low), z0 + 0.01))
            elif name == "lamp":  # shade and upper pole behind the arm rest
                V = [v.co for v in bm.verts if v.co.z > 0.44 and v.co.y > 0.24]
                cx = (max(v.x for v in V) + min(v.x for v in V)) / 2
                cy = (max(v.y for v in V) + min(v.y for v in V)) / 2
                print("LAMP", cx, cy, max(v.z for v in V))
                sel = [
                    f
                    for f in bm.faces
                    if f not in kill
                    and all(v.co.z > 0.385 and abs(v.co.x - cx) < 0.09 and abs(v.co.y - cy) < 0.1 for v in f.verts)
                ]
                pivot = Vector((cx, cy, 0.385))
            print("PART", name, len(sel), tuple(round(x, 3) for x in pivot))
            if name == "cone":
                conepolys = [[tuple(l[uvl].uv) for l in f.loops] for f in sel]
            b2, _ = extract(sel, name, lambda c, p=pivot: c - p)
            parts[name] = (b2, pivot)
            kill.update(sel)

    # --- lamps ---
    def inbox(c, B):
        return B[0] <= abs(c.y) <= B[1] and B[2] <= c.z <= B[3] and B[4] <= c.x <= B[5]

    lampF = {"head": [], "brake": []}
    for f in bm.faces:
        if f in kill:
            continue
        c = ctr(f)
        t = 0
        if any(inbox(c, B) for B in P["head"]) and not paint[f.index] and f.normal.x > 0.05:
            t = 2
        elif any(inbox(c, B) for B in P["brake"]) and (
            (paint[f.index] and f.normal.x < 0.3)
            if P.get("redLens")  # the lenses have the paint's hue: exactly the red faces of the box
            else (f.normal.x < -0.45 and (car == "kobalt" or not paint[f.index]))
        ):
            t = 3
        if t:
            f[pf] = t
            lampF["head" if t == 2 else "brake"].append(f)
    print("LAMPS", {k: len(v) for k, v in lampF.items()})
    polys = {k: [[tuple(l[uvl].uv) for l in f.loops] for f in v] for k, v in lampF.items()}
    if car == "softeis":
        polys["man"] = conepolys
    if "glass" in P:  # a window the generator painted: build_textures.py darkens its texels
        polys["glass"] = [
            [tuple(l[uvl].uv) for l in f.loops]
            for f in bm.faces
            if f not in kill and not f[pf] and any(inbox(ctr(f), B) for B in P["glass"])
        ]
        print("GLASS", len(polys["glass"]))
    # the couch driver keeps his own colours: his robe has the hue of the leather
    if car == "couch":
        reg = [
            f
            for f in bm.faces
            if f not in kill
            and -0.29 < ctr(f).y < 0.07
            and ctr(f).z > 0.17
            and ctr(f).x > -0.23
            and (ctr(f).x > -0.12 or ctr(f).z > 0.34)
        ]
        rs = set(reg)
        mf = reg
        polys["man"] = [[tuple(l[uvl].uv) for l in f.loops] for f in mf]
        print("MAN", len(mf))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f in kill], context="FACES")
    for f in bm.faces:
        f.smooth = True
    S = P["length"]

    # --- objects ---
    def mat(n, c=(0.8, 0.8, 0.8)):
        m = bpy.data.materials.get(n) or bpy.data.materials.new(n)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*c, 1)
        return m

    def make(b, name, mats, loc=(0, 0, 0)):
        me = bpy.data.meshes.new(name)
        b.to_mesh(me)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = loc
        for m in mats:
            me.materials.append(mat(m))
        return ob

    def decimate(ob, n):
        tri = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        hi = ob.copy()
        hi.data = ob.data.copy()
        bpy.context.scene.collection.objects.link(hi)
        if tri > n:
            m = ob.modifiers.new("d", "DECIMATE")
            m.ratio = n / tri
        bpy.context.view_layer.objects.active = ob
        for m in list(ob.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
        transfer_normals(ob.data, hi.data, P.get("crease", 0.72))
        bpy.data.objects.remove(hi)
        print("TRIS", ob.name, tri, "->", sum(len(p.vertices) - 2 for p in ob.data.polygons))

    for f in bm.faces:
        f.material_index = {2: 1, 3: 2}.get(f[pf], 0)
    bpy.data.objects.remove(o)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    body = make(bm, "body", ["paint", "head_light", "brake_light", "trim"])
    bvh = BVHTree.FromBMesh(bm)
    decimate(body, P.get("body", BODY))
    me = body.data
    # wheel wells, lens helpers
    xb = bmesh.new()
    xb.from_mesh(me)
    if P["well"]:
        for w2 in wheelDefs:
            R = w2["R"]
            s = w2["side"]
            yi = w2["yin"] - 0.012
            yo = w2["yout"] - 0.012
            n = 20
            cz = w2["cz"]
            cen = xb.verts.new((w2["cx"], yi * s, cz))
            ring = [
                xb.verts.new((w2["cx"] + math.cos(a) * R * 1.06, yi * s, max(cz + math.sin(a) * R * 1.06, R * 0.35)))
                for a in [k * 2 * math.pi / n for k in range(n)]
            ]
            ou = [
                xb.verts.new(
                    (w2["cx"] + math.cos(a) * R * 1.09, yo * s * 0.97, max(cz + math.sin(a) * R * 1.09, R * 0.35))
                )
                for a in [k * 2 * math.pi / n for k in range(n)]
            ]
            for k in range(n):
                j = (k + 1) % n
                for q in (
                    [cen, ring[k], ring[j]],
                    [ring[k], ou[k], ou[j], ring[j]] if math.sin((k + 0.5) * 2 * math.pi / n) > -0.2 else None,
                ):
                    if q:
                        q = q if s < 0 else q[::-1]
                        try:
                            f = xb.faces.new(q)
                            f.material_index = 3
                        except ValueError:
                            pass
    if P.get("addTail"):
        for s in (1, -1):
            g = bmesh.ops.create_cone(
                xb,
                cap_ends=True,
                segments=14,
                radius1=0.016,
                radius2=0.016,
                depth=0.012,
                matrix=Matrix.Translation((P["tail"][0], P["tail"][1] * s, P["tail"][2]))
                @ Matrix.Rotation(math.pi / 2, 4, "Y"),
            )
            for v in g["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
    xb.to_mesh(me)
    objs = [body]
    wh = make(wb, "wheel_src", ["tyre"])
    decimate(wh, WHEEL)
    for nm, pos, side in (
        ("wheel_fl", "front", 1),
        ("wheel_fr", "front", -1),
        ("wheel_rl", "rear", 1),
        ("wheel_rr", "rear", -1),
    ):
        d = [x for x in wheelDefs if x["pos"] == pos and x["side"] == side][0]
        ob = bpy.data.objects.new(nm, wh.data)
        bpy.context.scene.collection.objects.link(ob)
        R = (d["R"] + d["cz"]) / 2  # stands on the ground and fills the arch
        ob.location = (d["cx"] * S, (d["yin"] + d["yout"]) / 2 * side * S, R * S)
        k = (d["yout"] - d["yin"]) / (w["yout"] - w["yin"]) * S
        ob.scale = (R * S, k, R * S)
        objs.append(ob)
    bpy.data.objects.remove(wh)
    for nm, (b2, pv) in parts.items():
        ob = make(b2, nm, ["trim_map"], pv * S)
        decimate(ob, 2600)
        ob.data.transform(Matrix.Scale(S, 4))
        objs.append(ob)
    body.data.transform(Matrix.Scale(S, 4))

    def top(x, y):
        h = bvh.ray_cast(Vector((x, y, 2)), Vector((0, 0, -1)))
        return h[0].z if h[0] else 0.3

    VS = np.array([v.co for v in bm.verts])

    def anchors():
        e = P["exhaust"]
        if e == "stack":
            q = VS[(VS[:, 2] > 0.6) & (VS[:, 0] > 0.1)]
            c = q.mean(0)
            c[2] = q[:, 2].max()
            ex = [c, c]
        elif e == "stacks":
            ex = []
            for s in (1, -1):
                q = VS[(VS[:, 2] > 0.645) & (VS[:, 1] * s > 0)]
                c = q.mean(0)
                ex.append(c)
        elif e == "couch":
            q = VS[(VS[:, 1] < -0.25) & (VS[:, 2] > 0.36) & (VS[:, 0] < -0.15)]
            k = q[q[:, 1].argmin()]
            ex = [(k[0], -0.262, 0.39), (k[0], -0.325, 0.405)]
        else:
            ex = [(e[0], e[1], e[2]), (e[0], -e[1], e[2])]
        A = {"anchor_exhaust_l": ex[0], "anchor_exhaust_r": ex[1]}
        for n, k in (("head", "headA"), ("tail", "tail")):
            x, y, z = P[k]
            for s, t in ((1, "l"), (-1, "r")):
                A[f"anchor_{n}_{t}"] = (x, y * s + (-0.0227 if car == "couch" and n == "head" else 0), z)
        x, y = P["weapon"]
        A["anchor_weapon"] = (x, y, top(x, y))
        return A

    for n, v in anchors().items():
        e = bpy.data.objects.new(n, None)
        bpy.context.scene.collection.objects.link(e)
        e.location = Vector([float(a) for a in v]) * S
        objs.append(e)
        print("ANCHOR", n, [round(float(a) * S, 2) for a in v])
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(work, f"{car}-geo.glb"),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    json.dump(polys, open(os.path.join(work, f"{car}-polys.json"), "w"))


def main():
    options = parse()
    C = json.load(open(options.cars))
    os.makedirs(options.work, exist_ok=True)
    for car in options.ids or list(C):
        build(car, C, options.raw, options.work, options.body)


if __name__ == "__main__":
    main()
