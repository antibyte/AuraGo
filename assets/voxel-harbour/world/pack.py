"""Packs the rendered light channels for the browser. usage: pack.py <render dir> <npz dir> [part...]
Colour is stored as (x / scale) ^ (1 / 2.2); scale per picture goes into scene.json. Output: ui/img/themes/voxel-world/."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
from PIL import Image

SRC, NPZ = Path(sys.argv[1]), Path(sys.argv[2])
PARTS = sys.argv[3:] or ['city', 'mirror', 'fore', 'clouds', 'ships', 'shore']
OUT = Path(__file__).resolve().parents[3] / 'ui/img/themes/voxel-world'
LIGHTS = ('sky', 'sunA', 'sunB', 'sunC', 'lamp')
INFO = OUT / 'scene.json'
info = {}


def load(stem, name):
    im = cv2.imread(str(SRC / f'{stem}_{name}.exr'), cv2.IMREAD_UNCHANGED).astype(np.float32)
    return np.dstack([im[..., 2], im[..., 1], im[..., 0], im[..., 3]])


def enc(x, scale):
    return (np.clip(x / scale, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)


def peak(rgb, alpha, q=99.93):
    v = rgb.max(-1)[alpha > .5]
    return round(float(np.percentile(v, q)), 4) if v.size else 1.


def save(a, name, q=82, lossless=False, **k):
    im = Image.fromarray(a)
    if lossless:
        im.save(OUT / name, 'WEBP', lossless=True, quality=100, method=6, **k)
    else:
        im.save(OUT / name, 'WEBP', quality=q, method=6, use_sharp_yuv=True, **k)
    print(name, im.size, (OUT / name).stat().st_size // 1024, 'KB', flush=True)


def fill(rgb, a, rounds=40):
    """Spreads the colour of solid pixels into the empty ones, so filtering never pulls in black."""
    solid = (a > .02).astype(np.float32)[..., None]
    col, w = rgb * solid, solid.copy()
    out, have = col.copy(), solid[..., 0] > 0
    for k in range(1, rounds):
        size = 2 * k + 1
        c, n = cv2.blur(col, (size, size)), cv2.blur(w, (size, size))
        new = (~have) & (n > 1e-4)
        out[new] = c[new] / n[new][:, None]; have |= new
        if have.all():
            break
        if k > 8 and k % 4:
            continue
    return out


def straight(im):
    return im[..., :3] / np.maximum(im[..., 3:], 1e-3)


def plate(stem, w, h, tiers, flip, q):
    scales = {}

    def one(n):
        im = load(stem, n)
        if flip:
            im = im[::-1]
        a = im[..., 3]
        rgb = fill(straight(im) * (a > .02)[..., None], a, 6)
        s = scales[n] = peak(rgb, a, 99.7 if n == 'lamp' else 99.93)
        for tag, (tw, th) in tiers.items():
            small = rgb if tw == w else cv2.resize(rgb, (tw, th), interpolation=cv2.INTER_AREA)
            save(enc(small, s), f'{stem}{tag}-{n}.webp', q)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(one, LIGHTS))
    d = load(stem, 'depth')
    if flip:
        d = d[::-1]
    a = d[..., 3]; z = d[..., 0] / np.maximum(a, 1e-3) * 8000
    z = np.where(a > .02, z, 0)
    # distance on a log scale: 0 = nothing there, 1..255 = 200..8000 units; six bits are enough and pack well
    lz = np.where(a > .02, np.clip(np.log(np.maximum(z, 200) / 200) / np.log(40), 0, 1) * 62 + 1, 0)
    for tag, (tw, th) in tiers.items():
        al = cv2.resize(a, (tw, th), interpolation=cv2.INTER_AREA)
        dz = cv2.resize(lz.astype(np.float32), (tw, th), interpolation=cv2.INTER_NEAREST).round()
        pack = np.zeros((th, tw, 3), np.uint8)
        pack[..., 0] = np.clip(al * 255 + .5, 0, 255); pack[..., 1] = dz * 4
        save(pack, f'{stem}{tag}-data.webp', lossless=True)
    info[stem] = {'scale': scales}


def sheet(stem, crop, tw, th, blur=0, lights=LIGHTS):
    """All lights of one cut-out side by side, straight colour plus alpha."""
    scales, cells = {}, []
    x0, y0, x1, y1 = crop
    for n in lights:
        im = load(stem, n)[y0:y1, x0:x1]
        if blur:
            im = cv2.GaussianBlur(im, (0, 0), blur)
        im = cv2.resize(im, (tw, th), interpolation=cv2.INTER_AREA)
        a = np.clip(im[..., 3], 0, 1); rgb = fill(straight(im), a)
        s = scales[n] = max(peak(rgb, a, 99.95), .02)
        cells.append(np.dstack([enc(rgb, s), (a * 255 + .5).astype(np.uint8)]))
    save(np.concatenate(cells, 1), f'{stem}.webp', 90, exact=True, alpha_quality=95)
    return {'scale': scales, 'cell': [tw, th], 'crop': [int(v) for v in crop]}


OUT.mkdir(parents=True, exist_ok=True)
if 'city' in PARTS:
    plate('city', 3072, 1728, {'': (3072, 1728), '-m': (1920, 1080)}, False, 88)
    m = load('city', 'mask'); m = cv2.resize(m[..., :3], (1536, 864), interpolation=cv2.INTER_AREA)
    save((np.clip(m, 0, 1) * 255).astype(np.uint8), 'city-mask.webp', lossless=True)
if 'mirror' in PARTS:
    plate('mirror', 1536, 864, {'': (1536, 864)}, True, 84)
if 'fore' in PARTS:
    a = load('fore', 'sky')[..., 3]; ys, xs = np.nonzero(a > .02)
    crop = (0, max(0, int(ys.min()) - 24), min(1920, int(xs.max()) + 24), 1080); print('fore', crop)
    w, h = crop[2] - crop[0], crop[3] - crop[1]
    info['fore'] = sheet('fore', crop, w, h, 2.4)
if 'ships' in PARTS:
    info['ship'] = sheet('ship', (0, 0, 640, 640), 512, 512)
    info['sloop'] = sheet('sloop', (0, 0, 384, 384), 256, 256)
if 'clouds' in PARTS:                                          # grey light per lamp, bands below each other, last band = cover
    tw, th = 2816, 600; bands, scales = [], {}
    for n in ('sky', 'sunA', 'sunB', 'sunC'):
        im = cv2.resize(load('clouds', n), (tw, th), interpolation=cv2.INTER_AREA)
        a = np.clip(im[..., 3], 0, 1); g = fill(straight(im), a, 30).mean(-1)
        s = scales[n] = peak(g[..., None], a); bands.append(enc(g, s))
    bands.append((a * 255 + .5).astype(np.uint8))
    save(np.dstack([np.concatenate(bands, 0)] * 3), 'clouds.webp', 90)
    info['clouds'] = {'scale': scales, 'bands': 5}
if 'shore' in PARTS:                                           # distance to the nearest wall at sea level, for foam and shallows
    x0, y0, w, h = -380, 0, 800, 560
    f = np.load(NPZ / 'city.npz'); c = f['cells'] * float(f['scale'])
    k = (c[:, 2] >= -1) & (c[:, 2] <= 2); c = c[k].astype(int)
    land = np.zeros((h, w), np.uint8); xi, yi = c[:, 0] - x0, c[:, 1] - y0
    ok = (xi >= 0) & (xi < w) & (yi >= 0) & (yi < h); land[yi[ok], xi[ok]] = 1
    land = cv2.morphologyEx(land, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, stat, _ = cv2.connectedComponentsWithStats(land)
    for i in range(1, n):
        if stat[i, 4] < 6:
            land[lab == i] = 0
    d = cv2.distanceTransform(1 - land, cv2.DIST_L2, 5)
    g = (np.clip(d / 96, 0, 1) ** .5 * 255).astype(np.uint8)
    save(np.dstack([g] * 3), 'shore.webp', 92)
    info['shore'] = {'origin': [x0, y0], 'size': [w, h], 'range': 96}
if INFO.exists():                                              # parts may run side by side, so merge with the newest file
    info = {**json.loads(INFO.read_text(encoding='utf-8')), **info}
INFO.write_text(json.dumps(info, indent=1, sort_keys=True) + '\n', encoding='utf-8', newline='\n')
