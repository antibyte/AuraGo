"""Mesh repairs for VARCO models whose hidden side came out wrong (run inside Blender by build.py).

sea_serpent: VARCO invented a second, backward-pointing open jaw behind the head (a flat plate with teeth that
reaches down to the rear hump). Its vertices (behind the head, above the humps, below the fin crest) are pulled
into an anchor inside the head, so the plate disappears without opening a hole in the mesh.
Coordinates are in the placed frame (front +X, metres, Blender Z up, before the glTF export turns it Y up).
"""
from mathutils import Vector


def _collapse(obj, region, anchor, factor=0.04):
    anchor = Vector(anchor)
    moved = 0
    for v in obj.data.vertices:
        if region(v.co):
            v.co = anchor + (v.co - anchor) * factor
            moved += 1
    obj.data.update()
    return moved


def sea_serpent(obj):
    def region(c):
        # behind the neck (x < -1.6) on the head's side (y < -1.5) nothing above 5.5 m is real; the humps lie at y > 2
        if c.x < -1.6 and c.y < -1.5 and c.z > 5.5:
            return True
        # humps top out at z 7.4 (near side) and 7.6 (the big far hump, y > 2); the plate starts at the head's back
        floor = 7.5 if c.y < 2.0 else 8.2
        if c.z < floor or c.x > 0.8:
            return False
        return c.z < 13.4 + 0.45 * (c.x - 0.8)
    return _collapse(obj, region, (2.2, -3.6, 12.2))


REPAIRS = {'sea_serpent': sea_serpent}
