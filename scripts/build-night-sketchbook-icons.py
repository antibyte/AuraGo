#!/usr/bin/env python3
"""Build the bundled "Night Sketchbook" icon theme (id night_sketchbook) for the Electronic Dreams desktop theme.

Input:  assets/night-sketchbook/icons/i01.webp ... i13.webp, nine coloured pen drawings per sheet in a 3 x 3 grid.
Output: ui/img/night-sketchbook/ (icons, folders, actions, manifest.json, NOTICE.txt).
Needs Python 3.10+ with Pillow, numpy and scipy. --check verifies the shipped files without them.
"""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets/night-sketchbook/icons"
OUT = ROOT / "ui/img/night-sketchbook"
HAND = ROOT / "ui/fonts/4iC86LVlZsRSjQhpWGedwyOoW-0A6_kpsyNmpAzHGQ.woff2"   # Shadows Into Light Two, OFL-1.1
BASE = "img/night-sketchbook/"
SIZE = 256
INK = {"light": "#1b2f63", "dark": "#fff3d4"}
CREAM, NAVY, CORAL = (252, 240, 213), (20, 38, 79), (196, 64, 47)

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
    "i13": "bell - - - - sheep - - -",
}
# Catalog names that reuse a drawing.
SAME = {
    "downloads": "download", "trash": "trash-empty", "folder-symbolic": "folder", "apps-symbolic": "apps",
    "desktop-symbolic": "desktop", "monitor-symbolic": "monitor", "settings-symbolic": "settings", "info-symbolic": "info",
    "sound-symbolic": "audio", "screensaver-symbolic": "sheep", "gallery-action-preview": "eye", "gallery-action-download": "download",
    "gallery-action-delete": "trash-empty", "gallery-action-edit": "editor",
}
# File types: the blank page with a few ink lines and a handwritten label underlined in crayon.
PAGES = {
    "text": ("", "#1c4c9c"), "pdf": ("PDF", "#b8372a"), "python": ("PY", "#2a63a8"), "go": ("GO", "#1f7f95"),
    "javascript": ("JS", "#9a6a08"), "json": ("{ }", "#1c4c9c"), "html": ("HTM", "#b8532a"), "css": ("CSS", "#2f62b0"),
    "markdown": ("MD", "#2c4270"), "xml": ("XML", "#64489a"), "yaml": ("YML", "#a03d62"),
}
# Structural names are drawn as a line glyph on a small slip of blue paper.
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


