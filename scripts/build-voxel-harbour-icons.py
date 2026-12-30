#!/usr/bin/env python3
"""Build the bundled "Voxel Harbour" icon theme (id voxel_harbour) for the Voxel World desktop theme.

Input:  assets/voxel-harbour/icons/i01.webp ... i13.webp, nine sculptures per sheet in a 3 x 3 grid.
Output: ui/img/voxel-harbour/ (icons, folders, actions, manifest.json, NOTICE.txt).
Needs Python 3.10+ with Pillow and numpy. --check verifies the shipped files without Pillow.
"""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets/voxel-harbour/icons"
OUT = ROOT / "ui/img/voxel-harbour"
BASE = "img/voxel-harbour/"
SIZE = 256
INK = {"light": "#17504f", "dark": "#f2dfb4"}

SHEETS = {
    "i01": "folder folder-open folder-plus blank-doc documents archive zipper package backup",
    "i02": "trash-empty trash-full home desktop monitor server database network cloud",
    "i03": "terminal terminal-app termix code code-studio commandcode browser globe key",
    "i04": "settings tools search help info star heart apps launchpad",
    "i05": "software-store calculator calendar chat agent-chat mail phone users forms",
    "i06": "notes tresor book bookshelf newspaper writer editor clipboard spreadsheet",
    "i07": "image gallery camera pixel video video-studio teevee audio audio-player",
    "i08": "radio personal-radio live-speech rtl-sdr - looper mesh weather map",
    "i09": "analytics workflow easydrag node-red n8n docker-manager dozzle romm ruview",
    "i10": "layerling ha-switchboard fritz-deluxe leafy cyd-creator gods-eye-view ziro-designer nasscad openscad",
    "i11": "cube printer - galaxa-deluxe chess run olivetin open-webui seismograph",
    "i12": "download upload save scissors sliders eye stop refresh ship-wheel",
    "i13": "bluetooth quakejs - - start-medallion bell folder-teal - -",
}
# Catalog names that reuse a sculpture.
SAME = {
    "downloads": "download", "trash": "trash-empty", "folder-symbolic": "folder", "apps-symbolic": "apps",
    "desktop-symbolic": "desktop", "monitor-symbolic": "monitor", "settings-symbolic": "settings", "info-symbolic": "info",
    "sound-symbolic": "audio", "screensaver-symbolic": "star", "gallery-action-preview": "eye", "gallery-action-download": "download",
    "gallery-action-delete": "trash-empty", "gallery-action-edit": "editor",
}
# File types: the blank page with a short label in raised voxel letters and one accent colour.
PAGES = {
    "text": ("", "#17504f"), "code": None, "pdf": ("PDF", "#b8432f"), "python": ("PY", "#2f6d9c"), "go": ("GO", "#1f8c95"),
    "javascript": ("JS", "#b07a12"), "json": ("{ }", "#17504f"), "html": ("HTM", "#c05a2c"), "css": ("CSS", "#356fb0"),
    "markdown": ("MD", "#3f4a55"), "xml": ("XML", "#6f4a9a"), "yaml": ("YML", "#a03d62"),
}
PAGES = {key: value for key, value in PAGES.items() if value}
# Structural names are drawn as a line glyph on a small enamel tile.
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
FONT = {
    "A": "0110 1001 1111 1001 1001", "C": "0111 1000 1000 1000 0111", "D": "1110 1001 1001 1001 1110", "F": "1111 1000 1110 1000 1000",
    "G": "0111 1000 1011 1001 0111", "H": "1001 1001 1111 1001 1001", "J": "0011 0001 0001 1001 0110", "L": "1000 1000 1000 1000 1111",
    "M": "10001 11011 10101 10001 10001", "O": "0110 1001 1001 1001 0110", "P": "1110 1001 1110 1000 1000", "S": "0111 1000 0110 0001 1110",
    "T": "11111 00100 00100 00100 00100", "X": "10001 01010 00100 01010 10001", "Y": "10001 01010 00100 00100 00100",
    "{": "011 010 110 010 011", "}": "110 010 011 010 110", " ": "0 0 0 0 0",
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
        inner = ('<path d="M4 1h16v1h1v1h1v1h1v16h-1v1h-1v1h-1v1H4v-1H3v-1H2v-1H1V4h1V3h1V2h1z" fill="#b98a3a"/>'
                 '<path d="M5 2h14v1h1v1h1v1h1v14h-1v1h-1v1h-1v1H5v-1H4v-1H3v-1H2V5h1V4h1V3h1z" fill="#17605e"/>'
                 '<path d="M5 2h14v1H5zM2 5h1v10H2z" fill="#4fa39c"/>'
                 f'<g transform="translate(4.2 4.2) scale(.65)">{inner}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">{inner}</svg>\n'


def build():
    import numpy as np
    from PIL import Image, ImageFilter
    from scipy import ndimage

    def cut(sheet, index):
        """One sculpture: cell of the sheet without the faint fog, cropped, centred on a square."""
        image = Image.open(SRC / f"{sheet}.webp").convert("RGBA")
        cell = image.width / 3
        x, y = (index % 3) * cell, (index // 3) * cell
        data = np.asarray(image.crop((round(x), round(y), round(x + cell), round(y + cell)))).copy()
        data[data[..., 3] < 30] = 0
        # A sculpture of the row below or above may reach into the cell: drop small loose pieces that touch its border.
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
        dark = Image.new("RGBA", image.size, (52, 30, 8, 0))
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
        if name not in ("blank-doc", "folder-teal", "seismograph"):
            icons[name] = save(fit(part), f"icons/{name}.webp")

    # The image model drew the rune in loose pieces: wipe it off the shield and set it again from voxel blocks.
    shield = np.asarray(fit(parts["bluetooth"])).astype(np.int32)
    middle = np.zeros(shield.shape[:2], bool)
    middle[66:206, 66:190] = True
    pale = middle & (shield[..., 0] > 46)
    pale = np.asarray(Image.fromarray(pale.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(7))) > 0
    enamel = np.median(shield[middle & ~pale & (shield[..., 3] > 250)], axis=0)
    yy, xx = np.nonzero(pale)
    shield[yy, xx] = np.clip(enamel[None] * (1 + ((xx // 5 * 7 + yy // 5 * 13) % 9 - 4)[:, None] * .02 - ((xx % 5 == 0) | (yy % 5 == 0))[:, None] * .12), 0, 255)
    shield[yy, xx, 3] = 255
    rune = np.zeros((SIZE, SIZE, 4), np.uint8)
    points = [(-1, 1), (1, -1), (0, -2), (0, 2), (1, 1), (-1, -1)]
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        for t in np.linspace(0, 1, 40):
            gx, gy = round((ax + (bx - ax) * t) * 26 / 7), round((ay + (by - ay) * t) * 29 / 7)
            for ox in (0, 1):
                x0, y0 = 126 + (gx + ox) * 7 - 7, 128 + gy * 7 - 3
                rune[y0:y0 + 7, x0:x0 + 7] = (240, 226, 198, 255)
                rune[y0:y0 + 1, x0:x0 + 7] = (255, 247, 226, 255)
                rune[y0 + 6:y0 + 7, x0:x0 + 7] = (196, 176, 140, 255)
    shield = Image.fromarray(shield.astype(np.uint8))
    rune = Image.fromarray(rune)
    shield.alpha_composite(shadow(rune, 2, 2, 4, .6))
    shield.alpha_composite(rune)
    icons["bluetooth"] = save(shield, "icons/bluetooth.webp")

    page = fit(parts["blank-doc"])
    page_box = page.getbbox()
    for name, (label, colour) in PAGES.items():
        image = page.copy()
        rgb = tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))
        width, height = page_box[2] - page_box[0], page_box[3] - page_box[1]
        cells = []
        for row in range(4 if label else 9):                    # grey text lines above the label
            y = .26 + row * .075
            cells.append((.17, y, .46 if row < 2 else (.66 if row % 3 else .56), .028, (150, 136, 114)))
        layer = Image.new("RGBA", image.size)
        pixels = np.zeros((SIZE, SIZE, 4), np.uint8)

        def block(x0, y0, w, h, colour3):
            pixels[round(y0):round(y0 + h), round(x0):round(x0 + w)] = (*colour3, 255)

        for x, y, w, h, tint in cells:
            block(page_box[0] + x * width, page_box[1] + y * height, w * width, h * height, tint)
        if label:
            glyphs = [FONT[c].split() for c in label]
            total = sum(len(g[0]) for g in glyphs) + len(glyphs) - 1
            step = min(11, int(width * .74 / total))
            x0, y0 = page_box[0] + (width - total * step) / 2, page_box[1] + height * .60
            for glyph in glyphs:
                for r, line in enumerate(glyph):
                    for c, bit in enumerate(line):
                        if bit == "1":
                            block(x0 + c * step, y0 + r * step, step, step, rgb)
                            block(x0 + c * step, y0 + r * step, step, 1.5, tuple(min(255, int(v * 1.35 + 28)) for v in rgb))
                            block(x0 + c * step, y0 + (r + 1) * step - 1.5, step, 1.5, tuple(int(v * .7) for v in rgb))
                x0 += (len(glyph[0]) + 1) * step
        layer = Image.fromarray(pixels)
        image.alpha_composite(shadow(layer, 1.2, 0, 2, .45))
        image.alpha_composite(layer)
        icons[name] = save(image, f"icons/{name}.webp")

    folder = fit(parts["folder"])
    folders = {"folder": icons["folder"], "folder-open": icons["folder-open"], "folder-plus": icons["folder-plus"], "folder-symbolic": icons["folder"]}
    for name, motif in FOLDER_MOTIF.items():
        image = folder.copy()
        emblem = fit(parts[motif], box=138, bottom=SIZE - 22)
        moved = Image.new("RGBA", image.size)
        moved.alpha_composite(emblem, (0, 0))
        image.alpha_composite(shadow(moved, 5, 3, 6, .5))
        image.alpha_composite(moved)
        folders[name] = save(image, f"folders/{name}.webp")

    bodies = glyph_sources()
    for name, glyph in GLYPHS.items():
        path = OUT / f"icons/{name}.svg"
        path.write_text(svg(bodies[glyph], "#f7e9c6", True), encoding="utf-8", newline="\n")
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
        "version": 2, "name": "Voxel Harbour", "source": "assets/voxel-harbour", "license": "MIT",
        "icons": {name: icons[name] for name in sorted(names["icons"])}, "aliases": {**names["aliases"], **ALIASES},
        "action_aliases": reference["action_aliases"], "actions": actions, "folder_variants": {"standard": dict(sorted(folders.items()))}, "folder_colors": ["standard"],
        "ornaments": {name: icons[name] for name in ("ship-wheel", "start-medallion", "bell")},
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    (OUT / "NOTICE.txt").write_text(
        "Voxel Harbour icon theme\n\nOriginal AuraGo artwork, MIT license.\nThe sculptures were generated with an image model from the prompts in\n"
        "assets/voxel-harbour/icons/prompts.json, then cut, scaled and combined by\nscripts/build-voxel-harbour-icons.py. No third-party icon set was used.\n",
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
    print(f"Verified Voxel Harbour: {len(manifest['icons'])} icons, {len(refs)} files, {size // 1024} KB.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        build()
    check()
