"""Deterministic ambient occlusion baked into the flat vertex colours (MIT).

Every face corner casts cosine weighted rays against the model in its rest pose.
The face colour stays flat; only the occlusion factor varies per corner. All
coordinates are the author coordinates of geometry.Mesh (+Y up).

Set AURAGO_AO=0 to build without occlusion (used to compare geometry).
"""
import math
import os
import re
from mathutils import Vector
from mathutils.bvhtree import BVHTree

RAYS = 40
FLOOR = .4           # darkest factor on the linear colour
GAMMA = .95          # near one keeps half open corners friendly
REACH = .24          # ray length as a share of the largest model extent
REACH_MAX = 2.4      # metres; keeps big buildings and ships from turning murky
CONTACT = .07        # ground contact range as a share of the extent
CONTACT_MAX = .35
CONTACT_STRENGTH = .8
OPEN_FACE = .75      # how far a big face's corners follow its more open centre
PULLS = (.06, .25, .5)   # towards the face centre; further steps for buried corners

# Spinning or steering parts must not carry a one sided shadow: self only.
SELF_ONLY = ('wheel', 'propeller', 'rotor', 'rotate')
# Kinds whose geometry must not shade the rest of the model (it spins away, or
# it is hidden in the rest state).
NO_CAST = ('propeller', 'rotor', 'rotate', 'damage')
# Layers that games remove to look inside.
HIDEABLE = ('roof', 'front-wall')
# Free standing base-origin assets get a soft contact darkening at the ground.
# Modules (walls, floors, roads, terrain, piers) must stay seamless and are not listed.
GROUNDED = re.compile(
    r'(props|vegetation|road|equipment|nature|objects|vehicles)-|'
    r'architecture-(apartment|barn|garage|hangar|house|office|outpost|shop|townhouse|'
    r'warehouse|workshop|water-tower)$|'
    r'harbor-(beach-hut|lighthouse|mooring-post|naval-quarters|shipyard|stilt-house|'
    r'tavern|warehouse|watchtower)$')


def directions():
    """Cosine weighted hemisphere around +Z (Fibonacci spiral, deterministic)."""
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(RAYS):
        radius = math.sqrt((i + .5) / RAYS)
        yield (radius * math.cos(i * golden), radius * math.sin(i * golden), math.sqrt(1 - radius * radius))


HEMISPHERE = tuple(directions())


def newell(points):
    normal = Vector((0, 0, 0))
    for i, a in enumerate(points):
        b = points[(i + 1) % len(points)]
        normal.x += (a.y - b.y) * (a.z + b.z)
        normal.y += (a.z - b.z) * (a.x + b.x)
        normal.z += (a.x - b.x) * (a.y + b.y)
    return normal.normalized() if normal.length > 1e-12 else Vector((0, 1, 0))


def tree(parts):
    vertices, polygons = [], []
    for points, faces in parts:
        start = len(vertices)
        vertices.extend(points)
        polygons.extend([start + i for i in face] for face in faces)
    return BVHTree.FromPolygons(vertices, polygons) if polygons else None


def occlusion(bvh, origin, normal, reach, ground, contact):
    """Return (occlusion 0..1, share of rays leaving through the inside of a solid)."""
    side = normal.orthogonal().normalized()
    other = normal.cross(side)
    blocked = inside = 0.0
    for x, y, z in HEMISPHERE:
        ray = side * x + other * y + normal * z
        hit_normal, distance = None, None
        if bvh is not None:
            _, hit_normal, _, distance = bvh.ray_cast(origin, ray, reach)
        value = 0.0
        if distance is not None:
            if hit_normal.dot(ray) > 0:
                inside += 1
            value = 1 - (distance / reach) ** 2
        if ground is not None and ray.y < -1e-4:
            floor = (origin.y - ground) / -ray.y
            if 0 <= floor < contact:
                value = max(value, CONTACT_STRENGTH * (1 - floor / contact))
        blocked += value
    return blocked / RAYS, inside / RAYS


