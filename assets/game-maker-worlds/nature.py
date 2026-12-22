"""Reef life and maritime vegetation (MIT)."""
from random import Random
from geometry import Mesh
from plant_kit import fit
from plant_reef import REEF

# width (x), height (y), depth (z) in metres; games rely on these extents.
SIZES = {'brain-coral': (1.01, .69, 1.01), 'branching-coral': (1.42, .84, .74), 'sea-fan': (1.54, .90, .20),
         'anemone': (.88, .79, .90)}


def nature(entry):
    d = entry['design']
    if d not in REEF:
        from flora import greenery
        return greenery(entry, True), None, None
    g = Mesh(entry['id'])
    if d == 'sea-fan':
        g.moving_part('fronds', (0, 0, 0), 'sway', (0, 0, 1))
    REEF[d](g, Random(d))
    fit(g, SIZES[d])
    return g, None, None
