"""Review sheets rendered from exported GLBs (Blender CLI, MIT).

    blender -b --factory-startup --python review.py -- --out <draft> [--only a,b]
        [--clips idle,walk | --clips all] [--board] [--compare] [--size 480] [--to <dir>]

Default: one 3x2 turnaround PNG per asset (3/4 front, side, 3/4 back / top 3/4,
front, low 3/4). --clips adds a contact sheet per clip (6 frames), --board puts
the selection as small tiles with ids on one sheet, --compare shows the committed
model left and the draft right at the same scale. Works with both packs. Sheets
go to <draft>/review (or --to). Without --out the committed pack is reviewed.
"""
from pathlib import Path
import argparse
import json
import sys
import time
sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np
import studio

PACKS = HERE.parents[1] / 'internal/gamemaker/asset_packs'
# (label, direction from model to camera). The model faces -Y in Blender.
VIEWS = (('3/4 front', (1, -1.35, .75)), ('side', (1, 0, .08)), ('3/4 back', (-1, 1.35, .75)),
         ('top', (.7, -.9, 1.7)), ('front', (0, -1, .1)), ('low', (-1.15, -1, .06)))
HERO = VIEWS[0][1]
GAP = 6


def grid(tiles, columns):
    """Arrange equally sized RGB arrays in rows with thin separators."""
    rows = (len(tiles) + columns - 1) // columns
    height, width = tiles[0].shape[:2]
    sheet = np.full((rows * (height + GAP) - GAP, columns * (width + GAP) - GAP, 3), .55, np.float32)
    for i, tile in enumerate(tiles):
        y, x = i // columns * (height + GAP), i % columns * (width + GAP)
        sheet[y:y + height, x:x + width] = tile
    return sheet


def size_label(points):
    """Width x height x length in metres (glTF axes)."""
    x, y, z = points.max(0) - points.min(0)
    return f'{x:.2f} x {z:.2f} x {y:.2f} m'


def scale_bar(tile, scale):
    """Burn a metre reference into an orthographic tile of ``scale`` metres."""
    height, width = tile.shape[:2]
    per_metre = width / scale
    length = next((v for v in (10, 5, 2, 1, .5, .2, .1, .05, .02, .01) if v * per_metre <= width * .34), .01)
    pixels = max(int(length * per_metre), 2)
    y = height - 16
    tile[y:y + 3, 12:12 + pixels] = .15
    tile[y - 4:y + 7, 12:14] = .15
    tile[y - 4:y + 7, 10 + pixels:12 + pixels] = .15
    studio.text(tile, 18 + pixels, y - 6, f'{length:g} m')


def open_pack(root):
    manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
    return manifest['id'], {a['id']: a for a in manifest['assets']}


def model_of(root, asset):
    return studio.Model(root / asset['lods'][0]['file'])


def shot(model, direction, scale=None, margin=1.12):
    studio.ground(model.points)
    used = studio.frame(model.points, direction, margin)
    if scale:
        studio.bpy.context.scene.camera.data.ortho_scale = used = scale
    return studio.shoot(), used


def fitted_scale(model, direction, margin=1.12):
    return studio.frame(model.points, direction, margin)


def turnaround(sources, asset_id, target, size):
    """``sources`` is [(label, root, asset)]: one model, or committed and draft."""
    studio.reset(size, samples=10, noise=.1)
    models = [(label, model_of(root, asset)) for label, root, asset in sources]
    for _, model in models:
        model.hide(True)
    scales = []
    for _, direction in VIEWS:
        fits = []
        for _, model in models:
            fits.append(fitted_scale(model, direction))
        scales.append(max(fits))
    sheets = []
    for label, model in models:
        model.hide(False)
        tiles = []
        for (view, direction), scale in zip(VIEWS, scales):
            tile, used = shot(model, direction, scale)
            studio.text(tile, 10, 10, view)
            if view == 'side':
                scale_bar(tile, used)
            tiles.append(tile)
        model.hide(True)
        head = f'{asset_id} {label} {size_label(model.points)}'
        studio.text(tiles[0], 10, size - 26, head)
        sheets.append(grid(tiles, 3))
        print('REVIEW_SIZE', head, flush=True)
    if len(sheets) > 1:
        separator = np.full((sheets[0].shape[0], 24, 3), .2, np.float32)
        sheets = [sheets[0], separator, *sheets[1:]]
    studio.save(np.concatenate(sheets, axis=1), target)


