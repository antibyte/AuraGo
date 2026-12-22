"""Geometry and material audit of exported LOD0 models (plain Python + numpy, MIT).

    python audit.py                              # both committed packs
    python audit.py --out <draft> [--only a,b]   # a draft build
    python audit.py --report <file>              # also write the text there

Models are measured in their rest pose with node transforms applied. An island
is a set of triangles of one node connected through shared positions.

zfight      same-facing coplanar faces of different islands overlap and are visible
duplicate   two triangles on the same three positions
degenerate  zero area, or a needle thinner than 0.2 mm and 500 times longer
floating    a group of islands farther than max(3 mm, 0.3 % of size) from the rest
            (for base origin the ground counts as support)
ground      vertices below y = -1 mm on a base-origin asset
budget      LOD0 triangles above the category budget
materials   more than six
white-light emissive factor (almost) white
inverted    closed island with negative volume
winding     closed island with faces wound against their neighbours

Exit code 1 if anything is found.
"""
from pathlib import Path
from collections import Counter, defaultdict
from multiprocessing import Pool
import argparse
import json
import re
import sys
import numpy as np
from gltf_read import GLB

HERE = Path(__file__).resolve().parent
PACKS = HERE.parents[1] / 'internal/gamemaker/asset_packs'
PACK_IDS = ('aurago-low-poly', 'aurago-pirates-3d')
TYPES = ('zfight', 'duplicate', 'degenerate', 'floating', 'ground', 'budget', 'materials',
         'white-light', 'inverted', 'winding')
# Weight per finding for the ranking of the worst models.
WEIGHT = dict(zfight=4, floating=3, inverted=3, ground=3, budget=5, materials=5, duplicate=2,
              winding=2, degenerate=1)
WEIGHT['white-light'] = 2
LINES_PER_TYPE = 8
# Separate pieces on purpose: planet rings and the two first-person arms.
DETACHED_BY_DESIGN = re.compile(r'space-planet-|fps-arms-')
# Origin on the deck: piles and the dock ladder reach into the water; the stair foot sits 18 mm deep.
BELOW_GROUND_BY_DESIGN = re.compile(r'harbor-(pier|dock-ladder|stairs)')


def budget(asset):
    """Triangle budget from the art direction brief."""
    i, category = asset['id'], asset['category']
    if category in ('vegetation', 'nature'):
        if re.search(r'-(oak|birch|pine|spruce|palm[\w-]*|acacia|baobab|alien-tree|mangrove|banana|banyan|breadfruit)$', i):
            return 2800
        return 2000 if re.search(r'bush|hedge|cactus|coral|stump|log|hibiscus|sea-grape|sea-grass|kelp', i) else 1200
    if category == 'road':
        return 7000 if re.search(r'truck|bus|tanker|tipper|fire-engine|trailer|ambulance', i) else 5500
    if category == 'space':
        return 5200 if re.search(r'planet|moon|asteroid', i) else 5500
    if category == 'equipment':
        if re.search(r'boiler|pump|diving-bell', i):
            return 2500
        return 3800 if re.search(r'cannon|gun|harpoon|gear-mechanism', i) else 2000
    if category == 'harbor':
        buildings = r'hut|house|warehouse|tavern|shipyard|watchtower|lighthouse|quarters'
        return 12000 if re.search(buildings, i) else 2000
    if i in ('coast-sea-cave', 'coast-rocky-island'):     # landmarks of 7 m and 15 m
        return 7200
    if i == 'animals-octopus':                          # eight arms with suckers
        return 5000
    return dict(props=2000, animals=3800, humans=5000, people=5000, fps=3800, aircraft=5500,
                submarines=5500, architecture=12000, ships=9500, landscape=2500, coast=5500)[category]


class Union:
    def __init__(self, count):
        self.parent = list(range(count))

    def find(self, i):
        while self.parent[i] != i:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def join(self, a, b):
        a, b = self.find(a), self.find(b)
        if a != b:
            self.parent[a] = b


