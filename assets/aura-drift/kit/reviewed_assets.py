"""Apply reviewed reconstruction geometry to native scenery and shared props (MIT)."""
import gzip
import json
from pathlib import Path

import bpy

from .core import Accum, to_blender
from .materials import make_material

SOURCE = Path(__file__).resolve().parents[1] / "reviewed"


def apply(model):
    source = SOURCE / (model.name + ".json.gz")
    if not source.exists():
        return
    with gzip.open(source, "rt", encoding="utf-8") as handle:
        data = json.load(handle)
    make_material("reviewed_toy", "#ffffff", 0.05, 0.35)
    objects = {obj.name: obj for obj in model.objects}
    for node in data["nodes"]:
        target = objects[node["name"]]
        parts = {}
        for material, geometry in sorted(node["parts"].items()):
            acc = Accum()
            acc.verts, acc.faces, acc.cols = geometry["verts"], geometry["faces"], geometry["cols"]
            assert len(acc.verts) == len(acc.cols) and acc.faces, node["name"]
            assert all(0 <= i < len(acc.verts) for face in acc.faces for i in face), node["name"]
            parts[material] = acc
        temporary = model.mesh("reviewed_replacement", parts.items(), shade="auto")
        target.data = temporary.data
        model.stats[target.name] = model.stats.pop(temporary.name)
        model.objects.remove(temporary)
        model.roots.remove(temporary)
        bpy.data.objects.remove(temporary, do_unlink=True)
        if "location" in node:
            target.location = to_blender(node["location"])
