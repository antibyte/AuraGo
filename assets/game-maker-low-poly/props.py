"""Original compact props: storage, streets, furniture, industry, gameplay (MIT).

One generator per design; the modules ``props_*.py`` hold them by theme.
``props(entry)`` is also called by the world packs with their own ids.
"""
from crates import crate_metal
from props_home import DESIGNS as HOME
from props_storage import DESIGNS as STORAGE
from props_street import DESIGNS as STREET
from props_tech import DESIGNS as TECH

DESIGNS = {'crate-metal': crate_metal, **STORAGE, **HOME, **STREET, **TECH}


def props(entry):
    return DESIGNS[entry['design']](entry)
