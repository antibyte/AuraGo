#!/usr/bin/env python3
"""Build the bundled "Paper Theatre" icon theme (id paper_theatre) for the Crazy desktop theme.

Input:  assets/paper-theatre/icons/i01.webp ... i13.webp, nine engraved cut-outs per sheet in a 3 x 3 grid.
Output: ui/img/paper-theatre/ (icons, folders, actions, manifest.json, NOTICE.txt).
Needs Python 3.10+ with Pillow, numpy and scipy. --check verifies the shipped files without them.
"""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets/paper-theatre/icons"
OUT = ROOT / "ui/img/paper-theatre"
TYPE = ROOT / "ui/fonts/special-elite-latin-400-normal.woff2"   # Special Elite, Apache-2.0
BASE = "img/paper-theatre/"
SIZE = 256
INK = {"light": "#17110d", "dark": "#fff6e0"}
PAPER, BLACK = (251, 245, 230), (23, 17, 13)
PINK, YELLOW, BLUE, RED = "#ff2e93", "#ffe100", "#12c9c4", "#ff5a3c"

SHEETS = {
    "i01": "folder folder-open folder-plus blank-doc documents archive zipper package backup",
    "i02": "trash-empty trash-full home desktop monitor server database network cloud",
    "i03": "terminal terminal-app termix code code-studio commandcode browser globe key",
    "i04": "settings tools search help info star heart apps launchpad",
    "i05": "software-store calculator calendar chat agent-chat mail phone users forms",
    "i06": "notes tresor book bookshelf newspaper writer editor clipboard spreadsheet",
    "i07": "image gallery camera pixel video video-studio teevee audio audio-player",
    "i08": "radio personal-radio live-speech rtl-sdr bluetooth looper mesh weather map",
    "i09": "analytics workflow easydrag node-red n8n docker-manager dozzle romm ruview",
    "i10": "layerling ha-switchboard fritz-deluxe leafy cyd-creator gods-eye-view ziro-designer nasscad openscad",
    "i11": "cube printer quakejs galaxa-deluxe chess run olivetin open-webui seismograph",
    "i12": "download upload save scissors sliders eye stop refresh start",
    "i13": "bell - - - sleep - - - -",
}
# Catalog names that reuse a drawing.
SAME = {
    "downloads": "download", "trash": "trash-empty", "folder-symbolic": "folder", "apps-symbolic": "apps",
    "desktop-symbolic": "desktop", "monitor-symbolic": "monitor", "settings-symbolic": "settings", "info-symbolic": "info",
    "sound-symbolic": "audio", "screensaver-symbolic": "sleep", "gallery-action-preview": "eye", "gallery-action-download": "download",
    "gallery-action-delete": "trash-empty", "gallery-action-edit": "editor",
}
# File types: the blank page with printed lines and a label cut out of coloured paper.
PAGES = {
    "text": ("", PINK), "pdf": ("PDF", RED), "python": ("PY", YELLOW), "go": ("GO", BLUE), "javascript": ("JS", YELLOW), "json": ("{ }", PINK),
    "html": ("HTM", RED), "css": ("CSS", BLUE), "markdown": ("MD", PINK), "xml": ("XML", BLUE), "yaml": ("YML", YELLOW),
}
# Structural names are drawn as a bold black glyph on a small slip of coloured paper.
GLYPHS = {
    "arrow-up": "arrow-up", "check-square": "check-square", "square": "square", "chevron-down": "chevron-down", "chevron-left": "chevron-left",
    "chevron-right": "chevron-right", "chevron-up": "chevron-up", "columns": "columns", "contrast": "contrast", "copy": "copy", "eye-off": "eye-off",
    "file-plus": "file-plus", "grid": "grid", "layout": "layout", "list": "list", "maximize": "maximize", "minus": "minus", "redo": "redo",
    "sort": "sort", "undo": "undo", "x": "x", "zoom-in": "zoom-in", "zoom-out": "zoom-out", "zoom-reset": "search",
}
FOLDER_MOTIF = {
    "analytics": "analytics", "apps": "apps", "archive": "archive", "audio": "audio", "backup": "backup", "book": "book", "camera": "camera",
    "cloud": "cloud", "code": "code", "database": "database", "desktop": "desktop", "documents": "documents", "downloads": "download",
    "forms": "forms", "globe": "globe", "heart": "heart", "help": "help", "home": "home", "image": "image", "key": "key", "mail": "mail", "map": "map",
    "network": "network", "package": "package", "phone": "phone", "printer": "printer", "settings": "settings", "share": "users", "text": "editor",
    "tools": "tools", "video": "video", "weather": "weather", "workflow": "workflow",
}
# Apps that the shared catalog leaves to their letters.
ALIASES = {"cheater": "clipboard"}
# Control glyphs that neither the shared symbols nor the supplements contain (24 x 24, line art).
EXTRA = {
    "home": '<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6"/>',
    "bell": '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21.5h4M12 3v2"/>',
    "server": '<path d="M4 4h16v7H4zM4 13h16v7H4zM7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
    "speaker": '<path d="M4 9.5v5h4l5 4v-13l-5 4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
}


