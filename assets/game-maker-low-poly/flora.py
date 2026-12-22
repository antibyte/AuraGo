"""Plants of the land and maritime kits (MIT).

One builder per design lives in the plant_* modules; this file picks it, fits the
result to the catalogue bounds and adds colliders and moving parts.
"""
from random import Random
from geometry import Mesh
from plant_kit import fit
from plant_trees import TREES
from plant_palms import PALMS
from plant_shrubs import SHRUBS
from plant_herbs import HERBS
from plant_ground import GROUND

SPECIES = {**TREES, **PALMS, **SHRUBS, **HERBS, **GROUND}

# width (x), height (y), depth (z) in metres; games rely on these extents.
SIZES = {
    'oak': (5.82, 5.56, 4.81), 'birch': (3.59, 6.52, 2.98), 'pine': (4.27, 7.38, 4.10),
    'spruce': (2.75, 6.33, 2.62), 'palm': (4.46, 6.97, 4.76), 'acacia': (6.52, 4.73, 5.89),
    'baobab': (5.88, 6.17, 5.32), 'alien-tree': (3.91, 5.57, 3.64), 'banyan': (4.00, 5.67, 3.59),
    'mangrove': (4.29, 6.38, 3.65), 'breadfruit': (3.72, 4.91, 3.72), 'coconut-palm': (3.66, 4.26, 3.65),
    'fan-palm': (3.82, 5.08, 3.26), 'bent-palm': (3.62, 5.77, 3.76), 'royal-palm': (4.61, 6.82, 4.55),
    'banana': (3.76, 4.34, 3.66), 'bush-round': (1.47, 1.07, 1.19), 'bush-tall': (1.47, 1.72, 1.34),
    'hedge': (2.54, .89, 1.15), 'alien-bush': (1.30, 1.06, 1.29), 'hibiscus': (1.48, .95, 1.40),
    'sea-grape': (1.29, .94, 1.44), 'fern': (1.82, .80, 1.63), 'grass-short': (.89, .23, .98),
    'grass-tall': (1.16, .74, 1.32), 'flowers': (1.25, .63, 1.32), 'reeds': (1.28, 1.59, 1.41),
    'beach-grass': (1.14, .64, 1.30), 'sea-grass': (1.07, .66, 1.20), 'kelp': (1.46, 1.77, 1.54),
    'cactus-column': (.58, 2.40, .58), 'cactus-branch': (1.60, 2.40, .58), 'cactus-paddle': (1.20, 2.36, .31),
    'stump': (1.30, .79, 1.36), 'log': (2.83, .97, .70),
}

# Trees block movement with a capsule round the stem: (height, radius).
STEMS = {'oak': (5, .3), 'birch': (6, .18), 'pine': (7, .3), 'spruce': (6, .3), 'palm': (6, .3),
         'acacia': (4.5, .3), 'baobab': (6, .65), 'alien-tree': (5, .3)}


def greenery(entry, marine=False):
    d = entry['design']
    g = Mesh(entry['id'])
    if marine and d in ('fern', 'beach-grass', 'sea-grass', 'kelp'):
        g.moving_part('fronds', (0, 0, 0), 'sway', (0, 0, 1))
    SPECIES[d](g, Random(d))
    fit(g, SIZES[d])
    if not marine and d in STEMS:
        h, r = STEMS[d]
        g.colliders.append(dict(type='capsule', center=[0, h / 2, 0], size=[r * 2, h, r * 2]))
    return g


def vegetation(entry):
    return greenery(entry)
