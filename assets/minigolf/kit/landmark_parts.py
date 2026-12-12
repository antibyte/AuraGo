"""Small, vertex-painted architectural parts for the island landmarks (MIT License)."""

from . import shapes
from .palette import hex_to_linear
from .prop import Prop


class Landmark(Prop):
    """Metres, front towards -Y. Colours are sRGB, written bottom to top."""

    def part(self, obj, paint, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), bevel=0, lit=False, smooth=28):
        lo, _, hi = paint.partition("/")
        self.add(obj, "emissive" if lit else "matte", (hex_to_linear(lo), hex_to_linear(hi or lo)),
                 loc=loc, rot=rot, scale=scale, dens=0, bevel=bevel, segments=1, smooth_angle=smooth,
                 weighted=bool(bevel), strength=1.0, jitter=0, ao=0 if lit else 0.6)

    def box(self, paint, loc, size, **opts):
        self.part(shapes.box("beam-%d" % len(self.parts), size), paint, loc, **opts)

    def turn(self, paint, profile, loc=(0, 0, 0), sides=12, **opts):
        self.part(shapes.lathe("turned-%d" % len(self.parts), profile, seg=sides), paint, loc, **opts)

    def rod(self, paint, points, width, **opts):
        self.part(shapes.tube("rod-%d" % len(self.parts), points, radius=width, seg=6), paint, **opts)

    def stone(self, paint, loc, size, detail=1, **opts):
        self.part(shapes.ico_sphere("facet-%d" % len(self.parts), 1, detail), paint, loc, scale=size, **opts)

    def rings(self, paint, rows, **opts):
        self.part(shapes.loft("profile-%d" % len(self.parts), rows), paint, **opts)
