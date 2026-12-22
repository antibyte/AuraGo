"""Road vehicles with their articulated parts and wheels (MIT).

Every design has its own generator: ``cars`` (the saloon), ``coupes``, ``utes``,
``vans``, ``trucks`` and ``forklift``. Shared parts live in ``autokit``.
"""
from cars import sedan
from coupes import compact, sports, rally
from utes import suv, pickup, police
from vans import van, minibus, bus, ambulance
from trucks import box_truck, tractor_truck, trailer, tanker, tipper, fire_engine
from forklift import forklift
from autokit import wheels  # re-exported by vehicles.py

DESIGNS = {'sedan': sedan, 'compact': compact, 'sports': sports, 'rally': rally,
           'suv': suv, 'pickup': pickup, 'police': police,
           'van': van, 'minibus': minibus, 'bus': bus, 'ambulance': ambulance,
           'box-truck': box_truck, 'tractor-truck': tractor_truck, 'trailer': trailer, 'tanker': tanker,
           'tipper': tipper, 'fire-engine': fire_engine, 'forklift': forklift}


def vehicle(entry):
    return DESIGNS[entry['design']](entry)
