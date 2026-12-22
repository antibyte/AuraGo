"""The sixteen modular harbour pieces (MIT): design name -> builder(mesh).

Connections are part of the game contract and stay with the pieces.
"""
from harbor_walls import wall, window_wall, doorway, door, floor, pitched_roof, flat_roof
from harbor_dock import (stairs, ramp, pier, pier_corner, pier_cross, railing, railing_corner, mooring_post,
                         dock_ladder)


def _connected(build, **points):
    def run(g):
        build(g)
        g.connections = [dict(id=name, position=list(at)) for name, at in points.items()]
    return run


_ENDS = dict(north=(0, 0, 1), south=(0, 0, -1))

DESIGNS = {
    'floor': _connected(floor, **_ENDS),
    'wall': wall,
    'window-wall': window_wall,
    'doorway': doorway,
    'pitched-roof': _connected(pitched_roof, **_ENDS),
    'flat-roof': _connected(flat_roof, **_ENDS),
    'door': door,
    'stairs': stairs,
    'ramp': ramp,
    'pier': _connected(pier, **_ENDS),
    'pier-corner': _connected(pier_corner, south=(0, 0, -1), east=(2, 0, -.5)),
    'pier-cross': _connected(pier_cross, **_ENDS, east=(1.55, 0, 0), west=(-1.55, 0, 0)),
    'railing': railing,
    'railing-corner': railing_corner,
    'mooring-post': mooring_post,
    'dock-ladder': dock_ladder,
}