def clip_sheets(root, asset, names, folder, size):
    wanted = [c['id'] for c in asset['animations'] if names == ['all'] or c['id'] in names]
    if not wanted:
        return
    studio.reset(size, samples=8, noise=.12)
    model = model_of(root, asset)
    library = asset.get('animation_library')
    # Shared libraries (humans) bind to the character by bone name, like the game.
    source = studio.GLB(root / library['file']) if library else model.glb
    rows = []
    for name in wanted:
        if name not in source.clips():
            print('REVIEW_MISSING_CLIP', asset['id'], name, flush=True)
            continue
        duration = source.duration(name)
        poses = [source.sample(name, duration * i / 5) for i in range(6)]
        # Fix the framing over the whole clip so motion stays readable.
        clouds = []
        for pose in poses:
            model.pose(pose)
            clouds.append(model.points)
        cloud = np.concatenate(clouds)
        tiles = []
        for i, pose in enumerate(poses):
            model.pose(pose)
            studio.ground(cloud)
            studio.frame(cloud, HERO, 1.08)
            tile = studio.shoot()
            studio.text(tile, 8, 8, f'{name} {duration * i / 5:.2f}s' if i == 0 else f'{duration * i / 5:.2f}s')
            tiles.append(tile)
        sheet = grid(tiles, 6)
        rows.append(sheet)
        studio.save(sheet, folder / f'{asset["id"]}.clip-{name}.png')
        print('REVIEW_CLIP', asset['id'], name, flush=True)


def board(entries, target, compare, size):
    tiles = []
    studio.reset(size, samples=8, noise=.12)
    for asset_id, sources in entries:
        pair, models = [], []
        for _, root, asset in sources:
            model = model_of(root, asset)
            model.hide(True)
            models.append(model)
        scale = max(fitted_scale(model, HERO) for model in models)
        for model in models:
            model.hide(False)
            pair.append(shot(model, HERO, scale)[0])
            model.remove()
        tile = np.concatenate(pair, axis=1)
        studio.text(tile, 6, size - 20, asset_id)
        if compare:
            studio.text(tile, 6, 6, 'old')
            studio.text(tile, size + 6, 6, 'new')
        tiles.append(tile)
        print('REVIEW_BOARD', asset_id, flush=True)
    columns = max(1, min(len(tiles), round((len(tiles) * (1 if compare else 2)) ** .5 + .49)))
    studio.save(grid(tiles, columns), target)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out')
    parser.add_argument('--only')
    parser.add_argument('--clips')
    parser.add_argument('--board', action='store_true')
    parser.add_argument('--compare', action='store_true')
    parser.add_argument('--size', type=int)
    parser.add_argument('--to')
    options = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    root = Path(options.out).resolve() if options.out else PACKS / 'aurago-low-poly'
    pack, assets = open_pack(root)
    selected = options.only.split(',') if options.only else sorted(assets)
    unknown = [i for i in selected if i not in assets]
    assert not unknown, f'not in {root / "manifest.json"}: {unknown}'
    folder = Path(options.to).resolve() if options.to else (
        root / 'review' if options.out else Path('C:/disposable/gm-models/review'))
    assert not folder.is_relative_to(HERE.parents[1]), 'review images must not be written into the repository'
    old_root = PACKS / pack
    old = open_pack(old_root)[1] if options.compare else {}

    def sources(asset_id):
        result = []
        if asset_id in old:
            result.append(('old', old_root, old[asset_id]))
        result.append(('new' if options.compare else '', root, assets[asset_id]))
        return result

    start = time.time()
    if options.board:
        name = 'board-compare.png' if options.compare else 'board.png'
        board([(i, sources(i)) for i in selected], folder / name, options.compare, options.size or 320)
        print('REVIEW_SHEET', folder / name, flush=True)
    for asset_id in selected:
        began = time.time()
        if options.clips:
            clip_sheets(root, assets[asset_id], options.clips.split(','), folder, options.size or 320)
        elif not options.board:
            suffix = '.compare.png' if options.compare else '.png'
            turnaround(sources(asset_id), asset_id, folder / (asset_id + suffix), options.size or 480)
            print('REVIEW_SHEET', folder / (asset_id + suffix), f'{time.time() - began:.1f}s', flush=True)
    print('REVIEW_DONE', folder, f'{time.time() - start:.1f}s', flush=True)


if __name__ == '__main__':
    main()
