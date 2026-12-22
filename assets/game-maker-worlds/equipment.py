"""Ship and dive equipment, cargo and machinery (MIT).

One generator per design; the modules ``gear_*.py`` hold them by theme.
"""
from importlib import import_module

MODULES = ('gear_guns', 'gear_deck', 'gear_fittings', 'gear_cargo', 'gear_machines', 'gear_clockwork')
DESIGNS = {}
for _name in MODULES:
    try:
        DESIGNS.update(import_module(_name).DESIGNS)
    except ModuleNotFoundError as error:
        if error.name != _name:
            raise


def equipment(entry):
    return DESIGNS[entry['design']](entry), None, None
