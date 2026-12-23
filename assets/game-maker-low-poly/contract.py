"""Freeze and compare the public contracts of the 3D packs (plain Python + numpy, MIT).

    python contract.py --freeze                      # snapshot the committed packs
    python contract.py                               # compare the repo packs
    python contract.py --out <draft dir> [--only a,b]  # compare a draft build

Exit code 1 on contract breaks. Lines starting with BREAK are breaks, INFO are
changes to look at (moved sockets or pivots, additions).
"""
from pathlib import Path
import argparse
import hashlib
import json
import re
import sys
import numpy as np
from gltf_read import GLB

HERE = Path(__file__).resolve().parent
PACKS = HERE.parents[1] / 'internal/gamemaker/asset_packs'
SNAPSHOT = HERE / 'contract.json'
PACK_IDS = ('aurago-low-poly', 'aurago-pirates-3d')

# Modular pieces keep exact dimensions and seam positions (1 cm).
# Architecture: everything except the complete buildings, on all axes.
BUILDINGS = re.compile(r'architecture-(apartment|barn|garage|hangar|house|office|outpost|shop|'
                       r'townhouse|warehouse|workshop|water-tower)$')
# Landscape: square tiles and road/path pieces, horizontally (height is free).
TILES = re.compile(r'landscape-(road-.*|path.*|sidewalk.*|ground|cliff.*|crag|dune|hill|island|'
                   r'mountain|slope|landing-pad)$')
HARBOR = re.compile(r'harbor-(door|doorway|flat-roof|floor|pier.*|pitched-roof|railing.*|ramp|stairs|'
                    r'wall|window-wall|dock-ladder)$')
# The old models had wrong proportions here; the size rule would keep the mistake.
SIZE_WAIVED = {
    'animals-dog': 'the old hips were spheres 52 cm wide',
    **dict.fromkeys(('animals-wolf', 'animals-fox', 'animals-bear', 'animals-boar', 'animals-horse', 'animals-cow',
                     'animals-sheep'), 'the old bodies were spheres far too wide for the species'),
    **dict.fromkeys(('animals-reef-shark', 'animals-hammerhead'), 'the old tail and pectoral fins were far too large'),
    'animals-sea-turtle': 'the old shell was a dome of a land tortoise',
    **dict.fromkeys(('animals-chicken', 'animals-bird', 'animals-seagull'), 'the old rest pose had spread wings; now they are folded'),
    'people-diver-brass': 'had the swim fins of the light diver; lead boots are shorter',
    'road-forklift': 'was a passenger car with forks; now sized like a real one',
    'equipment-anchor': 'the stock now stands at right angles to the arms, as on a real admiralty anchor',
    'equipment-net': 'was a flat grid 2 cm high; now it is draped over its floats',
    'coast-rocky-island': 'was a sand mound with three boulders; the crag is now 4 m high',
    # Weapons: a stray bolt stub or side pods set the old width, and the magazine hung 31 cm down.
    **dict.fromkeys(('fps-pistol', 'fps-energy-pistol', 'fps-smg', 'fps-rifle', 'fps-shotgun', 'fps-sniper',
                     'fps-plasma-rifle', 'fps-heavy-blaster'), 'old width and magazine length were wrong'),
}
# Rigs whose rest pose drives a shared animation library.
STRICT_RIGS = ('humanoid-v1', 'fps-arms-v1')


def strict_axes(asset_id):
    if asset_id.startswith('architecture-') and not BUILDINGS.match(asset_id):
        return (0, 1, 2)
    if TILES.match(asset_id):
        return (0, 2)
    if HARBOR.match(asset_id):
        return (0, 1, 2)
    return ()


def rounded(values, digits=4):
    return [round(float(v), digits) + 0.0 for v in values]


