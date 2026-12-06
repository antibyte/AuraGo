"""Aura Drift flora helpers shared by ``flora_a`` and ``flora_b`` (MIT, AuraGo contributors).

Blades, seed ears and flowers are the building blocks of every plant prop. Each helper adds its
shapes to the scenery ``Piece`` it is given and draws its variation from ``piece.rng``, so a prop is
deterministic. Everything here stays cheap: a blade is a three-sided tapered strut (8 triangles),
an ear a four-sided spindle (16) and a flower head a flat ellipsoid (20).
"""

import math

from .shapes import ellipsoid, strut, xf


def blades(p, count, radius, height, lean, colours, origin=(0.0, 0.0, 0.0), r0=0.05, r1=0.012, grad=0.55):
    """A rosette of ``count`` tapered blades around ``origin``; ``colours`` alternate, ``p.rng`` varies them."""
    ox, oy, oz = origin
    for k in range(count):
        a = math.tau * (k + p.rng.uniform(-0.3, 0.3)) / count
        foot = radius * p.rng.uniform(0.1, 1.0)
        h = height * p.rng.uniform(0.68, 1.1)
        reach = foot + lean * p.rng.uniform(0.45, 1.2)
        p.add(strut((ox + math.cos(a) * foot, oy, oz + math.sin(a) * foot), (ox + math.cos(a) * reach, oy + h, oz + math.sin(a) * reach), r0, 3, r1),
              None, colours[k % len(colours)], grad=grad, jitter=0.1)


def ear(r):
    """Seed ear: a slim spindle of radius ``r``."""
    return ellipsoid(r * 0.55, r * 1.7, r * 0.55, 4, 3)


def seed_heads(p, count, radius, height, stem, colour, head_r=0.06, origin=(0.0, 0.0, 0.0)):
    """Thin stems carrying small seed ears."""
    ox, oy, oz = origin
    for k in range(count):
        a = math.tau * (k + p.rng.uniform(-0.2, 0.2)) / count + 0.6
        foot = radius * p.rng.uniform(0.2, 0.9)
        h = height * p.rng.uniform(0.85, 1.12)
        x, z = ox + math.cos(a) * foot, oz + math.sin(a) * foot
        tx, tz = ox + math.cos(a) * (foot + 0.12), oz + math.sin(a) * (foot + 0.12)
        p.add(strut((x, oy, z), (tx, oy + h, tz), 0.022, 3, 0.014), None, stem, grad=0.4, jitter=0.0)
        p.add(ear(head_r), xf((tx, oy + h + head_r * 0.6, tz)), colour, grad=0.2, jitter=0.08)


def flowers(p, count, radius, height, stem, petals, size=0.1, origin=(0.0, 0.0, 0.0)):
    """Stems with flat flower heads; ``petals`` is one colour per flower."""
    ox, oy, oz = origin
    for k in range(count):
        a = math.tau * (k + p.rng.uniform(-0.25, 0.25)) / count + 0.2
        foot = radius * p.rng.uniform(0.3, 1.0)
        h = height * p.rng.uniform(0.8, 1.1)
        x, z = ox + math.cos(a) * foot, oz + math.sin(a) * foot
        tx, tz = ox + math.cos(a) * (foot + 0.1), oz + math.sin(a) * (foot + 0.1)
        p.add(strut((x, oy, z), (tx, oy + h, tz), 0.02, 3, 0.014), None, stem, grad=0.3, jitter=0.0)
        p.add(ellipsoid(size, size * 0.45, size, 5, 3), xf((tx, oy + h, tz)), petals[k % len(petals)], grad=0.1, jitter=0.1)
