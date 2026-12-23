"""Faceted landscape tiles and continuous transport surfaces."""
from random import Random
from geometry import Mesh
import land_cave
import land_forms
import land_roads
import land_rocks
import land_walks
import land_water

DESIGNS = {name: design for module in (land_forms, land_rocks, land_cave, land_water, land_roads, land_walks)
           for name, design in module.DESIGNS.items()}


def landscape(entry):
    design = entry['design']
    g = Mesh(entry['id'])
    DESIGNS[design](g, Random(design))
    if not g.colliders:
        g.colliders.append(dict(type='mesh', node=g.id + '__body'))
    return g