def snapshot_asset(root, asset):
    glb = GLB(root / asset['lods'][0]['file'])
    index = {node.get('name'): i for i, node in enumerate(glb.nodes)}

    def position(name):
        return rounded(glb.world(index[name])[:3, 3]) if name in index else None

    def parent(name):
        above = glb.parent.get(index.get(name))
        return glb.nodes[above].get('name', '') if above is not None else ''

    result = dict(
        category=asset['category'], origin=asset.get('origin', ''),
        bounds=[rounded(asset['bounds']['min']), rounded(asset['bounds']['max'])],
        sockets={s['id']: dict(node=s['node'], at=position(s['node'])) for s in asset['sockets']},
        moving={p['node']: dict(kind=p['kind'], axis=rounded(p['axis']), at=position(p['node']),
                                parent=parent(p['node'])) for p in asset['moving_parts']},
        connections={c['id']: [c.get('position'), c.get('normal'), c.get('width')] for c in asset['connections']},
        clips={c['id']: c['duration'] for c in asset['animations']},
        rig=asset.get('rig', ''))
    for key in ('views', 'fps_binding', 'waterline', 'layers'):
        if key in asset:
            result[key] = asset[key]
    bones = glb.bones()
    if bones:
        result['bones'] = {name: [above, rounded(matrix[:3, 3]),
                                  rounded(matrix[:3, :3].ravel(), 3)]
                           for name, (above, matrix) in sorted(bones.items())}
    library = asset.get('animation_library')
    if library:
        data = (root / library['file']).read_bytes()
        result['library'] = [library['file'], hashlib.sha256(data).hexdigest()]
    return result


def load_packs(out):
    """Yield (pack id, pack root) for the draft folder or the committed packs."""
    if out:
        root = Path(out).resolve()
        yield json.loads((root / 'manifest.json').read_text(encoding='utf-8'))['id'], root
    else:
        for pack in PACK_IDS:
            yield pack, PACKS / pack


def freeze():
    lines = []
    for pack, root in load_packs(None):
        manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
        records = [json.dumps(a['id']) + ':' + json.dumps(snapshot_asset(root, a), separators=(',', ':'),
                                                          sort_keys=True)
                   for a in sorted(manifest['assets'], key=lambda a: a['id'])]
        lines.append(json.dumps(pack) + ':{\n' + ',\n'.join(records) + '\n}')
        print(pack, len(records), 'assets frozen')
    SNAPSHOT.write_text('{\n' + ',\n'.join(lines) + '\n}\n', encoding='utf-8', newline='\n')
    print('wrote', SNAPSHOT, SNAPSHOT.stat().st_size, 'bytes')


def keys_diff(label, old, new, breaks, infos):
    for key in old:
        if key not in new:
            breaks.append(f'{label} missing: {key}')
    for key in new:
        if key not in old:
            infos.append(f'{label} added: {key}')


def moved(a, b, limit):
    if a is None or b is None:
        return None
    distance = float(np.linalg.norm(np.subtract(a, b)))
    return distance if distance > limit else None


def same(a, b, tolerance=.0101):
    """Equality of nested lists with a numeric tolerance."""
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y, tolerance) for x, y in zip(a, b))
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= tolerance
    return a == b