def svg(body, ink, tile=False):
    inner = f'<g fill="none" stroke="{ink}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">{body.replace("currentColor", ink)}</g>'
    if tile:
        inner = ('<path d="M4.500.6C9 .3 15 .3 19.700.6c2.500.3 3.600 1.600 3.700 3.900.3 5 .3 10 0 15.200-.2 2.300-1.400 3.500-3.700 3.700-5 .3-10 .3-15.200 0C2.200 23.200 1 22 .7 19.600.4 14.500.4 9.500.7 4.400 1 2.100 2.200.8 4.500.6z" fill="#fcf0d5"/>'
                 '<path d="M5.200 2.300c4.600-.4 9-.4 13.600 0 1.900.1 2.800 1 2.900 2.900.3 4.500.3 9 0 13.500-.1 1.900-1.100 2.900-2.900 3-4.600.3-9 .3-13.600 0-1.800-.1-2.800-1.100-2.900-3-.3-4.500-.3-9 0-13.500.1-1.800 1.100-2.800 2.900-2.900z" fill="#3f72c4" stroke="#14264f" stroke-width="1.100"/>'
                 '<path d="M14.500 20.300l5.700-5.600M17 20.300l3.200-3.100M12 20.300l8.200-8" stroke="#14264f" stroke-opacity=".34" stroke-width=".6" stroke-linecap="round"/>'
                 f'<g transform="translate(4.500 4.500) scale(.625)">{inner}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">{inner}</svg>\n'


def build():
    import math

    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    from scipy import ndimage

    def cut(sheet, index):
        """One drawing: cell of the sheet without the faint fog, cropped, centred on a square."""
        image = Image.open(SRC / f"{sheet}.webp").convert("RGBA")
        wide, tall = image.width / 3, image.height / 3
        x, y = (index % 3) * wide, (index // 3) * tall
        data = np.asarray(image.crop((round(x), round(y), round(x + wide), round(y + tall)))).copy()
        data[data[..., 3] < 30] = 0
        # A drawing of the row below or above may reach into the cell: drop small loose pieces that touch its border.
        labels, count = ndimage.label(data[..., 3] > 60)
        sizes, rim = np.bincount(labels.ravel()), 6
        border = np.unique(np.concatenate([labels[:rim].ravel(), labels[-rim:].ravel(), labels[:, :rim].ravel(), labels[:, -rim:].ravel()]))
        stray = [i for i in border if i and sizes[i] < sizes[1:].max() * .12]
        data[ndimage.binary_dilation(np.isin(labels, stray), iterations=4) & ~np.isin(labels, np.setdiff1d(np.arange(1, count + 1), stray))] = 0
        solid = data[..., 3] > 60
        rows, cols = np.nonzero(solid.sum(1) > 2)[0], np.nonzero(solid.sum(0) > 2)[0]
        part = Image.fromarray(data).crop((cols[0], rows[0], cols[-1] + 1, rows[-1] + 1))
        return part

    def fit(part, box=SIZE - 14, canvas=SIZE, bottom=None):
        scale = box / max(part.size)
        size = tuple(max(1, round(v * scale)) for v in part.size)
        small = part.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")
        out = Image.new("RGBA", (canvas, canvas))
        out.alpha_composite(small, ((canvas - size[0]) // 2, (canvas - size[1]) // 2 if bottom is None else bottom - size[1]))
        return out

    def shadow(image, blur, dx, dy, strength):
        alpha = image.getchannel("A").filter(ImageFilter.GaussianBlur(blur)).point(lambda v: int(v * strength))
        dark = Image.new("RGBA", image.size, (8, 20, 56, 0))
        dark.putalpha(alpha)
        out = Image.new("RGBA", image.size)
        out.alpha_composite(dark, (dx, dy))
        return out

    parts = {}
    for sheet, names in SHEETS.items():
        for index, name in enumerate(names.split()):
            if name != "-":
                parts[name] = cut(sheet, index)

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

    def pen(draw_on, points, width, colour, wobble=1.1, seed=1):
        """A slightly uneven pen line through the points, on a canvas that is four times as large."""
        rng = np.random.default_rng(seed)
        line = []
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            steps = max(2, int(math.hypot(bx - ax, by - ay) / 6))
            line += [(ax + (bx - ax) * t / steps, ay + (by - ay) * t / steps) for t in range(steps)]
        line.append(points[-1])
        drift = ndimage.gaussian_filter1d(rng.standard_normal((len(line), 2)), 3, axis=0, mode="nearest") * wobble * 2.4
        line = [((x + dx) * 4, (y + dy) * 4) for (x, y), (dx, dy) in zip(line, drift)]
        draw_on.line(line, fill=colour, width=round(width * 4), joint="curve")
        for x, y in (line[0], line[-1]):
            draw_on.ellipse([x - width * 2, y - width * 2, x + width * 2, y + width * 2], fill=colour)

    # The rune on the shield: a wide ink line with a cream line on top.
    shield = fit(parts["bluetooth"])
    canvas = Image.new("RGBA", (SIZE * 4, SIZE * 4))
    rune = [(128 + dx * 27, 122 + dy * 29) for dx, dy in ((-1, 1), (1, -1), (0, -2), (0, 2), (1, 1), (-1, -1))]
    for width, colour in ((17, (*NAVY, 255)), (9.5, (*CREAM, 255))):
        pen(ImageDraw.Draw(canvas), rune, width, colour, seed=4)
    shield.alpha_composite(canvas.resize((SIZE, SIZE), Image.LANCZOS))
    icons["bluetooth"] = save(shield, "icons/bluetooth.webp")

    page = fit(parts["blank-doc"])
    left, top, right, bottom = page.getbbox()
    width, height = right - left, bottom - top
    for number, (name, (label, colour)) in enumerate(PAGES.items()):
        rgb = tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))
        canvas = Image.new("RGBA", (SIZE * 4, SIZE * 4))
        tool = ImageDraw.Draw(canvas)
        for row in range(4 if label else 8):                    # lines of writing above the label
            y, end = top + height * (.23 + row * .082), (.50 if row < 2 else (.80, .68, .76)[(row + number) % 3])
            pen(tool, [(left + width * .19, y), (left + width * end, y)], 3.1, (92, 112, 154, 255), .5, seed=number * 10 + row)
        if label:
            size = 100
            while ImageFont.truetype(str(HAND), size).getlength(label) > width * .66:
                size -= 2
            font = ImageFont.truetype(str(HAND), size * 4)
            tool.text(((left + width * .5) * 4, (top + height * .83) * 4), label, font=font, fill=(*rgb, 255), anchor="ms", stroke_width=round(size * .045 * 4), stroke_fill=(*rgb, 255))
            pen(tool, [(left + width * .19, top + height * .885), (left + width * .81, top + height * .875)], 5, (*rgb, 235), .9, seed=number + 70)
        image = page.copy()
        image.alpha_composite(canvas.resize((SIZE, SIZE), Image.LANCZOS))
        icons[name] = save(image, f"icons/{name}.webp")

    folder = fit(parts["folder"])
    folders = {"folder": icons["folder"], "folder-open": icons["folder-open"], "folder-plus": icons["folder-plus"], "folder-symbolic": icons["folder"]}
    for name, motif in FOLDER_MOTIF.items():
        image = folder.copy()
        emblem = fit(parts[motif], box=132)
        moved = Image.new("RGBA", image.size)
        moved.alpha_composite(emblem, (0, 26))
        image.alpha_composite(shadow(moved, 3, 2, 4, .38))
        image.alpha_composite(moved)
        folders[name] = save(image, f"folders/{name}.webp")

    bodies = glyph_sources()
    for name, glyph in GLYPHS.items():
        path = OUT / f"icons/{name}.svg"
        path.write_text(svg(bodies[glyph], "#fff6e0", True), encoding="utf-8", newline="\n")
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
        "version": 2, "name": "Night Sketchbook", "source": "assets/night-sketchbook", "license": "MIT",
        "icons": {name: icons[name] for name in sorted(names["icons"])}, "aliases": {**names["aliases"], **ALIASES},
        "action_aliases": reference["action_aliases"], "actions": actions, "folder_variants": {"standard": dict(sorted(folders.items()))}, "folder_colors": ["standard"],
        "ornaments": {name: icons[name] for name in ("start", "bell")},
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    (OUT / "NOTICE.txt").write_text(
        "Night Sketchbook icon theme\n\nOriginal AuraGo artwork, MIT license.\nThe drawings were generated with an image model from the prompts in\n"
        "assets/night-sketchbook/icons/prompts.json, then cut, scaled and combined by\nscripts/build-night-sketchbook-icons.py. No third-party icon set was used. The labels of the file types\nare set in Shadows Into Light Two (SIL Open Font License 1.1).\n",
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
    print(f"Verified Night Sketchbook: {len(manifest['icons'])} icons, {len(refs)} files, {size // 1024} KB.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        build()
    check()
