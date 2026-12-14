"""Import and verify Beyond's independently loaded original episode illustrations."""
import hashlib
import io
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ui/img/beyond/scenes"
ART = ROOT / "assets/beyond/art"
CAP = {"incognito": 10 << 20, "oracle": 12 << 20, "stuhkreis": 4 << 20, "preview": 512 << 10}


def portraits(*names):
    return [f"ui/img/personas/{name}.png" for name in names]


# (group, columns, rows, transparent, reference sheets)
SHEETS = {
    "theatres": ("incognito", 2, 2, False, []),
    "driving": ("incognito", 1, 1, False, ["theatres"]),
    "coats": ("incognito", 3, 2, True, []),
    "troupe": ("incognito", 3, 2, True, ["coats"]),
    "hosts": ("incognito", 3, 2, True, []),
    "props": ("incognito", 4, 3, True, ["coats"]),
    "village": ("oracle", 1, 1, False, []),
    "vfolk": ("oracle", 4, 4, True, []),
    "curios": ("oracle", 4, 4, True, []),
    "oracle": ("oracle", 2, 2, True, []),
    "posters": ("preview", 1, 2, False, ["coats", "oracle", "village"]),
    "studio": ("stuhkreis", 1, 1, False, []),
    "studio-table": ("stuhkreis", 1, 1, True, []),
    "guests-a": ("stuhkreis", 2, 2, True, portraits("servant", "neutral", "professional", "mistress")),
    "guests-b": ("stuhkreis", 2, 2, True, portraits("thinker", "evil", "secretary", "psycho")),
    "guests-c": ("stuhkreis", 2, 2, True, portraits("punk", "friend", "mcp", "terminator")),
    "speaking-a": ("stuhkreis", 2, 2, True, ["guests-a"]),
    "speaking-b": ("stuhkreis", 2, 2, True, ["guests-b"]),
    "speaking-c": ("stuhkreis", 2, 2, True, ["guests-c"]),
    "studio-poster": ("preview", 1, 1, False, portraits("punk", "thinker", "evil", "neutral")),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def describe(name, data, source):
    group, cols, rows, alpha, refs = SHEETS[name]
    image = Image.open(io.BytesIO(data))
    assert image.format == "WEBP" and image.mode == ("RGBA" if alpha else "RGB"), name
    w, h = image.size
    frames = []
    for row in range(rows):
        for col in range(cols):
            x, y = round(w * col / cols), round(h * row / rows)
            r, b = round(w * (col + 1) / cols), round(h * (row + 1) / rows)
            if alpha:
                mask = image.getchannel("A").crop((x, y, r, b))
                assert sum(mask.histogram()[:12]) > mask.width * mask.height * .25, name
                assert mask.getextrema()[1] > 220, name
            frames.append([x, y, r-x, b-y])
    prompt = (ART / "prompts" / (name + ".txt")).read_text(encoding="utf-8").strip()
    assert prompt and len(bytes.fromhex(source)) == 32
    return dict(pack=group, tool="Codex ImageGen", prompt=prompt, references=refs,
                sourceSha256=source, sha256=digest(data), bytes=len(data), frames=frames)


def budgets(sheets):
    for group, cap in CAP.items():
        total = sum(row["bytes"] for row in sheets.values() if row["pack"] == group)
        if group == "preview":
            total += (OUT.parent / "robinson-bg.webp").stat().st_size
        if total > cap:
            raise ValueError(f"{group} exceeds {cap} bytes")
        print(f"Beyond {group}: {total} / {cap} bytes")


def build(raw):
    sheets, payloads = {}, {}
    for name in SHEETS:
        png = (raw / (name + ".png")).read_bytes()
        image = Image.open(io.BytesIO(png))
        preview = SHEETS[name][0] == "preview"
        if preview:
            image.thumbnail((736, 736), Image.Resampling.LANCZOS)
        elif name == "studio-table":
            image.thumbnail((1200, 600), Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        image.save(encoded, "WEBP", quality=78 if preview else 92, method=5)
        payloads[name] = encoded.getvalue()
        sheets[name] = describe(name, payloads[name], digest(png))
    budgets(sheets)
    OUT.mkdir(exist_ok=True, parents=True)
    for name, data in payloads.items():
        (OUT / (name + ".webp")).write_bytes(data)
    for path, obj in ((ART / "scenes.json", sheets),
                      (OUT / "atlas.json", {key: val["frames"] for key, val in sheets.items()})):
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n",
                        encoding="utf-8", newline="\n")
    return check()


def check():
    sheets = json.loads((ART / "scenes.json").read_text(encoding="utf-8"))
    atlas = json.loads((OUT / "atlas.json").read_text(encoding="utf-8"))
    assert set(SHEETS) == set(sheets) == set(atlas) == {p.stem for p in OUT.glob("*.webp")}
    for name, entry in sheets.items():
        data = (OUT / (name + ".webp")).read_bytes()
        assert describe(name, data, entry["sourceSha256"]) == entry, name
        assert atlas[name] == entry["frames"], name
    budgets(sheets)
    return 0