def catalog():
    return json.loads((ROOT / "ui/img/papirus/manifest.json").read_text(encoding="utf-8"))


def glyph_sources():
    symbols = ET.parse(ROOT / "ui/img/desktop-mini/symbols.svg").getroot()
    ET.register_namespace("", "http://www.w3.org/2000/svg")
    bodies = json.loads((ROOT / "assets/desktop-icon-themes/supplements.json").read_text(encoding="utf-8"))
    for node in symbols:
        text = "".join(ET.tostring(child, encoding="unicode") for child in node)
        inner = re.sub(r"^<g[^>]*>|</g>$", "", text.replace(' xmlns="http://www.w3.org/2000/svg"', ""))
        bodies[node.get("id")] = inner
    bodies.update(EXTRA)
    return bodies


def svg(body, ink, tile=""):
    inner = f'<g fill="none" stroke="{ink}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">{body.replace("currentColor", ink)}</g>'
    if tile:
        inner = ('<path d="M1.300 2.100L9.800.7 23.200 1.600 22.700 12.800 23.400 22.300 12.100 23.300.8 22.400 1.500 11z" fill="#fbf5e6"/>'
                 f'<path d="M2.700 3.400L10 2.200 21.700 3 21.200 12.700 21.800 20.900 12 21.800 2.300 21 3 11z" fill="{tile}" stroke="#17110d" stroke-width="1.100" stroke-linejoin="round"/>'
                 f'<g transform="translate(4.700 4.500) scale(.61)">{inner}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">{inner}</svg>\n'


def build():
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    from scipy import ndimage

    def cut(sheet):
        """The nine objects of a sheet: every connected cut-out goes to the cell that holds its centre."""
        data = np.asarray(Image.open(SRC / f"{sheet}.webp").convert("RGBA")).copy()
        data[data[..., 3] < 30] = 0
        height, width = data.shape[:2]
        mask = data[..., 3] > 90
        for _ in range(3):
            labels, count = ndimage.label(mask)
            boxes = ndimage.find_objects(labels)
            large = [b for b in boxes if b[0].stop - b[0].start > height * .45 or b[1].stop - b[1].start > width * .45]
            if not large:
                break
            for rows, cols in large:                            # two cut-outs touch: part them where the paper is narrowest
                piece = mask[rows, cols]
                for axis, start, size in ((1, rows.start, height), (0, cols.start, width)):
                    if piece.shape[1 - axis] > size * .45:
                        cover = piece.sum(axis)
                        for line in (size / 3, size * 2 / 3):
                            low, high = round(line - size * .06) - start, round(line + size * .06) - start
                            if low > size * .1 and high < len(cover) - size * .1:
                                at = low + int(cover[low:high].argmin())
                                piece[(slice(at, at + 2), slice(None)) if axis else (slice(None), slice(at, at + 2))] = False
        else:
            raise SystemExit(f"{sheet}: two drawings grow into each other")
        sizes = np.bincount(labels.ravel(), minlength=count + 1)
        centres = ndimage.center_of_mass(mask, labels, range(1, count + 1))
        cells = np.full(count + 1, -1)
        for i, (cy, cx) in enumerate(centres, 1):
            if sizes[i] > 60:
                cells[i] = min(2, int(cy / height * 3)) * 3 + min(2, int(cx / width * 3))
        nearest = ndimage.distance_transform_edt(labels == 0, return_distances=False, return_indices=True)
        owner = cells[labels[tuple(nearest)]]
        found = []
        for index in range(9):
            part = data.copy()
            part[owner != index] = 0
            solid = part[..., 3] > 60
            rows, cols = np.nonzero(solid.sum(1) > 2)[0], np.nonzero(solid.sum(0) > 2)[0]
            found.append(Image.fromarray(part[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1]))
        return found

    def fit(part, box=SIZE - 14, canvas=SIZE, bottom=None):
        scale = box / max(part.size)
        size = tuple(max(1, round(v * scale)) for v in part.size)
        small = part.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")
        out = Image.new("RGBA", (canvas, canvas))
        out.alpha_composite(small, ((canvas - size[0]) // 2, (canvas - size[1]) // 2 if bottom is None else bottom - size[1]))
        return out

    def shadow(image, blur, dx, dy, strength):
        alpha = image.getchannel("A").filter(ImageFilter.GaussianBlur(blur)).point(lambda v: int(v * strength))
        dark = Image.new("RGBA", image.size, (*BLACK, 0))
        dark.putalpha(alpha)
        out = Image.new("RGBA", image.size)
        out.alpha_composite(dark, (dx, dy))
        return out

    parts = {}
    with ThreadPoolExecutor(6) as pool:
        sheets = list(pool.map(cut, SHEETS))
    for names, found in zip(SHEETS.values(), sheets):
        for name, part in zip(names.split(), found):
            if name != "-":
                parts[name] = part

    (OUT / "icons").mkdir(parents=True, exist_ok=True)
    (OUT / "folders").mkdir(exist_ok=True)
    for mode in INK:
        (OUT / "actions" / mode).mkdir(parents=True, exist_ok=True)
    written = set()

    def save(image, relative):
        path = OUT / relative
        image.save(path, "WEBP", quality=88, method=6, alpha_quality=92)
        written.add(path)
        return BASE + relative

    icons = {}
    for name, part in parts.items():
        if name not in ("blank-doc", "seismograph"):
            icons[name] = save(fit(part), f"icons/{name}.webp")

    # The rune on the shield: a wide black line with a paper line on top.
    shield = fit(parts["bluetooth"])
    canvas = Image.new("RGBA", (SIZE * 4, SIZE * 4))
    tool = ImageDraw.Draw(canvas)
    rune = [((128 + dx * 27) * 4, (122 + dy * 29) * 4) for dx, dy in ((-1, 1), (1, -1), (0, -2), (0, 2), (1, 1), (-1, -1))]
    for width, colour in ((22, BLACK), (12, PAPER)):
        tool.line(rune, fill=(*colour, 255), width=width * 4, joint="curve")
        for x, y in (rune[0], rune[-1]):
            tool.ellipse([x - width * 2, y - width * 2, x + width * 2, y + width * 2], fill=(*colour, 255))
    shield.alpha_composite(canvas.resize((SIZE, SIZE), Image.LANCZOS))
    icons["bluetooth"] = save(shield, "icons/bluetooth.webp")

    page = fit(parts["blank-doc"])
    left, top, right, bottom = page.getbbox()
    width, height = right - left, bottom - top
    for number, (name, (label, colour)) in enumerate(PAGES.items()):
        canvas = Image.new("RGBA", (SIZE * 4, SIZE * 4))
        tool = ImageDraw.Draw(canvas)
        for row in range(4 if label else 8):                    # printed lines above the label
            y, end = top + height * (.21 + row * .083), (.52 if row < 2 else (.81, .68, .76)[(row + number) % 3])
            tool.rectangle([(left + width * .19) * 4, (y - 1.9) * 4, (left + width * end) * 4, (y + 1.9) * 4], fill=(*BLACK, 235))
        image = page.copy()
        image.alpha_composite(canvas.resize((SIZE, SIZE), Image.LANCZOS))
        if label:                                               # a scrap of coloured paper, a little crooked and wider than the page
            size = 96
            while ImageFont.truetype(str(TYPE), size).getlength(label) > width * .74:
                size -= 2
            font, wide, tall = ImageFont.truetype(str(TYPE), size * 4), round(width * 1.06), round(height * .36)
            scrap = Image.new("RGBA", (wide * 4, tall * 4))
            tool, rng = ImageDraw.Draw(scrap), np.random.default_rng(number + 3)
            edge = [(x + rng.uniform(-3, 3), y + rng.uniform(-3, 3)) for x, y in ((0, 0), (wide / 2, 0), (wide, 0), (wide, tall), (wide / 2, tall), (0, tall))]
            for inset, tint in ((6, PAPER), (13, BLACK), (17, tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5)))):
                tool.polygon([((x + (inset if x < wide / 2 - 9 else -inset if x > wide / 2 + 9 else 0)) * 4, (y + (inset if y < tall / 2 else -inset)) * 4) for x, y in edge], fill=(*tint, 255))
            tool.text((wide * 2, tall * 2 + size * .08 * 4), label, font=font, fill=(*BLACK, 255), anchor="mm", stroke_width=round(size * .01 * 4), stroke_fill=(*BLACK, 255))
            scrap = scrap.rotate((-4, 3, -2.5, 4)[number % 4], Image.BICUBIC, expand=True).resize((round(wide * 1.08), round(tall * 1.2)), Image.LANCZOS)
            image.alpha_composite(scrap, (round(left + width / 2 - scrap.width / 2), round(top + height * .735 - scrap.height / 2)))
        icons[name] = save(image, f"icons/{name}.webp")

    folder = fit(parts["folder"])
    folders = {"folder": icons["folder"], "folder-open": icons["folder-open"], "folder-plus": icons["folder-plus"], "folder-symbolic": icons["folder"]}
    for name, motif in FOLDER_MOTIF.items():
        image = folder.copy()
        emblem = fit(parts[motif], box=132)
        moved = Image.new("RGBA", image.size)
        moved.alpha_composite(emblem, (0, 24))
        image.alpha_composite(shadow(moved, 3, 2, 4, .38))
        image.alpha_composite(moved)
        folders[name] = save(image, f"folders/{name}.webp")

    bodies = glyph_sources()
    for number, (name, glyph) in enumerate(GLYPHS.items()):
        path = OUT / f"icons/{name}.svg"
        path.write_text(svg(bodies[glyph], "#17110d", (PINK, YELLOW, BLUE, RED)[number % 4]), encoding="utf-8", newline="\n")
        written.add(path)
        icons[name] = f"{BASE}icons/{name}.svg"
    for name, target in SAME.items():
        icons[name] = icons[target]

    reference = json.loads((ROOT / "ui/img/buuf-nestort/manifest.json").read_text(encoding="utf-8"))
    actions = {"light": {}, "dark": {}}
    for mode, ink in INK.items():
        for name in reference["actions"]["light"]:
            body = bodies[name]
            path = OUT / f"actions/{mode}/{name}.svg"
            path.write_text(svg(body, ink), encoding="utf-8", newline="\n")
            written.add(path)
            actions[mode][name] = f"{BASE}actions/{mode}/{name}.svg"

    names = catalog()
    manifest = {
        "version": 2, "name": "Paper Theatre", "source": "assets/paper-theatre", "license": "MIT",
        "icons": {name: icons[name] for name in sorted(names["icons"])}, "aliases": {**names["aliases"], **ALIASES},
        "action_aliases": reference["action_aliases"], "actions": actions, "folder_variants": {"standard": dict(sorted(folders.items()))}, "folder_colors": ["standard"],
        "ornaments": {name: icons[name] for name in ("start", "bell")},
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    (OUT / "NOTICE.txt").write_text(
        "Paper Theatre icon theme\n\nOriginal AuraGo artwork, MIT license.\nThe cut-outs were generated with an image model from the prompts in\n"
        "assets/paper-theatre/icons/prompts.json, then cut, scaled and combined by\nscripts/build-paper-theatre-icons.py. No third-party icon set was used. The labels of the file types\nare set in Special Elite (Apache License 2.0).\n",
        encoding="utf-8", newline="\n")
    for path in OUT.rglob("*"):
        if path.suffix in (".webp", ".svg") and path not in written:
            path.unlink()


def check():
    names = catalog()
    manifest = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
    assert set(manifest["icons"]) == set(names["icons"]), "catalog drift"
    assert manifest["aliases"] == {**names["aliases"], **ALIASES}, "alias drift"
    mini = json.loads((ROOT / "ui/img/desktop-mini/manifest.json").read_text(encoding="utf-8"))["icons"]
    symbols = {node.get("id") for node in ET.parse(ROOT / "ui/img/desktop-mini/symbols.svg").getroot()}
    refs = {*manifest["icons"].values(), *manifest["folder_variants"]["standard"].values(), *manifest["ornaments"].values()}
    for mode in ("light", "dark"):
        assert set(mini) | symbols <= set(manifest["actions"][mode]), "missing controls: " + str((set(mini) | symbols) - set(manifest["actions"][mode]))
        refs |= set(manifest["actions"][mode].values())
    for ref in refs:
        assert ref.startswith(BASE) and ".." not in ref, ref
        assert (ROOT / "ui" / ref).stat().st_size > 60, ref
    shipped = {BASE + path.relative_to(OUT).as_posix() for path in OUT.rglob("*") if path.suffix in (".webp", ".svg")}
    assert shipped == refs, "untracked artwork: " + str(sorted(shipped ^ refs)[:8])
    size = sum((ROOT / "ui" / ref).stat().st_size for ref in refs)
    assert size < 6 * 1024 * 1024, "icon theme too large"
    print(f"Verified Paper Theatre: {len(manifest['icons'])} icons, {len(refs)} files, {size // 1024} KB.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        build()
    check()
