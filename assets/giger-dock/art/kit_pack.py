"""Scales the rendered interface kit to two pixels per CSS pixel. usage: kit_pack.py <kit dir> <out dir>"""
import sys, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)


def load(n, wide=5., bloom=7.):
    """Opens a picture and gives its lamps a hot core and a soft halo on the material around them."""
    a = np.asarray(Image.open(f'{SRC}/{n}.png').convert('RGBA')).astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lamp = np.clip((r - b - 105) / 50, 0, 1) * np.clip((r - 170) / 40, 0, 1) * (a[..., 3] / 255)
    if lamp.sum() < 40 or n.startswith(('bead', 'craft')): return Image.fromarray(a.astype(np.uint8))
    core = np.clip((gaussian_filter(lamp, wide) - .32) / .5, 0, 1); core = core * core * (3 - 2 * core)
    ramp = np.array([(196, 62, 6), (255, 138, 34), (255, 214, 138)], np.float32); k = (core * 2)[..., None]
    hot = np.where(k < 1, ramp[0] * (1 - k) + ramp[1] * k, ramp[1] * (2 - k) + ramp[2] * (k - 1))
    rgb = a[..., :3] * (1 - lamp[..., None]) + hot * lamp[..., None]
    halo = (gaussian_filter(lamp, bloom) * .62 + gaussian_filter(lamp, bloom * 3) * .5)[..., None] * np.array([1., .44, .1], np.float32)
    rgb = 255 - (255 - rgb) * (1 - np.clip(halo * (1 - lamp[..., None] * .8), 0, .9)); a[..., :3] = rgb
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def size(im, w, h): return im.convert('RGBa').resize((round(w), round(h)), Image.LANCZOS).convert('RGBA')
def save(im, n, q=88):
    im.save(f'{OUT}/{n}.webp', 'WEBP', quality=q, method=6, alpha_quality=95); print(n, im.size, os.path.getsize(f'{OUT}/{n}.webp'))


for n in ('frame', 'frame-active', 'panel', 'pod', 'pod-active', 'title', 'keys'):
    im = load(n); save(size(im, im.width * 2 / 3, im.height * 2 / 3), n)
for n in ('bead', 'bead-hot', 'bead-close'): save(size(load(n), 68, 68), n)

# One period of the spine: the geometry repeats by itself, the stains in the metal are faded over into the next tile.
a = np.asarray(load('bar')).astype(np.float32); P, x0, over = 432, 84, 72
t = a[:, x0:x0 + P].copy(); k = (np.arange(over) + .5) / over; k = (k * k * (3 - 2 * k))[None, :, None]
t[:, :over] = a[:, x0 + P:x0 + P + over] * (1 - k) + t[:, :over] * k
y = (82 - (np.arange(t.shape[0]) + .5) / 3)[:, None, None]                       # height in the model
calm = np.clip((y - 9) / 4, 0, 1) * np.clip((51 - y) / 4, 0, 1); t[..., :3] *= 1 - .46 * calm
t = np.clip(t, 0, 255).astype(np.uint8); k = 248 / 432; cut = round((82 - 65.36) * 3)
im = Image.fromarray(t); save(size(im.crop((0, cut, 432, im.height)), 248, 116), 'bar'); save(size(im.crop((0, 0, 432, cut)), 248, cut * k), 'hooks')
for n, out in (('craft', 'craft'), ('craft-hot', 'craft-hot')):
    im = load(n); b = Image.open(f'{SRC}/craft.png').convert('RGBA').getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox(); im = im.crop((b[0] - 4, b[1] - 4, b[2] + 4, b[3] + 4)); save(size(im, 192, 192 * im.height / im.width), out, 90)
for n in ('cowl-up', 'cowl-low'): im = load(n); save(size(im, 800, 800 * im.height / im.width), n, 84)
