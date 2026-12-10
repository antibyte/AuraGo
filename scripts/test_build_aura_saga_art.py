import contextlib
import importlib.util
import io
from pathlib import Path
import unittest

from PIL import Image, ImageDraw

SPEC = importlib.util.spec_from_file_location(
    "build_aura_saga_art", Path(__file__).with_name("build-aura-saga-art.py"))
art = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(art)

CELL_W, CELL_H = 200, 300


def raw_sheet(xs: list[int]) -> Image.Image:
    """2x2 grid of 200x300 cells; frame n has a figure whose body starts at xs[n]."""
    im = Image.new("RGBA", (CELL_W * 2, CELL_H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for n, x in enumerate(xs):
        ox, oy = (n % 2) * CELL_W, (n // 2) * CELL_H
        d.rectangle((ox + x, oy + 40, ox + x + 59, oy + 279), fill=(200, 60, 60, 255))
        d.rectangle((ox + x + 15, oy + 10, ox + x + 44, oy + 39), fill=(240, 200, 160, 255))
    return im


def entry(**extra) -> dict:
    e = {"grid": [2, 2], "frames": 4, "cellH": 150, "pivot": "feet",
         "clips": {"idle": {"frames": [0, 1, 2, 3, 2, 1], "ms": 400}}}
    e.update(extra)
    return e


def x_ranges(result: dict) -> list[tuple[int, int]]:
    out = []
    for f in result["frames"]:
        box = f.getchannel("A").point([0 if v < art.BOX_ALPHA else 255 for v in range(256)]).getbbox()
        out.append((box[0], box[2]))
    return out


class AlignTests(unittest.TestCase):
    def test_align_feet_lines_frames_up(self):
        res = art.make_sheet(raw_sheet([100, 70, 100, 70]), entry(align="feet"), "t", False)
        xs = x_ranges(res)
        for r in xs[1:]:
            self.assertLessEqual(abs(r[0] - xs[0][0]), 1, xs)
            self.assertLessEqual(abs(r[1] - xs[0][1]), 1, xs)
        self.assertEqual(len(res["shift"]), 4)

    def test_default_keeps_the_offset(self):
        res = art.make_sheet(raw_sheet([100, 70, 100, 70]), entry(), "t", False)
        xs = x_ranges(res)
        scale = 150 / (res["union"][3] - res["union"][1])
        self.assertAlmostEqual(abs(xs[0][0] - xs[1][0]), 30 * scale, delta=2)

    def test_steady_sheet_has_zero_shifts(self):
        res = art.make_sheet(raw_sheet([80, 80, 80, 80]), entry(align="feet"), "t", False)
        self.assertEqual(list(res["shift"]), [0, 0, 0, 0])

    def test_validate_rejects_bad_align(self):
        def spec(value):
            sheet = entry(prompt="a person", align=value)
            return {"version": 1, "story": "t", "style": "s", "paper": "#ffffff",
                    "sheets": {"p": sheet}}

        art.validate_spec(spec("feet"), "t")
        for value in ("mass", True, 1):
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                art.validate_spec(spec(value), "t")


if __name__ == "__main__":
    unittest.main()
