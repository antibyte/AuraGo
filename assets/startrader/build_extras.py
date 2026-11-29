"""StarTrader: models that have no three-view sheet (props, the derelict, more station types).

Each one is a VARCO image-to-3D model made from a single three-quarter painting. Such a model stands upright
(its up is Blender +Z) but may face any horizontal direction, and a slim object may stand on its tail. This script
poses it, scales it to its size in metres, reduces it, keeps its own texture, renders check pictures plus the top
and side pictures the 2D view draws, and exports it: stations and the derelict as files of their own, the small
props together as nodes of props.glb.

Run:  blender --background --factory-startup --python assets/startrader/build_extras.py -- \
        --work <dir> --out <glb dir> --preview <dir> --varco <dir with <id>.glb> [--only a,b]

Ship space as everywhere in the pack: X left, Y up, Z nose; one unit is one metre.
"""
import json
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ships as bs  # noqa: E402  (reads --work, --out, --preview, --varco and --only itself)

# id: (file kind, node name, longest side in metres, triangles, texture px, pose, quarter turns before posing)
#   kind "own"  : <id>.glb          kind "node": a node of props.glb
#   pose "round": stays as it stands (stations, rocks, things without a nose)
#        "long" : the long axis becomes the nose axis, the slimmer end the nose; lies down if it stood on its tail
#        "tip"  : what stood up points forward (a capsule: its tip is the nose)
#        "rock" : like "round"; VARCO makes rocks flat (it cannot see their far side), so a rock is thickened
#                 until it is at least 0.7 times as high as its narrower horizontal side
# A rock has unit radius: the game scales rocks itself.
EXTRAS = {
    "station-military": ("own", None, 300.0, 14000, 1024, "round", 0),
    "station-research": ("own", None, 300.0, 14000, 1024, "round", 0),
    "station-mining": ("own", None, 280.0, 14000, 1024, "round", 0),
    "station-agri": ("own", None, 320.0, 14000, 1024, "round", 0),
    "derelict": ("own", None, 60.0, 16000, 1024, "long", 0),
    "pod": ("node", "pod", 4.4, 3000, 512, "long", 0),
    "asteroid-a": ("node", "rock_0", 2.0, 5000, 768, "rock", 0),
    "asteroid-b": ("node", "rock_1", 2.0, 5000, 768, "rock", 0),
    "asteroid-c": ("node", "rock_2", 2.0, 5000, 768, "rock", 0),
    "mine": ("node", "mine", 5.0, 5000, 512, "round", 0),
    "missile": ("node", "missile", 4.0, 2500, 512, "long", 0),
    "buoy": ("node", "buoy", 9.0, 5000, 512, "round", 0),
    "escape-pod": ("node", "escape_pod", 3.6, 4000, 512, "tip", 2),
}


def turn(p, quarters):
    """Ship-space points turned about the up axis by quarter turns."""
    for _ in range(quarters % 4):
        p = np.stack([p[:, 2], p[:, 1], -p[:, 0]], axis=1)
    return p


def girth(p, sel):
    q = p[sel]
    if len(q) < 4:
        return 0.0
    return float((q[:, 0].max() - q[:, 0].min()) * (q[:, 1].max() - q[:, 1].min()))


def straighten(p):
    """A long object that VARCO left lying askew (as it was painted): its main axis turned onto the nearest
    coordinate axis by the smallest rotation, which keeps its roll."""
    c = p - p.mean(axis=0)
    w, v = np.linalg.eigh(np.cov(c.T))
    a = v[:, int(np.argmax(w))]
    i = int(np.argmax(np.abs(a)))
    if a[i] < 0:
        a = -a
    e = np.zeros(3)
    e[i] = 1.0
    axis = np.cross(a, e)
    s = float(np.linalg.norm(axis))
    if s < 0.035:                                         # under two degrees
        return p
    axis /= s
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    rot = np.eye(3) + s * k + (1 - float(a @ e)) * (k @ k)
    return p @ rot.T


