"""Islands, rocks and coastal scenery (MIT)."""
import random
from geometry import Mesh
from coast_cliff import DESIGNS as CLIFFS
from coast_isles import DESIGNS as ISLES
from coast_reef import DESIGNS as REEF
from coast_shore import DESIGNS as SHORE

DESIGNS = {**SHORE, **CLIFFS, **ISLES, **REEF}


def coast(entry):
    g = Mesh(entry['id'])
    DESIGNS[entry['design']](g, random.Random(120 + entry['index']))
    return g, None, None