def load(glb):
    """Triangles (n,3,3), welded vertex ids (n,3), island id per triangle, node names."""
    corners, keys, nodes = [], [], []
    for primitive in glb.primitives():
        positions = primitive['positions']
        # Parts scaled to nothing (hidden damage overlays) are not visible.
        if np.ptp(positions, axis=0).max() < 1e-6:
            continue
        triangles = positions[primitive['triangles']]
        corners.append(triangles)
        nodes.extend([primitive['node']] * len(triangles))
    triangles = np.concatenate(corners)
    points = np.round(triangles.reshape(-1, 3) * 1e4).astype(np.int64)
    _, weld = np.unique(points, axis=0, return_inverse=True)
    weld = weld.reshape(-1, 3)
    union = Union(len(weld))
    first = {}
    for t, (node, face) in enumerate(zip(nodes, weld)):
        for vertex in face:
            union.join(t, first.setdefault((node, int(vertex)), t))
    roots = {}
    island = np.array([roots.setdefault(union.find(t), len(roots)) for t in range(len(weld))])
    return triangles, weld, island, nodes


def topology(weld, members, triangles):
    """(closed, consistently wound, signed volume) of one island."""
    directed = Counter()
    for t in members:
        a, b, c = weld[t]
        directed.update(((a, b), (b, c), (c, a)))
    undirected = Counter()
    for (a, b), n in directed.items():
        undirected[(min(a, b), max(a, b))] += n
    closed = all(n == 2 for n in undirected.values())
    wound = all(n == 1 for n in directed.values())
    p = triangles[members] - triangles[members].reshape(-1, 3).mean(0)
    volume = float(np.einsum('ij,ij->i', p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() / 6)
    return closed, wound, volume


def ray_hits(origin, direction, triangles):
    a = triangles[:, 0]
    e1, e2 = triangles[:, 1] - a, triangles[:, 2] - a
    p = np.cross(direction, e2)
    det = np.einsum('ij,ij->i', e1, p)
    ok = np.abs(det) > 1e-14
    inverse = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = origin - a
    u = np.einsum('ij,ij->i', s, p) * inverse
    q = np.cross(s, e1)
    v = (q @ direction) * inverse
    t = np.einsum('ij,ij->i', e2, q) * inverse
    return int((ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-7)).sum())


RAY = np.array((.5236, .7071, .4747)) / np.linalg.norm((.5236, .7071, .4747))


class Solids:
    """Point-inside test against the closed islands of a model."""

    def __init__(self, triangles, members, closed):
        self.items = []
        for i, faces in enumerate(members):
            if closed[i]:
                p = triangles[faces]
                self.items.append((i, p, p.reshape(-1, 3).min(0), p.reshape(-1, 3).max(0)))

    def inside(self, point, ignore=()):
        return any(i not in ignore and (point > low).all() and (point < high).all()
                   and ray_hits(point, RAY, p) % 2 for i, p, low, high in self.items)