def factors(model, meshes, skinned):
    """Per part, per polygon, per corner colour factors for ``Mesh.objects``.

    ``meshes`` maps part name to the Blender mesh (already wound outwards).
    """
    if os.environ.get('AURAGO_AO') == '0':
        return {}
    kinds = {m['node']: m['kind'] for m in model.moving}
    parts, kind_of = {}, {}
    for name, mesh in meshes.items():
        points = [Vector(v) for v in model.parts[name]['vertices']]
        parts[name] = (points, [tuple(p.vertices) for p in mesh.polygons])
        kind_of[name] = kinds.get((model.id + '__' + name).replace('.', 'p'))
    every = [v for points, _ in parts.values() for v in points]
    if not every:
        return {}
    low = Vector([min(v[i] for v in every) for i in range(3)])
    high = Vector([max(v[i] for v in every) for i in range(3)])
    extent = max(max(high - low), .01)
    reach = min(REACH * extent, REACH_MAX)
    contact = min(CONTACT * extent, CONTACT_MAX)
    lift = max(.0002, min(.0008 * extent, .004))
    grounded = getattr(model, 'ground_ao', None)
    if grounded is None:
        grounded = bool(GROUNDED.match(model.id))
    ground = low.y - lift if grounded and not skinned and low.y > -.05 else None
    casters = [n for n in parts if kind_of[n] not in NO_CAST and n not in HIDEABLE]
    shared = tree([parts[n] for n in casters])
    result, cache = {}, {}
    for name, (points, faces) in parts.items():
        alone = kind_of[name] in SELF_ONLY
        if alone:
            bvh = tree([parts[name]])
        elif name in casters:
            bvh = shared
        else:
            bvh = tree([parts[n] for n in casters] + [parts[name]])
        scope = name if alone or name not in casters else ''
        materials = model.parts[name]['materials']
        normals = [newell([points[i] for i in face]) for face in faces]
        centres = [sum((points[i] for i in face), Vector()) / len(face) for face in faces]
        # Corners that share position and normal share one sample, so split but
        # coplanar facets shade without seams.
        groups = {}
        for face, normal, centre in zip(faces, normals, centres):
            for index in face:
                key = (tuple(round(c, 5) for c in points[index]), tuple(round(c, 3) for c in normal))
                entry = groups.setdefault(key, [points[index], normal, Vector(), 0])
                entry[2] += centre
                entry[3] += 1

        def sample(key):
            cached = cache.get((scope, key))
            if cached is None:
                point, normal, centre, count = groups[key]
                centre = centre / count
                for pull in PULLS:
                    origin = point.lerp(centre, pull) + normal * lift
                    value, inside = occlusion(bvh, origin, normal, reach,
                                              None if alone else ground, contact)
                    if inside < .5:
                        break
                else:
                    value = None   # buried in another part: take the face mean
                cached = cache[(scope, key)] = (value,)
            return cached[0]

        corner_factors = []
        for face, normal, material, centre in zip(faces, normals, materials, centres):
            if material == 3:
                corner_factors.append([1.0] * len(face))
                continue
            strength = .5 if material == 2 else 1.0
            if skinned:
                strength *= .65
            values = [sample((tuple(round(c, 5) for c in points[i]), tuple(round(c, 3) for c in normal)))
                      for i in face]
            known = [v for v in values if v is not None]
            mean = sum(known) / len(known) if known else .35
            # A big face only touches its neighbours at the corners; without this a
            # flat roof inside a parapet would turn dark as a whole.
            openness = min(OPEN_FACE, max((points[i] - centre).length for i in face) / reach)
            if openness > .15:
                middle, inside = occlusion(bvh, centre + normal * lift, normal, reach,
                                           None if alone else ground, contact)
                if inside < .5:
                    values = [None if v is None else v - max(0.0, v - middle) * openness for v in values]
                    mean = min(mean, middle)
            corner_factors.append([
                1 - strength * (1 - (FLOOR + (1 - FLOOR) * max(0.0, 1 - (mean if v is None else v)) ** GAMMA))
                for v in values])
        result[name] = corner_factors
    return result
