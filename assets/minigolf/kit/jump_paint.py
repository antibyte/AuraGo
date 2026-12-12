"""Paired take-off chevrons and landing bars on the shoulders (MIT License, see ../LICENSE)."""

import math

from . import colors, materials, palette, shapes
from .track import ROWS


def _sample(sections, column, distance):
    """Walk in from the lip, following the incline of the actual floor."""
    for a, b in zip(sections, sections[1:]):
        length = math.dist(a.center, b.center)
        if length > 0 and distance <= length:
            t = distance / length
            x, y, z = (u + (v - u) * t for u, v in zip(a.points[column], b.points[column]))
            return x, y, z + 0.008
        distance -= length
    raise ValueError("gap shoulder too short for the jump markings")


def build(track):
    """One paint mesh for all gaps. Keep the centre clear of arrows and boost cues."""
    verts, faces, tones = [], [], []
    for gap in track.hazards:
        if "rect" not in gap:
            continue
        rect = gap["rect"]
        mx, my = rect["center"]
        a, d = rect["heading"], rect["half"][0]
        start = (mx - math.cos(a) * d, my - math.sin(a) * d)
        takeoff = next(s for s in track.strips if math.dist(s.sections[-1].center[:2], start) < 1e-5)
        landing = next(s for s in track.strips if s.sections[0] is gap["landing"])
        for departure, sections in ((True, takeoff.sections[::-1]), (False, landing.sections)):
            ink = palette.hex_to_linear("#ffcd55" if departure else "#b1fff0")
            for edge in (1, ROWS - 3):
                for inset in ((0.065, 0.35) if departure else (0.075,)):
                    for j in (edge, edge + 1):
                        # Each V spans two floor cells. Vertex order follows the floor normal.
                        i = len(verts)
                        for col, depth in ((j, 0), (j + 1, 0), (j + 1, 0.105), (j, 0.105)):
                            shift = 0.135 if departure and col != edge + 1 else 0
                            verts.append(_sample(sections, col, inset + depth + shift))
                            tones.append(ink)
                        order = tuple(range(i, i + 4))
                        faces.append(order[::-1] if departure else order)
    if not faces:
        return []
    obj = shapes.make_object("jump-paint", verts, faces, smooth=False)
    colors.paint_values(obj, tones, ao=0.0)
    obj.data.materials.append(materials.get("glow", strength=0.7))
    return [obj]
