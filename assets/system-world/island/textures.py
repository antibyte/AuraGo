"""Turns the generated pictures into the island's material sets: py -3.13 textures.py <raw dir> <out dir> [--check dir]

<name>-c.webp  sRGB colour, 1024 px.
<name>-h.webp  height, grey, 1024 px.
sysworld-terrain-textures.js derives normal (OpenGL, +Y up), roughness and cavity AO from the two on the GPU at load.
Storing them would cost about 1 MB per set, and lossy WebP keeps colour at half resolution, which wrecks RG normals.
The relief and roughness of each set live in that module (SETS); --check shows them lit with the same numbers.
"""
import sys, os, io
import numpy as np, cv2
from PIL import Image

OUT = 1024
# relief: height range as a share of the tile width; rough: base roughness; flat: how much large-scale light is removed;
# overlap: share of the width used to close the wrap; bands: weights of the height octaves, fine to coarse.
SETS = {
    'limestone':  dict(relief=.055, rough=.86, flat=.75, bands=(.12, .35, .80, 1.0, .9)),
    'limestone2': dict(relief=.060, rough=.84, flat=.85, bands=(.16, .45, .90, 1.0, .7)),
    'sand':       dict(relief=.016, rough=.92, flat=.95, bands=(.08, .12, .35, 1.0, .9)),
    'meadow':     dict(relief=.035, rough=.82, flat=.95, bands=(.45, .8, .7, .45, .25)),
    'soil':       dict(relief=.028, rough=.95, flat=.95, bands=(.35, .75, .8, .5, .25)),
    'seabed':     dict(relief=.022, rough=.90, flat=.95, bands=(.5, .8, .8, .7, .5)),
    'paving':     dict(relief=.006, rough=.52, flat=.60, bands=(.15, .2, .15, .1, .05), joints=1.0),
    'ashlar':     dict(relief=.022, rough=.82, flat=.60, bands=(.3, .35, .3, .2, .1), joints=1.0, structured=True),
    'plaster':    dict(relief=.003, rough=.88, flat=.95, bands=(.6, 1.0, .7, .4, .2)),
    'travertine': dict(relief=.005, rough=.48, flat=.85, bands=(.8, .8, .4, .25, .1)),
    'bark':       dict(relief=.090, rough=.92, flat=.85, bands=(.3, .6, 1.0, 1.0, .5)),
    'palmbark':   dict(relief=.085, rough=.93, flat=.85, bands=(.3, .6, 1.0, 1.0, .5)),
}


def blur(a, sigma, wrap=True):
    """Gaussian blur; periodic when the picture already tiles."""
    if wrap:
        p = int(sigma * 3) + 2
        big = np.pad(a, ((p, p), (p, p)) + ((0, 0),) * (a.ndim - 2), mode='wrap')
        return cv2.GaussianBlur(big, (0, 0), sigma)[p:-p, p:-p]
    return cv2.GaussianBlur(a, (0, 0), sigma, borderType=cv2.BORDER_REFLECT)


def to_lin(a):
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


LUMA = np.array([.2126, .7152, .0722], np.float32)


def flatten(img, amount):
    """Removes lighting and colour drift larger than about a fifth of the picture."""
    lin = to_lin(img).astype(np.float32)
    low = blur(lin, img.shape[1] / 11, wrap=False)
    mean = lin.reshape(-1, 3).mean(0)
    lum, mlum = (low @ LUMA)[..., None], float(mean @ LUMA)
    gain = (mlum / np.maximum(lum, 1e-4)) ** amount
    # Colour drift is only partly removed, so patches of lichen and stone keep their tint.
    chroma = (mean / mlum) / np.maximum(low / np.maximum(lum, 1e-4), 1e-4)
    return to_srgb(lin * gain * chroma ** (amount * .5)).astype(np.float32)


def seam_path(cost):
    """Minimum-error path running down the rows of cost (rows x overlap)."""
    h, w = cost.shape
    acc = cost.copy(); back = np.zeros((h, w), np.int8)
    for y in range(1, h):
        prev = acc[y - 1]
        opts = np.stack([np.r_[np.inf, prev[:-1]], prev, np.r_[prev[1:], np.inf]])
        k = np.argmin(opts, 0); back[y] = k - 1
        acc[y] += opts[k, np.arange(w)]
    x = int(np.argmin(acc[-1])); path = np.empty(h, int)
    for y in range(h - 1, -1, -1):
        path[y] = x; x += int(back[y, x])
    return path


