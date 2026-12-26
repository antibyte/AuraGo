"""Pictures of the games hall and of its two small games: py -3.13 arcade_art.py <raw picture dir> <ui/3d/system-world/arcade> [prompt dir]

Cabinet art and backgrounds are scaled; sprite sheets lose their alpha haze, are cut along the painted shapes and packed
into one row-packed atlas per game (regatta.webp + corallo.webp, places in atlas.json). With a prompt dir the script also
writes assets/system-world/arcade-image-sources.json."""
import sys, os, json, hashlib
import numpy as np
from PIL import Image
from scipy import ndimage as nd

RAW, OUT = sys.argv[1], sys.argv[2]
PLAIN = {  # file: (size, quality)
    'galaxa-side': ((768, 1152), 84), 'regatta-panel': ((1024, 1024), 84), 'corallo-side': ((768, 1152), 84),
    'galaxa-marquee': ((1024, 341), 86), 'regatta-marquee': ((1024, 341), 86), 'corallo-marquee': ((1024, 341), 86),
    'regatta-sky': ((2048, 683), 82), 'corallo-reef': ((900, 1200), 82), 'carpet': ((1024, 1024), 84)}
SHEETS = {  # atlas: [(file, columns, rows, scale, names in reading order)]
    'regatta': [('regatta-boat', 5, 1, .62, ['boat-0', 'boat-1', 'boat-2', 'boat-3', 'boat-4']),
                ('regatta-rivals', 4, 2, .62, ['rival-0', 'rival-1', 'rival-2', 'rival-3', 'yacht', 'fisher', 'buoy', 'mark']),
                ('regatta-coast', 4, 2, .72, ['palm', 'palms', 'rock', 'arch', 'lighthouse', 'bar', 'stand', 'start'])],
    'corallo': [('corallo-bricks', 6, 3, .52, [f'{c}-{s}' for s in ('whole', 'cracked') for c in ('b0', 'b1', 'b2', 'b3', 'b4', 'b5')] + ['stone', 'pearl-brick', 'treasure', 'electric', 'urchin', 'crystal']),
                ('corallo-parts', 4, 2, .50, ['paddle', 'paddle-long', 'pearl', 'pearl-hot', 'bubble-multi', 'bubble-wide', 'bubble-magnet', 'bubble-heart'])]}
HAZE = {'pearl': (.72, .95), 'pearl-hot': (.30, .85)}      # painted with a grey haze around the shape: alpha below the first value goes
os.makedirs(OUT, exist_ok=True)
load = lambda n, mode: Image.open(f'{RAW}/{n}.png').convert(mode)


def cells(name, cols, rows, names):
    """Cuts a sheet: each painted shape belongs to the cell in which its centre lies, so shapes may cross cell borders."""
    a = np.array(load(name, 'RGBA')).astype(np.float32); al = np.clip((a[..., 3] - 22) / 215, 0, 1); H, W = al.shape
    lab, n = nd.label(al > .12); size = nd.sum(al > .12, lab, range(1, n + 1)); mid = nd.center_of_mass(al, lab, range(1, n + 1)); own = np.zeros(n + 1, int)
    for i, (s, (y, x)) in enumerate(zip(size, mid)):
        if s > 24: own[i + 1] = 1 + min(int(y / H * rows), rows - 1) * cols + min(int(x / W * cols), cols - 1)
    cell = nd.grey_dilation(own[lab], size=(5, 5)); out = []
    for k in range(1, cols * rows + 1):
        m = np.where(cell == k, al, 0); lo, hi = HAZE.get(names[k - 1], (0, 1)); m = np.clip((m - lo) / (hi - lo), 0, 1); ys, xs = np.where(m > .03); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        rgb = a[y0:y1, x0:x1, :3]; q = m[y0:y1, x0:x1]; near = nd.distance_transform_edt(q < .85, return_distances=False, return_indices=True); rgb = np.where(q[..., None] < .85, rgb[near[0], near[1]] * (1 - q[..., None]) + rgb * q[..., None], rgb)   # no dark or pale fringe
        out.append(Image.fromarray(np.dstack([rgb, q * 255]).clip(0, 255).astype(np.uint8)))
    return out


def scaled(im, s):
    """Scales with premultiplied alpha."""
    a = np.array(im).astype(np.float32) / 255; w, h = max(1, round(im.width * s)), max(1, round(im.height * s)); al = np.array(Image.fromarray(a[..., 3]).resize((w, h), Image.LANCZOS)).clip(0, 1)
    c = [np.array(Image.fromarray(a[..., i] * a[..., 3]).resize((w, h), Image.LANCZOS)) / np.maximum(al, 1e-3) for i in range(3)]
    return Image.fromarray((np.dstack(c + [al]).clip(0, 1) * 255 + .5).astype(np.uint8))


for n, (size, q) in PLAIN.items(): load(n, 'RGB').resize(size, Image.LANCZOS).save(f'{OUT}/{n}.webp', quality=q, method=6)
atlas = {}
for game, sheets in SHEETS.items():
    parts = [(n, scaled(im, s)) for f, c, r, s, names in sheets for n, im in zip(names, cells(f, c, r, names))]; parts.sort(key=lambda p: -p[1].height); W = 1024; x = y = row = 2; places = {}; put = []
    for n, im in parts:
        if x + im.width + 2 > W: x = 2; y += row + 3; row = 0
        put.append((im, x, y)); places[n] = [x, y, im.width, im.height]; x += im.width + 3; row = max(row, im.height)
    sheet = Image.new('RGBA', (W, (y + row + 2 + 3) // 4 * 4))
    for im, px, py in put: sheet.paste(im, (px, py))
    sheet.save(f'{OUT}/{game}.webp', quality=88, method=6, alpha_quality=95, exact=False); atlas[game] = dict(size=list(sheet.size), frames=dict(sorted(places.items())))
json.dump(atlas, open(f'{OUT}/atlas.json', 'w', newline='\n'), separators=(',', ':')); print({f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in sorted(os.listdir(OUT))}, {k: v['size'] for k, v in atlas.items()})

if len(sys.argv) > 3:
    used = {n: [f'ui/3d/system-world/arcade/{n}.webp'] for n in PLAIN}
    for g, sheets in SHEETS.items(): used.update({s[0]: [f'ui/3d/system-world/arcade/{g}.webp'] for s in sheets})
    pics = [dict(id=n, size=list(Image.open(f'{RAW}/{n}.png').size), sha256=hashlib.sha256(open(f'{RAW}/{n}.png', 'rb').read()).hexdigest(), prompt=' '.join(open(f'{sys.argv[3]}/{n}.txt', encoding='utf-8').read().split()), used=used[n]) for n in sorted(used)]
    json.dump(dict(about='Pictures generated for the games hall of the island. The raw pictures are not kept in the repository; the prompt and the hash of each are. assets/system-world/island/arcade_art.py turns them into the shipped files.', tool='OpenAI Codex CLI, built-in image generation, one picture per prompt', generated='2026-12-23', pictures=pics), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arcade-image-sources.json'), 'w', encoding='utf-8', newline='\n'), indent=1, ensure_ascii=False)
