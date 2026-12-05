"""Split the couch's animated lamp joint so that only the lamp moves (MIT, AuraGo contributors).

``reviewed/prepare_cars.py`` cut the couch's rig joints out of the retained AI reconstruction with
oversized boxes, so the ``lamp`` joint also carries the driver's head and a slab of the sofa.
Wobbling the lamp therefore swung half the driver along with it.

The retained JSON cannot be re-prepared (the original AI models are gone), so the joint is repaired
here on the data level while the geometry is applied: the faces that do not belong to the lamp move
back into the body, the duplicate cut cap is dropped and the joint pivot is placed on the lamp's
foot instead of on the driver's head.

Coordinates are in the authored glTF frame (Y up, metres, nose +X) and describe the retained couch,
so they are measured values and not guesses: the lamp stem is a 0.1 m wide column at x = -1.15,
z = 1.08, its shade reaches 0.31 m across and its foot sinks into the table top at y = 2.15. The
radius keeps the foot (0.20 m around the stem) and leaves the flat slice of table around it, which
belongs to the body, out of the joint.

The cushion joint is left alone on purpose: its cut also caught a slice of the sofa's backrest and
no clean seat cushion can be told from the rest of the slice. It follows the suspension dip, which
is the intended seat squash: the spring bottoms out at 10.5 cm on a normal landing and at 18.9 cm
on a crash landing, and the joint takes half of that, so the seat and the driver move 5.3 cm
(6.6 cm in world scale) and 9.5 cm (11.8 cm) respectively. The lamp wobble never touches it.
"""

import math

LAMP_AXIS = (-1.15, 1.08)
LAMP_RADIUS = 0.22

KEEP, MOVE, DROP = 0, 1, 2


def _centre(points):
    return [sum(p[k] for p in points) / len(points) for k in range(3)]


def _split(part, groups, offset):
    """Cut one material part of a joint into the three groups KEEP, MOVE and DROP.

    ``groups`` holds one flag per face. The kept faces keep the joint's local coordinates, the moved
    faces are shifted by ``offset`` into the body's frame and the dropped faces are thrown away.
    """
    verts, faces, cols = part["verts"], part["faces"], part["cols"]
    uvs = part.get("uvs")
    halves = [{"verts": [], "faces": [], "cols": [], "uvs": []} for _ in range(3)]
    maps = [{}, {}, {}]
    corner = 0
    for index, face in enumerate(faces):
        group = groups[index]
        out, remap = halves[group], maps[group]
        moved = []
        for v in face:
            if v not in remap:
                remap[v] = len(out["verts"])
                shift = offset if group == MOVE else (0.0, 0.0, 0.0)
                out["verts"].append(tuple(verts[v][k] + shift[k] for k in range(3)))
                out["cols"].append(cols[v])
            moved.append(remap[v])
        out["faces"].append(moved)
        if uvs is not None:
            out["uvs"].extend(uvs[corner:corner + len(face)])
        corner += len(face)
    return halves


def _merge(target, source):
    """Append a part to the body, keeping the material slot of the joint."""
    if not source["faces"]:
        return target
    if target is None:
        target = {"verts": [], "faces": [], "cols": []}
    base = len(target["verts"])
    target["verts"].extend(source["verts"])
    target["cols"].extend(source["cols"])
    target["faces"].extend([tuple(i + base for i in f) for f in source["faces"]])
    if source["uvs"]:
        target.setdefault("uvs", []).extend(source["uvs"])
    return target


def _absolute(part, offset):
    return [[v[k] + offset[k] for k in range(3)] for v in part["verts"]]


def _cut_plane(parts, offset):
    """The lowest plane of the joint: the height the box cut the reconstruction at."""
    lowest = None
    for part in parts.values():
        for v in part["verts"]:
            y = v[1] + offset[1]
            lowest = y if lowest is None else min(lowest, y)
    return lowest


def _group_faces(parts, offset, axis, radius, cut_y):
    """Split every part of a joint into KEEP (the lamp), MOVE (back to the body) and DROP (the cap).

    A face belongs to the lamp when all of its corners stay inside the cylinder around the lamp
    stem: the reconstruction's triangles are large, so testing the centre alone would drag a slice
    of the table along. The flat slice the box cut left behind is dropped, because the body carries
    the identical one and it would otherwise tilt with the lamp.
    """
    groups = {}
    for material, part in parts.items():
        verts = _absolute(part, offset)
        flags = []
        for face in part["faces"]:
            points = [verts[i] for i in face]
            centre = _centre(points)
            flat = max(p[1] for p in points) - min(p[1] for p in points) < 1e-6
            if flat and abs(centre[1] - cut_y) < 1e-6:
                flags.append(DROP)
                continue
            radius_max = max(math.hypot(p[0] - axis[0], p[2] - axis[1]) for p in points)
            flags.append(KEEP if radius_max <= radius else MOVE)
        groups[material] = flags
    return groups


def repair_lamp_joint(data):
    """Repair the couch's lamp joint (in place) before the geometry is applied."""
    nodes = {node["name"]: node for node in data["nodes"]}
    lamp, body = nodes.get("lamp"), nodes.get("body")
    if lamp is None or body is None:
        return data
    offset = lamp.get("location") or [0.0, 0.0, 0.0]
    cut_y = _cut_plane(lamp["parts"], offset)
    groups = _group_faces(lamp["parts"], offset, LAMP_AXIS, LAMP_RADIUS, cut_y)
    foot = None
    for material, part in list(lamp["parts"].items()):
        kept, moved, dropped = _split(part, groups[material], offset)
        lamp["parts"][material] = kept
        body["parts"][material] = _merge(body["parts"].get(material), moved)
        if kept["faces"]:
            lowest = min(v[1] for v in kept["verts"]) + offset[1]
            foot = lowest if foot is None else min(foot, lowest)
    if foot is None:
        return data
    # A material that only carried the cut faces is empty now and must not reach the mesh.
    for material in list(lamp["parts"]):
        if not lamp["parts"][material]["faces"]:
            del lamp["parts"][material]
    # The lamp stands on the table: pivot on its foot, not on the driver's head.
    pivot = [LAMP_AXIS[0], foot, LAMP_AXIS[1]]
    shift = [offset[k] - pivot[k] for k in range(3)]
    for part in lamp["parts"].values():
        part["verts"] = [tuple(v[k] + shift[k] for k in range(3)) for v in part["verts"]]
    lamp["location"] = pivot
    return data