def close_axis(img, overlap, cyclic):
    """Makes img periodic along x: its last `overlap` columns are cut into the first ones along a least-error seam."""
    h, w, _ = img.shape
    head, tail = img[:, :overlap], img[:, w - overlap:]
    diff = ((head - tail) ** 2).sum(2)
    gx = lambda a: cv2.Sobel(a @ LUMA, cv2.CV_32F, 1, 0, ksize=3)
    diff = cv2.GaussianBlur(diff, (0, 0), 1.2) + .03 * cv2.GaussianBlur((gx(head) - gx(tail)) ** 2, (0, 0), 1.2)
    edge = np.linspace(-1, 1, overlap, dtype=np.float32)
    diff = diff + .004 * edge ** 8
    if cyclic:      # the seam has to meet itself across the other wrap
        pad = h // 4
        path = seam_path(np.pad(diff, ((pad, pad), (0, 0)), mode='wrap'))[pad:-pad]
        ramp = 24
        for i in range(ramp):
            t = .5 * (1 - i / ramp)
            a, b = path[i], path[h - 1 - i]
            path[i] = round(a + (b - a) * t); path[h - 1 - i] = round(b + (a - b) * t)
    else:
        path = seam_path(diff)
    xs = np.arange(overlap)[None, :]
    # Left of the seam the continuation of the right edge (tail), right of it the picture's own start.
    mix = np.clip((xs - path[:, None]) / 5.0 + .5, 0, 1).astype(np.float32)[..., None]
    # The colour step left along the seam is spread over a wide band (a one-dimensional Poisson correction),
    # so tone matches without blurring any detail.
    rows = np.arange(h)
    near = np.clip(path[:, None] + np.arange(-6, 7)[None, :], 0, overlap - 1)
    step = (head[rows[:, None], near] - tail[rows[:, None], near]).mean(1)
    step = cv2.GaussianBlur(step[:, None], (1, 0), sigmaX=.1, sigmaY=14, borderType=cv2.BORDER_REPLICATE)[:, 0]
    d = xs - path[:, None]
    fade = np.clip(1 - np.abs(d) / (overlap * .45), 0, 1) ** 2
    fade = fade * np.clip(np.minimum(xs, overlap - 1 - xs) / (overlap * .2), 0, 1)
    corr = (np.where(d < 0, .5, -.5) * fade)[..., None] * step[:, None, :]
    body = img[:, :w - overlap].copy()
    body[:, :overlap] = tail * (1 - mix) + head * mix + corr.astype(np.float32)
    return np.clip(body, 0, 1)


def best_overlap(img, lo, hi):
    """Overlap width whose two strips agree best (finds the course or block period of masonry)."""
    w = img.shape[1]; g = (img @ LUMA).astype(np.float32); g = g - cv2.GaussianBlur(g, (0, 0), 12)
    scores = [(((g[:, :o] - g[:, w - o:]) ** 2).mean(), o) for o in range(lo, hi, 2)]
    return min(scores)[1]


