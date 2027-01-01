#!/usr/bin/env python3
"""Build the bundled "Giger Dock" icon theme (id giger_dock) for the Giger desktop theme.

Input:  assets/giger-dock/icons/i01.webp ... i13.webp, nine sculpted objects per sheet in a 3 x 3 grid.
Output: ui/img/giger-dock/ (icons, folders, actions, manifest.json, NOTICE.txt).
Needs Python 3.10+ with Pillow, numpy and scipy. --check verifies the shipped files without them.
"""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets/giger-dock/icons"
OUT = ROOT / "ui/img/giger-dock"
TYPE = ROOT / "ui/fonts/7cHmv4okm5zmbtYoK-4.woff2"   # Exo 2 (variable weight), OFL-1.1
BASE = "img/giger-dock/"
SIZE = 256
INK = {"light": "#1a1a16", "dark": "#f3eee3"}
PEARL, DARK = (251, 246, 236), (20, 21, 18)
AMBER, SIGNAL, IVORY, PETROL = "#ffb45e", "#ff7a4a", "#f3eee3", "#6fc3c9"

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
# File types: the blank page with engraved lines and a plate of smoked glass that carries the label.
PAGES = {
    "text": ("", AMBER), "pdf": ("PDF", SIGNAL), "python": ("PY", AMBER), "go": ("GO", PETROL), "javascript": ("JS", AMBER), "json": ("{ }", IVORY),
    "html": ("HTM", SIGNAL), "css": ("CSS", PETROL), "markdown": ("MD", IVORY), "xml": ("XML", PETROL), "yaml": ("YML", AMBER),
}
# Structural names are drawn as a pearl glyph on a dark glass key in a pearl rim.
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
        inner = ('<defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#e6e1d5"/><stop offset="1" stop-color="#a59f91"/></linearGradient>'
                 '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#34352f"/><stop offset=".5" stop-color="#171815"/><stop offset="1" stop-color="#0d0e0c"/></linearGradient></defs>'
                 '<rect x=".8" y=".8" width="22.400" height="22.400" rx="8" fill="url(#r)"/><rect x="2.300" y="2.300" width="19.400" height="19.400" rx="6.600" fill="url(#g)"/>'
                 f'<path d="M8.500 20.300h7" stroke="{tile}" stroke-width="1" stroke-linecap="round"/><g transform="translate(5.400 4.900) scale(.55)">{inner}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">{inner}</svg>\n'


def build():
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    from scipy import ndimage

    def cut(sheet):
        """The nine objects of a sheet: every connected object goes to the cell that holds its centre."""
        data = np.asarray(Image.open(SRC / f"{sheet}.webp").convert("RGBA")).copy()
        alpha = (data[..., 3].astype(np.float32) - 48) / (232 - 48)          # the painter leaves a thin fog around some objects
        data[..., 3] = (np.clip(alpha, 0, 1) * 255).astype(np.uint8)
        firm = ndimage.binary_dilation(ndimage.binary_fill_holes(data[..., 3] > 170), iterations=3)
        data[..., 3][~firm] = 0
        data[data[..., 3] == 0] = 0
        height, width = data.shape[:2]
        mask = data[..., 3] > 90
        for _ in range(3):
            labels, count = ndimage.label(mask)
            boxes = ndimage.find_objects(labels)
            large = [b for b in boxes if b[0].stop - b[0].start > height * .45 or b[1].stop - b[1].start > width * .45]
            if not large:
                break
            for rows, cols in large:                            # two objects touch: part them where the bridge is narrowest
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
        dark = Image.new("RGBA", image.size, (*DARK, 0))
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

    def relief(mask, colour):
        """A dark groove with an amber lamp in it, cut into the lacquer."""
        groove, lamp = mask.filter(ImageFilter.MaxFilter(13)), mask
        out = Image.new("RGBA", mask.size)
        for shape, tint, blur, dy in ((groove, (255, 255, 255), 2.2, 9), (groove, DARK, 1.2, 0), (lamp, colour, 1, 0)):
            layer = Image.new("RGBA", mask.size, (*tint, 0))
            layer.putalpha(shape.filter(ImageFilter.GaussianBlur(blur)))
            out.alpha_composite(layer, (0, dy))
        return out.resize((SIZE, SIZE), Image.LANCZOS)

    def rgb(colour):
        return tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))

    # The rune on the shield.
    shield = fit(parts["bluetooth"])
    canvas = Image.new("L", (SIZE * 4, SIZE * 4))
    tool = ImageDraw.Draw(canvas)
    rune = [((128 + dx * 25) * 4, (120 + dy * 28) * 4) for dx, dy in ((-1, 1), (1, -1), (0, -2), (0, 2), (1, 1), (-1, -1))]
    tool.line(rune, fill=255, width=44, joint="curve")
    for x, y in (rune[0], rune[-1]):
        tool.ellipse([x - 22, y - 22, x + 22, y + 22], fill=255)
    shield.alpha_composite(relief(canvas, rgb(AMBER)))
    icons["bluetooth"] = save(shield, "icons/bluetooth.webp")

    page = fit(parts["blank-doc"])
    left, top, right, bottom = page.getbbox()
    width, height = right - left, bottom - top
    for number, (name, (label, colour)) in enumerate(PAGES.items()):
        canvas = Image.new("RGBA", (SIZE * 4, SIZE * 4))
        tool = ImageDraw.Draw(canvas)
        for row in range(4 if label else 7):                    # engraved lines above the label
            y, end = top + height * (.2 + row * .095), (.54 if row < 2 else (.82, .68, .77)[(row + number) % 3])
            box = [(left + width * .19) * 4, (y - 3) * 4, (left + width * end) * 4, (y + 3) * 4]
            tool.rounded_rectangle([box[0], box[1] + 7, box[2], box[3] + 7], 12, fill=(255, 255, 255, 220))
            tool.rounded_rectangle(box, 12, fill=(112, 104, 90, 255))
        image = page.copy()
        image.alpha_composite(canvas.resize((SIZE, SIZE), Image.LANCZOS))
        if label:
            wide, tall = round(width * 1.1), round(height * .36)
            font, size = None, 100
            while font is None or font.getlength(label) > wide * .8 or size > tall * .86:
                size -= 2
                font = ImageFont.truetype(str(TYPE), size)
                font.set_variation_by_axes([700])
            font = ImageFont.truetype(str(TYPE), size * 4)
            font.set_variation_by_axes([700])
            plate = Image.new("RGBA", (SIZE * 4, SIZE * 4))
            x, y, w, h = round(left + width / 2 - wide / 2) * 4, round(top + height * .735 - tall / 2) * 4, wide * 4, tall * 4
            shape = Image.new("L", plate.size)
            ImageDraw.Draw(shape).rounded_rectangle([x, y, x + w, y + h], h * .36, fill=255)
            inner = Image.new("L", plate.size)
            ImageDraw.Draw(inner).rounded_rectangle([x + 20, y + 20, x + w - 20, y + h - 20], h * .36 - 20, fill=255)
            ramp = np.clip((np.arange(SIZE * 4) - y) / h, 0, 1)[:, None, None]
            rim = np.array([255, 255, 255]) * (1 - ramp) + np.array([168, 160, 144]) * ramp
            glass = np.array([62, 63, 56]) * (1 - ramp) ** 2.2 + np.array([15, 16, 13])
            for mask, tint in ((shape, rim), (inner, glass)):
                layer = Image.fromarray(np.broadcast_to(tint, (SIZE * 4, SIZE * 4, 3)).astype(np.uint8)).convert("RGBA")
                layer.putalpha(mask)
                plate.alpha_composite(layer)
            ImageDraw.Draw(plate).text((x + w / 2, y + h / 2 - size * .04), label, font=font, fill=(*rgb(colour), 255), anchor="mm")
            small = plate.resize((SIZE, SIZE), Image.LANCZOS)
            image.alpha_composite(shadow(small, 3, 0, 4, .5))
            image.alpha_composite(small)
        icons[name] = save(image, f"icons/{name}.webp")

    # The emblem of a folder lies in a dish of smoked glass; pearl on pearl would not show.
    folder = fit(parts["folder"])
    yy, xx = (np.mgrid[0:SIZE * 2, 0:SIZE * 2] + .5) / 2
    far, high = np.hypot(xx - 128, yy - 152), np.clip((yy - 84) / 136, 0, 1)
    layers = np.zeros((SIZE * 2, SIZE * 2, 4), np.float32)
    for radius, top, low in ((70, (150, 142, 124), (255, 255, 252)), (64.5, (64, 65, 58), (17, 18, 15))):
        cover = np.clip((radius - far) * 2 + .5, 0, 1)[..., None]
        tint = np.array(top) * (1 - high[..., None]) + np.array(low) * high[..., None]
        layers[..., :3] = layers[..., :3] * (1 - cover) + tint * cover
        layers[..., 3:] = np.maximum(layers[..., 3:], cover * 255)
    layers[..., :3] *= np.where((far < 64.5) & (far > 52), 1 - .45 * (far - 52) / 12.5 * (1 - high), 1)[..., None]
    dish = Image.fromarray(layers.astype(np.uint8)).resize((SIZE, SIZE), Image.LANCZOS)
    folders = {"folder": icons["folder"], "folder-open": icons["folder-open"], "folder-plus": icons["folder-plus"], "folder-symbolic": icons["folder"]}
    for name, motif in FOLDER_MOTIF.items():
        image = folder.copy()
        image.alpha_composite(dish)
        moved = Image.new("RGBA", image.size)
        moved.alpha_composite(fit(parts[motif], box=100), (0, 24))
        image.alpha_composite(shadow(moved, 4, 0, 5, .6))
        image.alpha_composite(moved)
        folders[name] = save(image, f"folders/{name}.webp")

    bodies = glyph_sources()
    for name, glyph in GLYPHS.items():
        path = OUT / f"icons/{name}.svg"
        path.write_text(svg(bodies[glyph], INK["dark"], AMBER), encoding="utf-8", newline="\n")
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
        "version": 2, "name": "Giger Dock", "source": "assets/giger-dock", "license": "MIT",
        "icons": {name: icons[name] for name in sorted(names["icons"])}, "aliases": {**names["aliases"], **ALIASES},
        "action_aliases": reference["action_aliases"], "actions": actions, "folder_variants": {"standard": dict(sorted(folders.items()))}, "folder_colors": ["standard"],
        "ornaments": {name: icons[name] for name in ("start", "bell")},
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    (OUT / "NOTICE.txt").write_text(
        "Giger Dock icon theme\n\nOriginal AuraGo artwork, MIT license.\nThe objects were generated with an image model from the prompts in\n"
        "assets/giger-dock/icons/prompts.json, then cut, scaled and combined by\nscripts/build-giger-dock-icons.py. No third-party icon set was used. The labels of the file types\nare set in Exo 2 (SIL Open Font License 1.1).\n",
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
    print(f"Verified Giger Dock: {len(manifest['icons'])} icons, {len(refs)} files, {size // 1024} KB.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        build()
    check()
