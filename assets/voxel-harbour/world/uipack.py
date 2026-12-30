"""Lights, crops and stores the interface parts. usage: uipack.py <render dir> ; output ui/img/themes/voxel-world/ui/"""
import os, sys
from pathlib import Path
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
from PIL import Image

SRC, ROOT = Path(sys.argv[1]), Path(os.environ.get('AURAGO_ROOT') or Path(__file__).resolve().parents[3])
OUT = ROOT / 'ui/img/themes/voxel-world/ui'; OUT.mkdir(parents=True, exist_ok=True)


def tone(x):
    y = np.maximum(x, 0) * .72
    y = np.clip((y * (2.51 * y + .03)) / (y * (2.43 * y + .59) + .14), 0, 1)
    return np.where(y <= .0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - .055)


def load(name, light):
    im = cv2.imread(str(SRC / f'ui-{name}_{light}.exr'), cv2.IMREAD_UNCHANGED).astype(np.float32)
    return np.dstack([im[..., 2], im[..., 1], im[..., 0], im[..., 3]])


def lit(name, gain=1., warm=(1., .955, .87)):
    s, b = load(name, 'sky'), load(name, 'sunB'); a = s[..., 3:]
    rgb = (s[..., :3] * (.66, .67, .70) + b[..., :3] * (1.42, 1.32, 1.14)) / np.maximum(a, 1e-3) * gain * np.array(warm, np.float32)
    return Image.fromarray(np.dstack([tone(rgb) * 255 + .5, a * 255 + .5]).clip(0, 255).astype(np.uint8))


def save(im, name, q=92):
    im.save(OUT / name, 'WEBP', quality=q, method=6, exact=True, alpha_quality=100)
    print(name, im.size, (OUT / name).stat().st_size // 1024, 'KB')


for n in ('frame', 'frame-plain', 'panel'):
    save(lit(n), n + '.webp')
shelf = lit('shelf', .92, (1., .915, .775)).convert('RGB'); save(shelf.crop((60, 0, 60 + 960, shelf.height)), 'shelf.webp', 90)

# plaster: quiet ivory tile behind title bars and panels
rng = np.random.default_rng(5); n = 384; f = np.zeros((n, n), np.float32)
for cell, amp in ((96, .5), (48, .3), (12, .22), (3, .3)):
    k = n // cell; lat = rng.random((k, k)).astype(np.float32); lat = np.pad(lat, 2, mode='wrap')
    f += amp * cv2.resize(lat, (cell * (k + 4),) * 2, interpolation=cv2.INTER_CUBIC if cell > 3 else cv2.INTER_NEAREST)[2 * cell:2 * cell + n, 2 * cell:2 * cell + n]
f = (f - f.mean()) / f.std()
rgb = np.array([243, 234, 218], np.float32) + f[..., None] * np.array([2.2, 2.5, 3.0], np.float32)
save(Image.fromarray(rgb.clip(0, 255).astype(np.uint8)), 'plaster.webp', 80)

sheet = Image.open(ROOT / 'assets/voxel-harbour/icons/i13.webp').convert('RGBA'); c = sheet.width / 3
for name, i, width in (('lantern', 2, 300), ('ivy', 3, 460), ('moss', 7, 380), ('twig', 8, 260)):
    d = np.asarray(sheet.crop([round(v) for v in ((i % 3) * c, (i // 3) * c, (i % 3 + 1) * c, (i // 3 + 1) * c)])).copy()
    d[d[..., 3] < 30] = 0; s = d[..., 3] > 60
    ys, xs = np.nonzero(s.sum(1) > 2)[0], np.nonzero(s.sum(0) > 2)[0]
    im = Image.fromarray(d).crop((xs[0], ys[0], xs[-1] + 1, ys[-1] + 1))
    im = im.convert('RGBa').resize((width, round(im.height * width / im.width)), Image.LANCZOS).convert('RGBA')
    save(im, name + '.webp', 90)
    if name == 'lantern':
        save(im.transpose(Image.FLIP_LEFT_RIGHT), 'lantern-right.webp', 90)
