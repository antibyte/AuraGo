"""Fish and sea animals with their rigs and poses (MIT)."""
from fishes import fish, FISH
from sea_creatures import CREATURES


def sea_animal(entry):
    """(mesh, bones, pose, clip names) of the animals that are not fish-shaped."""
    if entry['design'] == 'seagull':
        from seabird import seagull
        return seagull(entry)
    return CREATURES[entry['design']](entry)
