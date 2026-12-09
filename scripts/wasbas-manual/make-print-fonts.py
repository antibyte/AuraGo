"""Static Inter for the WasBas Handbook print book (handbook Part 0 section 20.2 B4, H-21).

Chrome prints text in a variable font into a PDF as Type 3 glyph outlines; a static font is embedded as a real
TrueType font. ui/fonts holds Inter only as variable woff2 subsets (one file per subset for every weight from 300
to 700, see ui/fonts/fonts.css). This script instances each subset at the weights the print book uses (400, 500
and 600, upright only: Chrome slants italic text from the upright face, as it does with the variable font) and
writes static TrueType files plus a copy of Inter's license to scripts/wasbas-manual/fonts/.
scripts/wasbas-manual/print.css declares them as the font family "Inter Print" with the unicode ranges of
fonts.css. Only the print book uses them; nothing under scripts/ ships.

The build does not run this script; its output is committed. Run it from any directory with a Python that has
fonttools and brotli (brotli reads woff2):

    python -m pip install fonttools brotli
    python scripts/wasbas-manual/make-print-fonts.py
"""

import shutil
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "ui" / "fonts"
OUT_DIR = ROOT / "scripts" / "wasbas-manual" / "fonts"
LICENSE = "Inter-LICENSE.txt"
FAMILY = "Inter"

# The Inter files of ui/fonts/fonts.css, in its order, with the subset name used in the output file name.
SUBSETS = [
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2JL7SUc.woff2", "cyrillic-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa0ZL7SUc.woff2", "cyrillic"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2ZL7SUc.woff2", "greek-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1pL7SUc.woff2", "greek"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2pL7SUc.woff2", "vietnamese"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa25L7SUc.woff2", "latin-ext"),
    ("UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2", "latin"),
]

# The weights of print.css, of the page boxes of print-html.mjs and of the content sheet, with their style names.
WEIGHTS = [(400, "Regular"), (500, "Medium"), (600, "SemiBold")]

# OS/2 fsSelection bits ITALIC, BOLD and REGULAR.
FS_STYLE_BITS = 0x01 | 0x20 | 0x40
FS_REGULAR = 0x40


def fail(message):
    raise SystemExit("make-print-fonts: " + message)


def axis_limits(font, source_name, weight):
    """Pins every axis: wght at the weight, any other axis (for example opsz) at its default."""
    if "fvar" not in font:
        fail(source_name + " is not a variable font")
    limits = {}
    for axis in font["fvar"].axes:
        if axis.axisTag == "wght":
            if not axis.minValue <= weight <= axis.maxValue:
                fail(f"{source_name}: weight {weight} is outside the wght axis {axis.minValue:g} to {axis.maxValue:g}")
            limits["wght"] = weight
        else:
            limits[axis.axisTag] = axis.defaultValue
    if "wght" not in limits:
        fail(source_name + " has no wght axis")
    return limits


def set_names(font, weight, style):
    """Names the instance "Inter <style>" with the PostScript name Inter-<style>, which the PDF shows as BaseFont."""
    name = font["name"]
    for name_id in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
        name.removeNames(nameID=name_id)
    full = f"{FAMILY} {style}"
    postscript = f"{FAMILY}-{style}"
    if style == "Regular":
        name.setName(FAMILY, 1, 3, 1, 0x409)
    else:
        name.setName(full, 1, 3, 1, 0x409)
        name.setName(FAMILY, 16, 3, 1, 0x409)
        name.setName(style, 17, 3, 1, 0x409)
    name.setName("Regular", 2, 3, 1, 0x409)
    name.setName(postscript + ";static print instance", 3, 3, 1, 0x409)
    name.setName(full, 4, 3, 1, 0x409)
    name.setName(postscript, 6, 3, 1, 0x409)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection = (os2.fsSelection & ~FS_STYLE_BITS) | (FS_REGULAR if style == "Regular" else 0)
    os2.fsType = 0
    font["head"].macStyle = 0


def make(source, subset, weight, style):
    font = TTFont(str(source), recalcTimestamp=False)
    static = instancer.instantiateVariableFont(font, axis_limits(font, source.name, weight))
    for tag in ("fvar", "gvar"):
        if tag in static:
            fail(f"{source.name} at {weight}: the instance still has a {tag} table")
    set_names(static, weight, style)
    static.flavor = None
    static.flavorData = None
    static.recalcTimestamp = False
    target = OUT_DIR / f"{FAMILY}-{style}-{subset}.ttf"
    static.save(str(target))
    glyphs = len(static.getGlyphOrder())
    check = TTFont(str(target))
    if check.flavor is not None or "fvar" in check or "glyf" not in check:
        fail(f"{target.name} is not a static TrueType font")
    check.close()
    print(f"make-print-fonts: {target.relative_to(ROOT).as_posix()} ({target.stat().st_size} bytes, {glyphs} glyphs)")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for file_name, subset in SUBSETS:
        source = SOURCE_DIR / file_name
        if not source.is_file():
            fail(f"{source} is missing")
        for weight, style in WEIGHTS:
            make(source, subset, weight, style)
    shutil.copyfile(SOURCE_DIR / LICENSE, OUT_DIR / LICENSE)
    count = len(SUBSETS) * len(WEIGHTS)
    print(f"make-print-fonts: {count} fonts and {LICENSE} written to {OUT_DIR.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
