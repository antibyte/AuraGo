"""Harbour dispatcher (MIT): modules and port buildings by design name.

Every design is a builder(mesh) in ``harbor_modules.DESIGNS`` or
``harbor_houses.DESIGNS``.
"""
from geometry import Mesh
from harbor_modules import DESIGNS as MODULES
from harbor_houses import DESIGNS as HOUSES

DESIGNS = {**MODULES, **HOUSES}


def harbor(entry):
    g = Mesh(entry['id'])
    DESIGNS[entry['design']](g)
    return g, None, None