def posed_mesh(oid, path, span, pose, quarters):
    """The raw model posed, centred and scaled; returns the object and its size."""
    obj = bs.import_joined(path)
    mesh = obj.data
    co = np.array([v.co[:] for v in mesh.vertices])
    p = turn(np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1), quarters)   # Blender (x, y, z) -> ship (x, z, -y)
    if pose == "long":
        p = straighten(p)
    ext = p.max(axis=0) - p.min(axis=0)
    if pose == "tip" or (pose == "long" and ext[1] > 1.15 * max(ext[0], ext[2])):
        p = np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)                   # up becomes forward
        ext = p.max(axis=0) - p.min(axis=0)
    if pose == "long" and ext[0] > ext[2]:
        p = turn(p, 1)
    if pose in ("long", "tip"):
        z = p[:, 2]
        length = z.max() - z.min()
        if girth(p, z > z.max() - 0.18 * length) > girth(p, z < z.min() + 0.18 * length):
            p = turn(p, 2)                                                    # the slimmer end leads
    if pose == "rock":
        ext = p.max(axis=0) - p.min(axis=0)
        want = 0.7 * min(ext[0], ext[2])
        if ext[1] < want:
            p[:, 1] *= want / ext[1]
    lo, hi = p.min(axis=0), p.max(axis=0)
    ext = hi - lo
    k = span / float(ext.max())
    p = (p - (lo + hi) / 2.0) * k
    for v, c in zip(mesh.vertices, p):
        v.co = (float(c[0]), float(-c[2]), float(c[1]))                       # ship (X, Y, Z) -> Blender (X, -Z, Y)
    mesh.update()
    size = {"length": round(float(ext[2] * k), 3), "width": round(float(ext[0] * k), 3),
            "height": round(float(ext[1] * k), 3)}
    return obj, size


def clear_stage():
    """Lights and cameras of the last check pictures (several props share one scene)."""
    for o in list(bpy.context.scene.objects):
        if o.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(o, do_unlink=True)


def build(oid):
    kind, node, span, tris_target, tex_size, pose, quarters = EXTRAS[oid]
    path = os.path.join(bs.VARCO, oid + ".glb")
    if not os.path.exists(path):
        print("MISSING", oid, "(no VARCO model yet)")
        return None
    obj, size = posed_mesh(oid, path, span, pose, quarters)
    obj.name = node or "hull"
    own = bs.own_texture(obj)
    tris = bs.tidy(obj, bs.TRIS or tris_target, smooth=0)
    own.scale(tex_size, tex_size)
    own.filepath_raw = os.path.join(bs.WORK, "%s-atlas-tex.png" % oid)
    own.file_format = "PNG"
    own.save()
    bs.body_material(obj, own)
    obj.data.materials[0].name = "st_" + (node or "body")
    meta = {"size": size, "engines": []}
    if bs.PREVIEW:
        os.makedirs(bs.PREVIEW, exist_ok=True)
        for other in bpy.context.scene.objects:
            other.hide_render = other.type == "MESH" and other != obj
        bs.render_views(oid, meta, bs.PREVIEW)
        bs.render_sprites(oid, meta)
        clear_stage()
        for other in bpy.context.scene.objects:
            other.hide_render = False
    co = np.array([v.co[:] for v in obj.data.vertices])
    info = {"id": oid, "file": "props.glb" if kind == "node" else oid + ".glb", "triangles": tris,
            "texture": tex_size, "source": "varco", "bytes": 0, "engines": [], "size": size,
            "bounds": {"min": [round(float(co[:, 0].min()), 3), round(float(co[:, 2].min()), 3),
                               round(float(-co[:, 1].max()), 3)],
                       "max": [round(float(co[:, 0].max()), 3), round(float(co[:, 2].max()), 3),
                               round(float(-co[:, 1].min()), 3)]}}
    if node:
        info["node"] = node
    return obj, info


def save_info(info):
    with open(os.path.join(bs.WORK, "%s-model.json" % info["id"]), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(info, fh, indent=1)
    print("BUILT", info["id"], "tris", info["triangles"], "bytes", info["bytes"], "size", info["size"])


MASKED = ("station-military", "station-research", "station-mining", "station-agri", "derelict")


def main():
    if bs.MASKS_ONLY:
        for oid in bs.ONLY or MASKED:
            bs.masks_only(oid)
        return
    wanted = bs.ONLY or list(EXTRAS)
    os.makedirs(bs.OUT, exist_ok=True)
    for oid in wanted:
        if EXTRAS[oid][0] != "own":
            continue
        bs.reset()
        made = build(oid)
        if made:
            obj, info = made
            glb = os.path.join(bs.OUT, info["file"])
            bs.export_glb(glb, [obj])
            info["bytes"] = os.path.getsize(glb)
            save_info(info)
    if any(EXTRAS[oid][0] == "node" for oid in wanted):
        # props.glb always holds every prop: the nodes share one scene and one file
        bs.reset()
        made = [m for m in (build(oid) for oid in EXTRAS if EXTRAS[oid][0] == "node") if m]
        if made:
            glb = os.path.join(bs.OUT, "props.glb")
            bs.export_glb(glb, [obj for obj, _info in made])
            for _obj, info in made:
                info["bytes"] = os.path.getsize(glb)
                save_info(info)


if __name__ == "__main__":
    main()