def paving_tile(stone, joint_colour, seed=20261222):
    """Fitted polygonal slabs cut from the generated travertine; periodic by construction, so no slab is ever sliced."""
    rng = np.random.default_rng(seed)
    n = 5
    pts = np.array([[(i + .5 + rng.uniform(-.36, .36)) / n, (j + .5 + rng.uniform(-.36, .36)) / n] for j in range(n) for i in range(n)])
    ys, xs = np.mgrid[0:OUT, 0:OUT].astype(np.float32) / OUT
    # Slightly wavy joints.
    w1 = blur(rng.standard_normal((OUT, OUT)).astype(np.float32), 14) * .09
    w2 = blur(rng.standard_normal((OUT, OUT)).astype(np.float32), 14) * .09
    xs, ys = xs + w1, ys + w2
    d1 = np.full((OUT, OUT), 9.0); owner = np.zeros((OUT, OUT), int); cx = np.zeros((OUT, OUT)); cy = np.zeros((OUT, OUT))
    shifts = [(a, b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    for k, (px, py) in enumerate(pts):
        for a, b in shifts:
            d = (xs - px - a) ** 2 + (ys - py - b) ** 2
            m = d < d1; d1[m] = d[m]; owner[m] = k; cx[m] = px + a; cy[m] = py + b
    edge = np.full((OUT, OUT), 9.0)
    for k, (px, py) in enumerate(pts):
        for a, b in shifts:
            qx, qy = px + a, py + b
            sep = np.hypot(qx - cx, qy - cy)
            m = sep > 1e-6
            d = ((xs - qx) ** 2 + (ys - qy) ** 2 - d1) / np.maximum(2 * sep, 1e-6)
            edge = np.where(m, np.minimum(edge, d), edge)
    edge = edge.astype(np.float32) * OUT
    col = np.zeros((OUT, OUT, 3), np.float32)
    for k in range(len(pts)):
        # Sampled in the slab's own frame, so a slab that crosses the wrap stays one piece.
        lx, ly = (xs - cx).astype(np.float32) * OUT, (ys - cy).astype(np.float32) * OUT
        ang, zoom = rng.uniform(0, 2 * np.pi), rng.uniform(.8, 1.0)
        ox, oy = rng.uniform(0, OUT, 2)
        mx = ((lx * np.cos(ang) - ly * np.sin(ang)) * zoom + ox).astype(np.float32) % OUT
        my = ((lx * np.sin(ang) + ly * np.cos(ang)) * zoom + oy).astype(np.float32) % OUT
        piece = cv2.remap(stone, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        tone = rng.uniform(.90, 1.07) * np.array([1, rng.uniform(.975, 1.01), rng.uniform(.94, 1.01)], np.float32)
        m = owner[..., None] == k
        col = np.where(m, piece * tone, col)
    joint = np.clip((2.4 - edge) / 1.2, 0, 1)[..., None]
    bevel = np.clip(edge / 13, 0, 1)
    col = col * (.93 + .07 * bevel)[..., None]
    col = col * (1 - joint) + joint_colour * (.92 + .16 * rng.random((OUT, OUT, 1))) * joint
    slab = blur((to_lin(col).astype(np.float32) @ LUMA), 1.5)
    height = .72 * np.sin(np.clip(edge / 13, 0, 1) * np.pi / 2) + .28 * np.clip(.5 + (slab - blur(slab, 9)) * 4, 0, 1)
    return col.clip(0, 1).astype(np.float32), (height * (1 - joint[..., 0])).astype(np.float32)


def make_tile(img, cfg):
    w = img.shape[1]
    ov = best_overlap(img, 60, 330) if cfg.get('structured') else int(w * .17)
    a = close_axis(img, ov, False)
    t = a.transpose(1, 0, 2)
    ov2 = best_overlap(t, 60, 330) if cfg.get('structured') else int(t.shape[1] * .17)
    b = close_axis(t, ov2, True).transpose(1, 0, 2)
    return cv2.resize(np.ascontiguousarray(b), (OUT, OUT), interpolation=cv2.INTER_LANCZOS4).clip(0, 1)


def wrap_error(a):
    """Mean step across the wrap relative to the mean step between neighbours (1 = invisible)."""
    g = a @ LUMA
    ex = np.abs(g[:, 0] - g[:, -1]).mean() / np.abs(np.diff(g, axis=1)).mean()
    ey = np.abs(g[0] - g[-1]).mean() / np.abs(np.diff(g, axis=0)).mean()
    return float(ex), float(ey)


def height_from(img, name, cfg):
    g = (to_lin(img).astype(np.float32) @ LUMA) ** .6
    sig = (1.0, 2.5, 6, 15, 40)
    levels = [blur(g, s) for s in sig] + [blur(g, 100)]
    h = np.zeros_like(g)
    for i, wgt in enumerate(cfg['bands']):
        band = levels[i] - levels[i + 1]
        h += wgt * band / max(band.std(), 1e-5) * min(levels[i].std() + .02, .12)
    # Pits, cracks and joints are deeper than their grey value says.
    hat = np.zeros_like(g)
    for s in (7, 17):
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (s, s))
        p = np.pad(g, s, mode='wrap')
        hat += (cv2.morphologyEx(p, cv2.MORPH_BLACKHAT, k))[s:-s, s:-s]
    h -= hat * (.55 if name.startswith('limestone') else .3)
    if cfg.get('joints'):
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
        bh = cv2.morphologyEx(np.pad(g, 16, mode='wrap'), cv2.MORPH_BLACKHAT, k)[16:-16, 16:-16]
        joint = np.clip((bh - .025) / .09, 0, 1)
        h = h * .5 - cfg['joints'] * blur(joint.astype(np.float32), 1.6) * .45
    lo, hi = np.percentile(h, (.6, 99.4))
    return np.clip((h - lo) / (hi - lo), 0, 1).astype(np.float32)


def normal_from(h, relief):
    depth = relief * OUT
    soft = blur(h, 1.1)
    dx = cv2.Scharr(np.pad(soft, 2, mode='wrap'), cv2.CV_32F, 1, 0)[2:-2, 2:-2] / 32
    dy = cv2.Scharr(np.pad(soft, 2, mode='wrap'), cv2.CV_32F, 0, 1)[2:-2, 2:-2] / 32
    n = np.dstack([-dx * depth, dy * depth, np.ones_like(h)])
    return n / np.linalg.norm(n, axis=2, keepdims=True)


def cavity(h):
    ao = np.ones_like(h)
    for s, k in ((4, 1.1), (16, .9), (48, .5)):
        ao -= np.maximum(blur(h, s) - h, 0) * k
    return np.clip(ao, .25, 1)


def save(arr, path, quality):
    Image.fromarray(np.clip(arr * 255 + .5, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    return os.path.getsize(path)


def main(raw, out, check=None, only=None):
    os.makedirs(out, exist_ok=True)
    total = 0
    for name, cfg in SETS.items():
        if only and name not in only:
            continue
        src = np.asarray(Image.open(f'{raw}/{name}.png').convert('RGB'), np.float32) / 255
        before = wrap_error(src)
        if name == 'paving':
            stone = make_tile(flatten(np.asarray(Image.open(f'{raw}/travertine.png').convert('RGB'), np.float32) / 255, .85), SETS['travertine'])
            # The slab colour of the generated paving picture, the grain of the travertine.
            tint = np.median(src.reshape(-1, 3), 0)
            stone = np.clip(stone * (tint / stone.reshape(-1, 3).mean(0)), 0, 1)
            tile, h = paving_tile(stone, tint * np.array([.86, .82, .73], np.float32))
        else:
            tile = make_tile(flatten(src, cfg['flat']), cfg)
            h = height_from(tile, name, cfg)
        ao = cavity(h)
        sc = save(tile, f'{out}/{name}-c.webp', 80)
        sn = save(h, f'{out}/{name}-h.webp', 80)
        total += sc + sn
        print(f'{name:11s} wrap before {before[0]:.2f}/{before[1]:.2f} after {wrap_error(tile)[0]:.2f}/{wrap_error(tile)[1]:.2f}  {sc // 1024} + {sn // 1024} KB')
        if check:
            os.makedirs(check, exist_ok=True)
            n = normal_from(h, cfg['relief'])
            colour = tile * (.78 + .22 * ao)[..., None]
            small = cv2.resize(colour, (384, 384), interpolation=cv2.INTER_AREA)
            sun = np.array([-.5, .6, .62]); sun /= np.linalg.norm(sun)
            lit = colour * (np.clip(n @ sun, 0, 1) * 1.1 + .2)[..., None]
            seam = np.roll(np.roll(colour, 512, 0), 512, 1)
            sheet = np.hstack([np.tile(small, (2, 2, 1)), cv2.resize(seam, (768, 768), interpolation=cv2.INTER_AREA),
                               cv2.resize(np.clip(lit, 0, 1).astype(np.float32), (768, 768), interpolation=cv2.INTER_AREA)])
            save(sheet, f'{check}/{name}.jpg', 90)
    print('total KB', total // 1024)


if __name__ == '__main__':
    check = sys.argv[sys.argv.index('--check') + 1] if '--check' in sys.argv else None
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    main(sys.argv[1], sys.argv[2], check, only)
