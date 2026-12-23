"""Render catalog previews from the exported GLBs, not the authoring meshes (Blender CLI, MIT).

    blender -b --factory-startup --python render.py -- [--only a,b] [--out draft] [--size 512]

Writes previews/<id>.webp and records its hash in the manifest of the same pack.
"""
from pathlib import Path
import argparse
import hashlib
import json
import sys
sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import studio

ROOT = HERE.parents[1]
OUT = ROOT/'internal/gamemaker/asset_packs/aurago-low-poly'
SIZE = 512

# Camera directions (model to camera, Blender axes) per category.
DIRECTIONS = {
    'ships': (2.6, -1.55, 1.22), 'animals': (2.35, -1.85, .94),
    'aircraft': (2.25, -2, 1.6), 'submarines': (2.3, -1.7, 1),
    'fps': (2.4, -1.5, 1.25), 'road': (2, -2.4, 1.26),
    'people': (1, -2.8, .74), 'humans': (1, -2.8, .74),
    'landscape': (1.45, -2, 2.1),
}
# Assets whose interesting side faces backwards.
FROM_BEHIND = ('architecture-stairs', 'architecture-ramp', 'harbor-stairs', 'harbor-ramp',
               'architecture-room', 'architecture-roof-slope', 'landscape-road-ramp')


def direction(asset):
    if asset['id'] in FROM_BEHIND:
        return (1.75, 2.4, 1.6)
    return DIRECTIONS.get(asset['category'], (1.45, -2.3, 1.25))


def render(asset, size=SIZE):
    studio.reset(size, samples=16)
    model = studio.Model(OUT/asset['lods'][0]['file'])
    studio.ground(model.points)
    # Frame the evaluated silhouette: box corners would include empty space
    # around sails, tails and wings.
    studio.frame(model.points, direction(asset), 1.1)
    target = OUT/asset['preview']
    studio.save(studio.shoot(), target, quality=88)
    print('POLY_PREVIEW', asset['id'], target.stat().st_size, flush=True)


def run(out, only=None, size=SIZE, compact=False):
    """Render the selected assets of one pack folder and update its manifest."""
    global OUT
    OUT = Path(out).resolve()
    path = OUT/'manifest.json'
    manifest = json.loads(path.read_text(encoding='utf-8'))
    unknown = (only or set()) - {a['id'] for a in manifest['assets']}
    assert not unknown, f'not in the manifest: {sorted(unknown)}'
    for asset in manifest['assets']:
        if only and asset['id'] not in only:
            continue
        render(asset, size)
        record(path, asset, compact)


def record(path, asset, compact):
    """Store one preview hash at once, so an interrupted or chunked run keeps it."""
    data = (OUT/asset['preview']).read_bytes()
    manifest = json.loads(path.read_text(encoding='utf-8'))
    entry = next(a for a in manifest['assets'] if a['id'] == asset['id'])
    entry['preview_file'] = dict(file=asset['preview'], bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    text = (json.dumps(manifest, separators=(',', ':')) if compact else json.dumps(manifest, indent=2)) + '\n'
    path.write_text(text, encoding='utf-8', newline='\n')


def arguments(default_out, compact=False):
    parser = argparse.ArgumentParser()
    parser.add_argument('--only')
    parser.add_argument('--out')
    parser.add_argument('--size', type=int, default=SIZE)
    options = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    run(options.out or default_out, set(options.only.split(',')) if options.only else None, options.size, compact)


if __name__ == '__main__':
    arguments(OUT)
