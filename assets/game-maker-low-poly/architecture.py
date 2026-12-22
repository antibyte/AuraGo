"""Architecture entry point: complete buildings and the modular 2 m kit (MIT)."""
from mathutils import Vector
from geometry import Mesh
import modules_access
import modules_house
import modules_roof
import modules_scifi
from modules_kit import colliders

DESIGNS = {
    'floor': modules_house.floor, 'ceiling': modules_house.ceiling, 'wall': modules_house.straight,
    'wall-window': modules_house.wall_window, 'wall-door': modules_house.wall_door,
    'corner-outer': modules_house.corner_outer, 'corner-inner': modules_house.corner_inner,
    'pillar': modules_house.pillar, 'beam': modules_house.beam, 'door-hinged': modules_house.door_hinged,
    'window': modules_house.window,
    'stairs': modules_access.stairs, 'ramp': modules_access.ramp, 'railing': modules_access.railing_run,
    'railing-corner': modules_access.railing_corner, 'balcony': modules_access.balcony,
    'ladder': modules_access.ladder,
    'roof-flat': modules_roof.roof_flat, 'roof-slope': modules_roof.roof_slope,
    'roof-ridge': modules_roof.roof_ridge, 'roof-gable': modules_roof.roof_gable,
    'door-sliding': modules_scifi.door_sliding, 'bulkhead': modules_scifi.bulkhead,
    'corridor': modules_scifi.corridor, 'corridor-corner': modules_scifi.corridor_corner,
    'corridor-tee': modules_scifi.corridor_tee, 'corridor-cross': modules_scifi.corridor_cross,
    'room': modules_scifi.room, 'airlock': modules_scifi.airlock, 'lift': modules_scifi.lift,
}
# Pieces without their own ends snap on all four sides of their 2 m cell.
SIDES = (('north', (0, 0, 1)), ('south', (0, 0, -1)), ('east', (1, 0, 0)), ('west', (-1, 0, 0)))


def connection(g,name,at,normal,width=2):
    g.socket(name,at)
    g.connections.append(dict(id=name,position=list(at),normal=list(normal),width=width))


def railing(g,a,b,h=1):
    """Plain steel guard rail, used by the landscape bridges."""
    a,b=Vector(a),Vector(b);count=max(1,round((b-a).length/.5))
    for i in range(count+1):
        p=a+(b-a)*i/count
        g.beam(p,p+Vector((0,h,0)),.045,'steel')
    for y in (.12,h):g.beam(a+Vector((0,y,0)),b+Vector((0,y,0)),.06,'steel')


def architecture(entry):
    from buildings import DESIGNS as BUILDINGS
    design = entry['design']
    if design in BUILDINGS:
        return BUILDINGS[design](entry)
    g = Mesh(entry['id'])
    DESIGNS[design](g)
    g.colliders.extend(colliders(design))
    if not g.connections:
        for name, normal in SIDES:
            connection(g, name, normal, normal)
    return g