def compare(asset_id, old, new):
    breaks, infos = [], []
    low, high = np.array(old['bounds'])
    new_low, new_high = np.array(new['bounds'])
    size, new_size = high - low, new_high - new_low
    extent = float(size.max())
    strict = strict_axes(asset_id)
    for axis, name in enumerate('xyz'):
        if axis in strict:
            if max(abs(new_low[axis] - low[axis]), abs(new_high[axis] - high[axis])) > .0101:
                breaks.append(f'module {name} [{low[axis]:.3f},{high[axis]:.3f}] -> '
                              f'[{new_low[axis]:.3f},{new_high[axis]:.3f}]')
        else:
            # A 2 cm floor keeps flat or hair-thin axes from tripping the ratio.
            if abs(new_size[axis] - size[axis]) > max(.15 * size[axis], .02):
                (infos if asset_id in SIZE_WAIVED else breaks).append(
                              f'size {name} {size[axis]:.3f} -> {new_size[axis]:.3f} '
                              f'({(new_size[axis] / max(size[axis], 1e-6) - 1) * 100:+.0f} %)')
            shift = abs((new_low[axis] + new_high[axis]) - (low[axis] + high[axis])) / 2
            if shift > max(.1 * size[axis], .02):
                infos.append(f'bounds centre {name} shifted {shift:.3f} m')
    for key in ('category', 'origin', 'rig', 'views', 'fps_binding', 'waterline'):
        if old.get(key) != new.get(key):
            breaks.append(f'{key}: {old.get(key)} -> {new.get(key)}')
    keys_diff('layer', {x['id']: x for x in old.get('layers', [])},
              {x['id']: x for x in new.get('layers', [])}, breaks, infos)
    keys_diff('socket', old['sockets'], new['sockets'], breaks, infos)
    keys_diff('moving part', old['moving'], new['moving'], breaks, infos)
    keys_diff('connection', old['connections'], new['connections'], breaks, infos)
    keys_diff('clip', old['clips'], new['clips'], breaks, infos)
    for key, socket in old['sockets'].items():
        other = new['sockets'].get(key)
        if not other:
            continue
        if socket['node'] != other['node'] or other['at'] is None:
            breaks.append(f'socket {key} node: {socket["node"]} -> {other["node"]}')
        distance = moved(socket['at'], other['at'], .05 * extent)
        if distance:
            infos.append(f'socket {key} moved {distance:.3f} m: {socket["at"]} -> {other["at"]}')
    for key, part in old['moving'].items():
        other = new['moving'].get(key)
        if not other:
            continue
        for field in ('kind', 'axis', 'parent'):
            if part[field] != other[field]:
                breaks.append(f'moving {key} {field}: {part[field]} -> {other[field]}')
        if other['at'] is None:
            breaks.append(f'moving {key}: node not exported')
        distance = moved(part['at'], other['at'], .05 * extent)
        if distance:
            infos.append(f'pivot {key} moved {distance:.3f} m: {part["at"]} -> {other["at"]}')
    for key, value in old['connections'].items():
        if key in new['connections'] and not same(value, new['connections'][key]):
            breaks.append(f'connection {key}: {value} -> {new["connections"][key]}')
    for key, duration in old['clips'].items():
        if key in new['clips'] and abs(duration - new['clips'][key]) > .02:
            breaks.append(f'clip {key} duration {duration} -> {new["clips"][key]}')
    bones, new_bones = old.get('bones', {}), new.get('bones', {})
    keys_diff('bone', bones, new_bones, breaks, infos)
    for key, (parent, at, rotation) in bones.items():
        if key not in new_bones:
            continue
        other_parent, other_at, other_rotation = new_bones[key]
        if parent != other_parent:
            breaks.append(f'bone {key} parent: {parent} -> {other_parent}')
        changed = moved(at, other_at, .001) is not None or not np.allclose(rotation, other_rotation, atol=.003)
        if changed:
            line = f'bone {key} rest pose changed: {at} -> {other_at}'
            (breaks if old['rig'] in STRICT_RIGS else infos).append(line)
    if old.get('library') != new.get('library'):
        breaks.append(f'animation library changed: {old.get("library")} -> {new.get("library")}')
    return breaks, infos


def check(out, only):
    frozen = json.loads(SNAPSHOT.read_text(encoding='utf-8'))
    broken = checked = 0
    for pack, root in load_packs(out):
        manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
        assets = {a['id']: a for a in manifest['assets']}
        old = frozen[pack]
        # A draft may hold a subset; the committed packs must be complete.
        wanted = [i for i in (only or (sorted(assets) if out else sorted(set(old) | set(assets))))
                  if i in assets or i in old]
        for asset_id in wanted:
            if asset_id not in assets:
                breaks, infos = ['asset missing from the manifest'], []
            elif asset_id not in old:
                breaks, infos = ['asset id not in the frozen contract'], []
            else:
                try:
                    breaks, infos = compare(asset_id, old[asset_id], snapshot_asset(root, assets[asset_id]))
                except (OSError, KeyError, AssertionError) as error:
                    breaks, infos = [f'unreadable: {error!r}'], []
            checked += 1
            broken += bool(breaks)
            if breaks or infos:
                print(asset_id)
                for line in breaks:
                    print('  BREAK', line)
                for line in infos:
                    print('  INFO ', line)
    if only and checked < len(only):
        print('BREAK unknown or unbuilt ids among --only')
        broken += 1
    print(f'contract: {checked} assets checked, {broken} with breaks')
    return 1 if broken else 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--freeze', action='store_true')
    parser.add_argument('--out')
    parser.add_argument('--only')
    options = parser.parse_args()
    if options.freeze:
        if options.out:
            parser.error('--freeze snapshots the committed packs only')
        freeze()
    else:
        sys.exit(check(options.out, options.only.split(',') if options.only else None))
