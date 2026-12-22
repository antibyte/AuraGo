"""Fourteen ships, each with its own hull, rig and deck (MIT).

The kit lives in ship_hulls (continuous hull loft), ship_rigs (masts, sails,
rigging), ship_fit (guns, ports, deck fittings) and ship_common (published
anchors and moving parts). Each design has its own builder.
"""
from importlib import import_module

from ship_common import SHIP_DIMENSIONS

DESIGNS = {
    'frigate': ('ship_frigate', 'frigate'),
    'galleon': ('ship_galleon', 'galleon'),
    'carrack': ('ship_carrack', 'carrack'),
    'brig': ('ship_brig', 'brig'),
    'junk': ('ship_junk', 'junk'),
    'fishing-boat': ('ship_fishing', 'fishing_boat'),
    'paddle-steamer': ('ship_steam', 'steamer'),
    'ocean-steamer': ('ship_steam', 'steamer'),
    'ironclad': ('ship_steam', 'steamer'),
    'cutter': ('ship_gaff', 'cutter'),
    'sloop': ('ship_gaff', 'sloop'),
    'schooner': ('ship_gaff', 'schooner'),
    'rowboat': ('ship_boats', 'rowboat'),
    'dinghy': ('ship_boats', 'dinghy'),
}


def ship(entry):
    module, name = DESIGNS[entry['design']]
    return getattr(import_module(module), name)(entry)