def clip(subject, window):
    """Sutherland-Hodgman intersection of two 2D triangles."""
    (ax, ay), (bx, by), (cx, cy) = window
    if (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0:
        window = [window[0], window[2], window[1]]
    polygon = subject
    for i in range(3):
        ex, ey = window[i]
        fx, fy = window[(i + 1) % 3]

        def side(p):
            return (fx - ex) * (p[1] - ey) - (fy - ey) * (p[0] - ex)
        result = []
        for j, p in enumerate(polygon):
            q = polygon[(j + 1) % len(polygon)]
            sp, sq = side(p), side(q)
            if sp >= 0:
                result.append(p)
            if (sp > 0 > sq) or (sp < 0 < sq):
                f = sp / (sp - sq)
                result.append((p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))
        polygon = result
        if len(polygon) < 3:
            return []
    return polygon


def overlapping_boxes(low, high):
    """Index pairs (i, j) whose boxes overlap (sweep along x)."""
    order = np.argsort(low[:, 0], kind='stable')
    start = low[order, 0]
    counts = np.searchsorted(start, high[order, 0], 'right') - np.arange(len(order)) - 1
    counts = np.maximum(counts, 0)
    for chunk in np.array_split(np.arange(len(order)), max(1, int(counts.sum() // 2_000_000) + 1)):
        n = counts[chunk]
        if not n.sum():
            continue
        first = np.repeat(chunk, n)
        offset = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
        a, b = order[first], order[first + 1 + offset]
        keep = ((low[a, 1:] <= high[b, 1:]) & (low[b, 1:] <= high[a, 1:])).all(1)
        yield a[keep], b[keep]


def zfights(triangles, normals, valid, island, closed, solids, floor):
    """Visible coplanar overlaps: {(island a, island b): [area, point, normal]}."""
    found = {}
    index = np.flatnonzero(valid)
    if len(index) < 2:
        return found
    p = triangles[index]
    n = normals[index]
    for a, b in overlapping_boxes(p.min(1) - 2e-4, p.max(1) + 2e-4):
        keep = island[index[a]] != island[index[b]]
        a, b = a[keep], b[keep]
        dot = np.einsum('ij,ij->i', n[a], n[b])
        keep = np.abs(dot) > .9999
        a, b, dot = a[keep], b[keep], dot[keep]
        # Distance of every corner of b from the plane of a.
        distance = np.abs(np.einsum('ikj,ij->ik', p[b] - p[a][:, :1], n[a])).max(1)
        keep = distance < 4e-4
        for i, j, facing in zip(a[keep], b[keep], dot[keep]):
            ia, ib = int(island[index[i]]), int(island[index[j]])
            # Opposite faces of two solids are hidden contact faces.
            if facing < 0 and closed[ia] and closed[ib]:
                continue
            normal = n[i]
            # Nobody sees a face lying on the ground from below.
            if floor and normal[1] < -.999 and p[i][:, 1].max() < .001:
                continue
            drop = int(np.argmax(np.abs(normal)))
            axes = [k for k in range(3) if k != drop]
            polygon = clip([tuple(v) for v in p[j][:, axes].tolist()], [tuple(v) for v in p[i][:, axes].tolist()])
            if not polygon:
                continue
            area = perimeter = 0.0
            for k, u in enumerate(polygon):
                v = polygon[(k + 1) % len(polygon)]
                area += u[0] * v[1] - v[0] * u[1]
                perimeter += ((u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2) ** .5
            area = abs(area) / 2 / abs(normal[drop])
            if area < 1e-6 or area / max(perimeter, 1e-9) < 1e-4:
                continue
            centre = np.zeros(3)
            centre[axes] = np.mean(polygon, axis=0)
            centre[drop] = p[i][0][drop] - normal[axes] @ (centre[axes] - p[i][0][axes]) / normal[drop]
            # Covered by a solid on the visible side: nothing to see.
            if solids.inside(centre + normal * 6e-4, (ia, ib)):
                continue
            key = (min(ia, ib), max(ia, ib))
            entry = found.setdefault(key, [0.0, centre, normal, 0.0])
            entry[0] += area
            if area > entry[3]:
                entry[1:] = [centre, normal, area]
    return found


def point_triangle(points, triangles, limit):
    """Is any point within ``limit`` of any triangle?"""
    a = triangles[:, 0]
    ab, ac = triangles[:, 1] - a, triangles[:, 2] - a
    d00, d01, d11 = (np.einsum('ij,ij->i', x, y) for x, y in ((ab, ab), (ab, ac), (ac, ac)))
    denominator = np.maximum(d00 * d11 - d01 * d01, 1e-18)
    step = max(1, 200000 // len(triangles))
    for start in range(0, len(points), step):
        ap = points[start:start + step, None] - a
        d20, d21 = np.einsum('pti,ti->pt', ap, ab), np.einsum('pti,ti->pt', ap, ac)
        v = (d11 * d20 - d01 * d21) / denominator
        w = (d00 * d21 - d01 * d20) / denominator
        face = (v >= 0) & (w >= 0) & (v + w <= 1)
        if face.any():
            delta = ap - v[..., None] * ab - w[..., None] * ac
            if (np.einsum('pti,pti->pt', delta, delta)[face] <= limit * limit).any():
                return True
    return False


def segments_close(a0, a1, b0, b1, limit):
    """Is any segment a within ``limit`` of any segment b?"""
    step = max(1, 200000 // len(b0))
    u_all, v = a1 - a0, b1 - b0
    e = np.einsum('ij,ij->i', v, v)
    for start in range(0, len(a0), step):
        u = u_all[start:start + step, None]
        r = a0[start:start + step, None] - b0
        a = np.maximum(np.einsum('abi,abi->ab', u, u), 1e-18)
        b = np.einsum('abi,bi->ab', u * np.ones((1, len(b0), 1)), v)
        c = np.einsum('abi,abi->ab', u * np.ones((1, len(b0), 1)), r)
        f = np.einsum('abi,bi->ab', r, v)
        e_safe = np.maximum(e, 1e-18)
        denominator = a * e_safe - b * b
        s = np.where(denominator > 1e-18, np.clip((b * f - c * e_safe) / np.maximum(denominator, 1e-18), 0, 1), 0)
        t = np.clip((b * s + f) / e_safe, 0, 1)
        s = np.clip((b * t - c) / a, 0, 1)
        delta = r + u * s[..., None] - v * t[..., None]
        if (np.einsum('abi,abi->ab', delta, delta) <= limit * limit).any():
            return True
    return False


def touching(a, b, tolerance):
    """Do two triangle sets come within ``tolerance`` of each other?"""
    def near(x, other):
        low, high = other.reshape(-1, 3).min(0) - tolerance, other.reshape(-1, 3).max(0) + tolerance
        return x[((x.min(1) <= high) & (x.max(1) >= low)).all(1)]
    a, b = near(a, b), near(b, a)
    if not len(a) or not len(b):
        return False
    pa = np.unique(a.reshape(-1, 3), axis=0)
    pb = np.unique(b.reshape(-1, 3), axis=0)
    if point_triangle(pa, b, tolerance) or point_triangle(pb, a, tolerance):
        return True
    ea = (a.reshape(-1, 3), np.roll(a, -1, axis=1).reshape(-1, 3))
    eb = (b.reshape(-1, 3), np.roll(b, -1, axis=1).reshape(-1, 3))
    # An edge through a face: rays along the edges.
    for (starts, ends), faces in ((ea, b), (eb, a)):
        for start, end in zip(starts, ends):
            direction = end - start
            first = faces[:, 0]
            e1, e2 = faces[:, 1] - first, faces[:, 2] - first
            p = np.cross(direction, e2)
            det = np.einsum('ij,ij->i', e1, p)
            ok = np.abs(det) > 1e-14
            if not ok.any():
                continue
            s = start - first[ok]
            u = np.einsum('ij,ij->i', s, p[ok]) / det[ok]
            q = np.cross(s, e1[ok])
            v = (q @ direction) / det[ok]
            t = np.einsum('ij,ij->i', e2[ok], q) / det[ok]
            if ((u >= 0) & (v >= 0) & (u + v <= 1) & (t >= 0) & (t <= 1)).any():
                return True
    return segments_close(*ea, *eb, tolerance)


def floating(triangles, members, solids, tolerance, floor):
    """Groups of islands not connected to the main body (or the ground)."""
    count = len(members)
    low = np.array([triangles[m].reshape(-1, 3).min(0) for m in members])
    high = np.array([triangles[m].reshape(-1, 3).max(0) for m in members])
    union = Union(count + 1)
    if floor:
        for i in range(count):
            if low[i, 1] <= tolerance:
                union.join(i, count)
    gaps = np.maximum(0, np.maximum(low[:, None] - high[None], low[None] - high[:, None]))
    gap = np.sqrt((gaps ** 2).sum(2))
    a, b = np.nonzero(np.triu(gap <= tolerance, 1))
    for i, j in sorted(zip(a.tolist(), b.tolist()), key=lambda ij: gap[ij]):
        if union.find(i) != union.find(j) and touching(triangles[members[i]], triangles[members[j]], tolerance):
            union.join(i, j)
    areas = [float(np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum() / 2)
             for t in (triangles[m] for m in members)]

    def groups():
        result = defaultdict(list)
        for i in range(count):
            result[union.find(i)].append(i)
        return result
    # Islands fully buried inside a solid are attached, not floating.
    current = groups()
    if len(current) > 1:
        for group in current.values():
            for i in group:
                point = triangles[members[i][0]].mean(0)
                if solids.inside(point, (i,)):
                    for j, _, lo, hi in solids.items:
                        if j != i and (point > lo).all() and (point < hi).all():
                            union.join(i, j)
    current = groups()
    ground_root = union.find(count) if floor else None
    main = max(current, key=lambda r: (r == ground_root, sum(areas[i] for i in current[r])))
    return [group for root, group in current.items() if root != main and root != ground_root]


def audit(job):
    root, asset = job
    findings = []
    add = lambda kind, text: findings.append((kind, text))
    glb = GLB(Path(root) / asset['lods'][0]['file'])
    materials = glb.doc.get('materials', [])
    if len(materials) > 6:
        add('materials', f'{len(materials)} materials')
    for material in materials:
        emission = material.get('emissiveFactor', (0, 0, 0))
        if min(emission) > .9:
            add('white-light', f'material {material.get("name")} emissive {list(emission)}')
    triangles, weld, island, nodes = load(glb)
    total = sum(glb.doc['accessors'][p['indices']]['count'] // 3 for m in glb.doc['meshes'] for p in m['primitives'])
    if total > budget(asset):
        add('budget', f'{total} triangles > {budget(asset)}')
    low, high = triangles.reshape(-1, 3).min(0), triangles.reshape(-1, 3).max(0)
    extent = float((high - low).max())
    floor = asset.get('origin') == 'base'
    if floor and low[1] < -.001 and not BELOW_GROUND_BY_DESIGN.search(asset['id']):
        add('ground', f'{int((np.unique(triangles.reshape(-1, 3), axis=0)[:, 1] < -.001).sum())} '
                      f'vertices below ground, lowest y={low[1]:.4f}')

    edges = np.linalg.norm(triangles - np.roll(triangles, -1, axis=1), axis=2)
    cross = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    double = np.linalg.norm(cross, axis=1)
    longest = edges.max(1)
    altitude = double / np.maximum(longest, 1e-12)
    bad = (double < 2e-9) | ((altitude < 2e-4) & (longest > altitude * 500))
    if bad.any():
        where = Counter(nodes[t] for t in np.flatnonzero(bad))
        add('degenerate', f'{int(bad.sum())} degenerate or sliver triangles ({", ".join(sorted(where)[:4])})')
    normals = cross / np.maximum(double, 1e-18)[:, None]

    _, inverse, counts = np.unique(np.sort(weld, axis=1), axis=0, return_inverse=True, return_counts=True)
    repeated = counts[inverse.ravel()] > 1
    extra = int((counts[counts > 1] - 1).sum())
    if extra:
        add('duplicate', f'{extra} duplicated triangles at y={triangles[repeated][:, :, 1].mean():.3f}')

    members = [np.flatnonzero(island == i) for i in range(int(island.max()) + 1)]
    shapes = [topology(weld, m, triangles) for m in members]
    closed = [s[0] for s in shapes]

    def describe(i):
        p = triangles[members[i]].reshape(-1, 3)
        centre, size = (p.min(0) + p.max(0)) / 2, p.max(0) - p.min(0)
        return (f'{nodes[members[i][0]].split("__")[-1]}[{len(members[i])}t '
                f'{size[0]:.2f}x{size[1]:.2f}x{size[2]:.2f} at {centre[0]:.2f},{centre[1]:.2f},{centre[2]:.2f}]')

    for i, (is_closed, wound, volume) in enumerate(shapes):
        if is_closed and not wound:
            add('winding', f'inconsistent face directions in {describe(i)}')
        elif is_closed and volume < -1e-9:
            add('inverted', f'inside-out {describe(i)}')
    solids = Solids(triangles, members, closed)
    fights = zfights(triangles, normals, ~bad & ~repeated, island, closed, solids, floor)
    for (a, b), (area, point, normal, _) in sorted(fights.items(), key=lambda x: -x[1][0]):
        add('zfight', f'{area * 1e4:.1f} cm2 at {point[0]:.3f},{point[1]:.3f},{point[2]:.3f} facing '
                      f'{normal[0]:.0f},{normal[1]:.0f},{normal[2]:.0f}: {describe(a)} / {describe(b)}')
    tolerance = max(.003, .003 * extent)
    groups = [] if DETACHED_BY_DESIGN.match(asset['id']) else floating(triangles, members, solids, tolerance, floor)
    for group in groups:
        largest = max(group, key=lambda i: len(members[i]))
        add('floating', f'{len(group)} island(s) detached: {describe(largest)}')
    area = sum(v[0] for v in fights.values())
    return asset['id'], findings, area


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out')
    parser.add_argument('--only')
    parser.add_argument('--report')
    options = parser.parse_args()
    roots = [Path(options.out).resolve()] if options.out else [PACKS / p for p in PACK_IDS]
    only = set(options.only.split(',')) if options.only else None
    jobs = []
    for root in roots:
        manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
        jobs.extend((str(root), a) for a in manifest['assets'] if not only or a['id'] in only)
    missing = (only or set()) - {a['id'] for _, a in jobs}
    if missing:
        sys.exit(f'not in the manifest: {sorted(missing)}')
    if len(jobs) > 3:
        with Pool(6) as pool:
            # Big files first so no worker is left with a heavy tail.
            order = sorted(jobs, key=lambda j: -j[1]['lods'][0]['triangles'])
            results = pool.map(audit, order, chunksize=1)
    else:
        results = [audit(job) for job in jobs]
    results.sort()
    lines, totals, models, ranking = [], Counter(), Counter(), []
    for asset_id, findings, area in results:
        by_type = defaultdict(list)
        for kind, text in findings:
            by_type[kind].append(text)
        for kind, texts in by_type.items():
            totals[kind] += len(texts)
            models[kind] += 1
            lines.extend(f'{asset_id}  {kind}  {t}' for t in texts[:LINES_PER_TYPE])
            if len(texts) > LINES_PER_TYPE:
                extra = f' (total overlap {area * 1e4:.1f} cm2)' if kind == 'zfight' else ''
                lines.append(f'{asset_id}  {kind}  ... {len(texts) - LINES_PER_TYPE} more{extra}')
        if findings:
            score = sum(WEIGHT[k] * min(len(t), 20) for k, t in by_type.items())
            summary = ', '.join(f'{k} {len(by_type[k])}' for k in TYPES if k in by_type)
            if area:
                summary += f'; overlap {area * 1e4:.0f} cm2'
            ranking.append((-score, asset_id, summary))
    lines.append('')
    lines.append(f'{"defect":12} {"findings":>8} {"models":>7}')
    lines.extend(f'{kind:12} {totals[kind]:8} {models[kind]:7}' for kind in TYPES)
    lines.append(f'{len(ranking)} of {len(results)} models have defects')
    if len(results) > 30:
        lines.append('')
        lines.append('worst 30 models (score, id, findings)')
        lines.extend(f'{-score:4} {asset_id}: {summary}' for score, asset_id, summary in sorted(ranking)[:30])
    text = '\n'.join(lines) + '\n'
    print(text, end='')
    if options.report:
        Path(options.report).write_text(text, encoding='utf-8')
    return 1 if ranking else 0


if __name__ == '__main__':
    sys.exit(main())
