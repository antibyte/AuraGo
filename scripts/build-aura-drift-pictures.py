"""Build the Aura Drift picture pack (driver portraits, weapon icons, ad mascots).

    python scripts/build-aura-drift-pictures.py --raw DIR   build ui/3d/aura-drift/pictures-v1 from the raw PNGs
    python scripts/build-aura-drift-pictures.py --check     compare the pack with its manifest and the prompt list

The raw pictures (1024 px RGBA PNGs, one per name in assets/aura-drift/pictures/pictures.json) are kept
outside the repository; their SHA-256 pins are in that file. Needs Pillow with WebP.
"""
import argparse
import hashlib
import io
import json
import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SPEC = ROOT / 'assets/aura-drift/pictures/pictures.json'
PACK = ROOT / 'ui/3d/aura-drift/pictures-v1'
PORTRAIT = 384           # one file per driver and mood
ICON, ICON_COLS = 144, 7  # weapons.webp, cells in the order of the manifest
MASCOT, MASCOT_COLS = 416, 4
VEIL = {'muhmilch': 72}   # pictures with a stronger veil: alpha below this is empty, the rest is stretched
MARGIN = 0.03            # free border of a cell, so that a scaled cell never bleeds into its neighbour


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load(raw, name, pin):
    path = raw / f'{name}.png'
    data = path.read_bytes()
    if pin and sha(data) != pin:
        sys.exit(f'{path}: SHA-256 differs from the pin in pictures.json')
    img = Image.open(io.BytesIO(data)).convert('RGBA')
    veil = VEIL.get(name)   # the generator leaves a faint veil
    alpha = img.getchannel('A').point((lambda a: max(0, round((a - veil) * 255 / (255 - veil)))) if veil else (lambda a: 0 if a < 14 else a))
    img.putalpha(alpha)
    return img, sha(data)


def fit(img, size, margin):
    """Crop to the visible part and centre it in a square cell."""
    img = img.crop(img.getchannel('A').getbbox())
    room = round(size * (1 - 2 * margin))
    k = room / max(img.size)
    img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    cell = Image.new('RGBA', (size, size))
    cell.alpha_composite(img, ((size - img.width) // 2, (size - img.height) // 2))
    return cell


def webp(img, quality):
    out = io.BytesIO()
    img.save(out, 'WEBP', quality=quality, alpha_quality=92, method=6)
    return out.getvalue()


def atlas(cells, size, cols):
    rows = -(-len(cells) // cols)
    sheet = Image.new('RGBA', (size * cols, size * rows))
    for i, cell in enumerate(cells):
        sheet.alpha_composite(cell, (i % cols * size, i // cols * size))
    return sheet


def build(raw):
    spec = json.loads(SPEC.read_text(encoding='utf8'))
    PACK.mkdir(parents=True, exist_ok=True)
    files = {}
    pins = spec.setdefault('sha256', {})

    def take(name):
        img, digest = load(raw, name, pins.get(name))
        pins[name] = digest
        return img

    portraits = [*spec['portraits']['items'], *spec['moods']['items']]
    for name in portraits:
        files[f'driver-{name}.webp'] = webp(take(name).resize((PORTRAIT, PORTRAIT), Image.LANCZOS), 88)
    weapons, brands = list(spec['weapons']['items']), list(spec['brands']['items'])
    files['weapons.webp'] = webp(atlas([fit(take(w), ICON, MARGIN) for w in weapons], ICON, ICON_COLS), 90)
    files['brands.webp'] = webp(atlas([fit(take(b), MASCOT, MARGIN) for b in brands], MASCOT, MASCOT_COLS), 86)
    for name, data in files.items():
        (PACK / name).write_bytes(data)
    manifest = {
        'version': 1,
        'portraits': {'size': PORTRAIT, 'ids': list(spec['portraits']['items']), 'moods': {'mad': [n.rsplit('-', 1)[0] for n in spec['moods']['items']]}},
        'weapons': {'file': 'weapons.webp', 'cell': ICON, 'cols': ICON_COLS, 'ids': weapons},
        'brands': {'file': 'brands.webp', 'cell': MASCOT, 'cols': MASCOT_COLS, 'ids': brands},
        'files': [{'path': n, 'bytes': len(d), 'sha256': sha(d)} for n, d in sorted(files.items())],
    }
    (PACK / 'manifest.json').write_text(json.dumps(manifest, indent=1) + '\n', encoding='utf8', newline='\n')
    SPEC.write_text(json.dumps(spec, indent=1, ensure_ascii=False) + '\n', encoding='utf8', newline='\n')
    print(f'{len(files)} files, {sum(map(len, files.values())) / 1024:.0f} KiB')


def check():
    spec = json.loads(SPEC.read_text(encoding='utf8'))
    manifest = json.loads((PACK / 'manifest.json').read_text(encoding='utf8'))
    bad = []
    for entry in manifest['files']:
        path = PACK / entry['path']
        if not path.is_file() or sha(path.read_bytes()) != entry['sha256']:
            bad.append(entry['path'])
    listed = {e['path'] for e in manifest['files']} | {'manifest.json', 'NOTICE.txt'}
    bad += [p.name for p in PACK.iterdir() if p.name not in listed]
    for key, group in (('weapons', 'weapons'), ('brands', 'brands')):
        if manifest[key]['ids'] != list(spec[group]['items']):
            bad.append(f'{key}: ids differ from pictures.json')
    if manifest['portraits']['ids'] != list(spec['portraits']['items']):
        bad.append('portraits: ids differ from pictures.json')
    if bad:
        sys.exit('picture pack is not clean: ' + ', '.join(bad))
    print(f"picture pack ok: {len(manifest['files'])} files")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--raw', type=pathlib.Path, help='folder with the raw PNGs')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if args.raw:
        build(args.raw)
    elif not args.check:
        parser.error('pass --raw DIR or --check')
    if args.check or args.raw:
        check()
