"""Check retained reconstruction coverage and rigid-part inputs without Blender (MIT)."""
import gzip
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROPS = {"grandstand", "gnome_statue", "hotdog_stand", "camper_van", "chalet", "cablecar_pylon",
         "water_tower", "windmill_pump", "lighthouse", "tugboat", "ufo", "rover", "watermill",
         "hunting_hide", "cooling_tower", "chem_tank", "research_station", "snow_cat", "food_truck", "metro_entrance"}


def check():
    sources = json.loads((HERE / "sources.json").read_text(encoding="utf-8"))["assets"]
    assert len(sources) == 20 and {s["id"] for s in sources} == PROPS
    groups = {}
    for source in sources:
        for key in ("image_sha256", "model_sha256"):
            assert len(source[key]) == 64 and all(c in "0123456789abcdef" for c in source[key])
        assert source["request_id"] and len(source["request_id"]) == 32, source["id"]
        group = source["group"]
        if group not in groups:
            with gzip.open(HERE / (group + ".json.gz"), "rt", encoding="utf-8") as handle:
                groups[group] = json.load(handle)
        assert source["node"] in {n["name"] for n in groups[group]["nodes"]}, source["id"]
    for group, data in groups.items():
        names = [n["name"] for n in data["nodes"]]
        assert len(names) == len(set(names)), group
        for node in data["nodes"]:
            assert node["parts"], (group, node["name"])
            for geometry in node["parts"].values():
                verts, faces, cols = geometry["verts"], geometry["faces"], geometry["cols"]
                assert verts and faces and len(verts) == len(cols), group
                assert all(len(v) == 3 and all(math.isfinite(c) for c in v) for v in verts), group
                assert all(len(c) == 4 and all(0 <= v <= 1 for v in c) for c in cols), group
                assert all(len(f) >= 3 and all(isinstance(i, int) and 0 <= i < len(verts) for i in f) for f in faces), group
        if group == "scenery-desert":
            assert "rotor" in names and next(n for n in data["nodes"] if n["name"] == "rotor")["location"][1] > 6
    print("Verified 20 retained scenery and prop reconstructions")


if __name__ == "__main__":
    check()
