"""Builds the map data of the Cyberwar chat theme from Natural Earth land outlines.

Run:  python build_map.py   (needs numpy, scipy, shapely, Pillow; the same input always gives the same files)
In:   ne_110m_land.geojson (Natural Earth, public domain), cities.txt, the zone.tab of the tzdata package (public domain)
Out:  ../../ui/img/cyberwar/world.json   coast lines, depth lines, nodes, time zones
      ../../ui/img/cyberwar/land.webp    R: signed distance to the coast, G: city lights

Plane: x = longitude, y = Patterson's cylindrical latitude, both in radians, so the world repeats sideways without a seam.
"""
import json, math, pathlib, re

import numpy as np
import tzdata
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.affinity import translate
from shapely.geometry import LineString, Polygon, box
from shapely.ops import linemerge, unary_union

HERE = pathlib.Path(__file__).parent
OUT = HERE.parents[1] / 'ui/img/cyberwar'
UNIT = 10000                      # integers in world.json per radian
NORTH, SOUTH = 84.0, -57.0        # Antarctica and the pole stay off the map
WIDTH = 1024                      # pixels of land.webp for 360 degrees
RANGE = 10.0                      # pixels of distance that R can tell on either side of the coast
DEPTHS = (0.018, 0.044, 0.084)    # radians from the coast


def patterson(lat):
    p = np.radians(lat)
    return p * (1.0148 + p ** 4 * (0.23185 + p ** 2 * (-0.14499 + p ** 2 * 0.02406)))


TOP, BOTTOM = float(patterson(NORTH)), float(patterson(SOUTH))
HEIGHT = round(WIDTH * (TOP - BOTTOM) / math.tau)


def project(ring):
    a = np.asarray(ring)
    return np.column_stack([np.radians(a[:, 0]), patterson(np.clip(a[:, 1], -89.9, 89.9))])


def land():
    shapes = []
    for feature in json.loads((HERE / 'ne_110m_land.geojson').read_text())['features']:
        shell, *holes = feature['geometry']['coordinates']
        if max(p[1] for p in shell) < -60:
            continue
        shapes.append(Polygon(project(shell), [project(h) for h in holes]).buffer(0))
    one = unary_union(shapes)
    # Three copies side by side, so that nothing knows about the date line. The hairline buffer closes the cut there.
    three = unary_union([translate(one, k * math.tau).buffer(1e-4) for k in (-1, 0, 1)])
    return three.simplify(4e-4)


def parts(shape):
    lines = [shape] if shape.geom_type in ('LineString', 'LinearRing') else [g for g in getattr(shape, 'geoms', []) if g.length]
    return [np.asarray(line.coords) for line in lines]


def outlines(shape):
    """The boundary between -180 and 180 degrees and between the map's upper and lower edge."""
    window = box(-math.pi, BOTTOM, math.pi, TOP)
    cut = shape.boundary.intersection(window)
    if cut.geom_type == 'MultiLineString':
        cut = linemerge(cut)
    result = []
    for line in parts(cut):
        q = np.rint(line * UNIT).astype(int)
        q = q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]
        if len(q) > 1:
            result.append(q)
    return sorted(result, key=lambda q: (-len(q), q[0][0], q[0][1]))


def packed(lines):
    """First point as it is, every other one as the step from its predecessor."""
    return [np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist() for q in lines]


def cities():
    rows = []
    for line in (HERE / 'cities.txt').read_text(encoding='utf-8').splitlines():
        if line and line[0] != '#':
            lat, lon, size, code, name = line.split(' ', 4)
            rows.append((float(lat), float(lon), float(size), code, name))
    return rows


