"""Entry point of the space category: ships, satellites, stations, planets (MIT)."""
from orbit import STATIONS
from planets import world
from starships import SHIPS

DESIGNS = {**SHIPS, **STATIONS}


def space(entry):
    return DESIGNS.get(entry['design'], world)(entry)