def zones():
    table = {}
    text = (pathlib.Path(tzdata.__file__).parent / 'zoneinfo/zone.tab').read_text(encoding='utf-8')
    for line in text.splitlines():
        if line.startswith('#'):
            continue
        _, where, name = line.split('\t')[:3]
        lat, lon = re.fullmatch(r'([+-]\d+)([+-]\d+)', where).groups()
        def degrees(v, whole):
            digits = v[1:]
            value = int(digits[:whole]) + int(digits[whole:whole + 2]) / 60
            return round(-value if v[0] == '-' else value, 1)
        table[name] = [degrees(lat, 2), degrees(lon, 3)]
    # Names that browsers still report although the table has moved on.
    for old, new in {'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Asia/Saigon': 'Asia/Ho_Chi_Minh',
                     'Europe/Kiev': 'Europe/Kyiv', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Godthab': 'America/Nuuk',
                     'Atlantic/Faeroe': 'Atlantic/Faroe', 'Africa/Asmera': 'Africa/Asmara', 'America/Indianapolis': 'America/Indiana/Indianapolis',
                     'America/Louisville': 'America/Kentucky/Louisville', 'America/Catamarca': 'America/Argentina/Catamarca',
                     'America/Cordoba': 'America/Argentina/Cordoba', 'America/Jujuy': 'America/Argentina/Jujuy', 'America/Mendoza': 'America/Argentina/Mendoza',
                     'America/Coral_Harbour': 'America/Atikokan', 'Pacific/Truk': 'Pacific/Chuuk', 'Pacific/Ponape': 'Pacific/Pohnpei',
                     'Pacific/Enderbury': 'Pacific/Kanton'}.items():
        if new in table:
            table[old] = table[new]
    return dict(sorted(table.items()))


def picture(shape, places):
    """Drawn four times as large, so that the distance field knows the coast far better than one pixel."""
    k = 4
    big = Image.new('L', (WIDTH * k, HEIGHT * k))
    pen = ImageDraw.Draw(big)
    scale = WIDTH * k / math.tau
    to = lambda c: [((x + math.pi) * scale, (TOP - y) * scale) for x, y in c]
    for part in getattr(shape, 'geoms', [shape]):
        pen.polygon(to(part.exterior.coords), fill=255)
        for hole in part.interiors:
            pen.polygon(to(hole.coords), fill=0)
    inside = np.asarray(big) > 127
    pad = int(RANGE * k * 2)
    wide = np.pad(inside, ((0, 0), (pad, pad)), mode='wrap')
    distance = (ndimage.distance_transform_edt(wide) - ndimage.distance_transform_edt(~wide))[:, pad:-pad] / k
    field = distance.reshape(HEIGHT, k, WIDTH, k).mean((1, 3))
    red = np.clip(field / RANGE * 127.5 + 127.5, 0, 255)

    lights = np.zeros((HEIGHT, WIDTH))
    ys, xs = np.mgrid[0:HEIGHT, 0:WIDTH]
    for lat, lon, size, _, _ in places:
        if not SOUTH < lat < NORTH:
            continue
        cx, cy = (math.radians(lon) + math.pi) * WIDTH / math.tau, (TOP - float(patterson(lat))) * WIDTH / math.tau
        dx = (xs + 0.5 - cx + WIDTH / 2) % WIDTH - WIDTH / 2
        reach = 1.6 + 1.25 * size ** 0.36
        d2 = (dx * dx + (ys + 0.5 - cy) ** 2) / (reach * reach)
        lights += min(1.0, 0.34 + 0.2 * size ** 0.4) * (np.exp(-d2) + 0.22 * np.exp(-d2 / 7))
    green = 255 * (1 - np.exp(-1.15 * lights))
    out = np.stack([red, green, np.zeros_like(red)], -1)
    Image.fromarray(np.rint(out).astype(np.uint8)).save(OUT / 'land.webp', lossless=True, quality=100, method=6)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    shape, places = land(), cities()
    coast = outlines(shape)
    depths = [outlines(shape.buffer(d, quad_segs=6).simplify(6e-4)) for d in DEPTHS]
    nodes = [[code, round(lat, 1), round(lon, 1), size] for lat, lon, size, code, _ in places if code != '-']
    data = {'unit': UNIT, 'top': round(TOP, 5), 'bottom': round(BOTTOM, 5), 'range': RANGE, 'coast': packed(coast), 'depths': [packed(d) for d in depths],
            'nodes': nodes, 'zones': zones()}
    (OUT / 'world.json').write_text(json.dumps(data, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    picture(shape, places)
    print('coast', sum(map(len, coast)), 'points, depth lines', [sum(map(len, d)) for d in depths], ',', len(nodes), 'nodes,', len(data['zones']), 'zones,',
          WIDTH, 'x', HEIGHT, {f.name: f.stat().st_size for f in OUT.iterdir()})


if __name__ == '__main__':
    main()
