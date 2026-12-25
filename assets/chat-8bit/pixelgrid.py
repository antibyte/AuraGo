"""Turns painted pixel art into real pixel art: one colour per cell of the grid, transparent or opaque, nothing in between."""
import numpy as np
from PIL import Image

M1 = np.array([[.4122214708, .2119034982, .0883024619], [.5363325363, .6806995451, .2817188376], [.0514459929, .1073969566, .6299787005]])
M2 = np.array([[.2104542553, 1.9779984951, .0259040371], [.7936177850, -2.4285922050, .7827717662], [-.0040720468, .4505937099, -.8086757660]])


def oklab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return np.cbrt(c @ M1) @ M2


def load(path):
    """RGBA; a sheet that came back with a painted light background instead of alpha is cut out from its edges."""
    a = np.asarray(Image.open(path).convert('RGBA')).astype(np.uint8).copy()
    solid = (a[..., 3] > 200).mean()
    if solid > .6 and (a[:6, :, 3] > 30).mean() > .5:
        rgb = a[..., :3].astype(int)
        pale = (rgb.min(2) > 150) & (rgb.max(2) - rgb.min(2) < 46)
        a[flood(pale), 3] = 0
    a[a[..., 3] < 90, 3] = 0
    return a


def flood(open_, seeds=None):
    """Everything in open_ that is connected with the picture edge (or with the given seeds)."""
    if seeds is None:
        seeds = np.zeros_like(open_)
        seeds[0], seeds[-1], seeds[:, 0], seeds[:, -1] = True, True, True, True
    seen = seeds & open_
    while True:
        grown = seen.copy()
        for axis in (0, 1):
            for back in (False, True):
                # Runs along a row or column in one go instead of one pixel per round
                g = np.flip(grown, axis) if back else grown
                o = np.flip(open_, axis) if back else open_
                n = g.shape[axis]
                g = np.moveaxis(g, axis, 0).copy()
                o = np.moveaxis(o, axis, 0)
                for i in range(1, n):
                    g[i] |= g[i - 1] & o[i]
                g = np.moveaxis(g, 0, axis)
                grown |= np.flip(g, axis) if back else g
        if (grown == seen).all():
            return seen
        seen = grown


def grid_lines(a, axis, size):
    """Lines of the painted grid along one axis: colour jumps attract them, the regular distance holds them."""
    premul = np.dstack([a[..., :3] * (a[..., 3:] > 0), a[..., 3:]]).astype(int)
    jump = np.abs(np.diff(premul, axis=axis)).sum(2)
    energy = np.concatenate([[0], np.minimum(jump, 240).mean(1 - axis), [0]])
    energy = energy / (energy.mean() + 1e-6)
    n = len(energy) - 1
    best, back = np.full(n + 1, -1e18), np.zeros(n + 1, int)
    low, high = max(2, int(np.floor(size - 1.6))), int(np.ceil(size + 1.6))
    best[:high + 1] = energy[:high + 1]
    for i in range(low, n + 1):
        for d in range(low, high + 1):
            if i - d < 0:
                break
            value = best[i - d] + energy[i] - .55 * (d - size) ** 2
            if value > best[i]:
                best[i], back[i] = value, i - d
    i = n - high + int(np.argmax(best[n - high:]))
    lines = [i]
    while back[i] > 0:
        i = back[i]
        lines.append(i)
    lines = lines[::-1]
    if lines[0] > size * .5:
        lines = [0] + lines
    if n - lines[-1] > size * .5:
        lines.append(n)
    return np.array(lines)


def snap(a, size):
    """One real colour of the picture per cell: the middle one of its core, never a mix of two neighbours."""
    ys, xs = grid_lines(a, 0, size), grid_lines(a, 1, size)
    k = np.linspace(.24, .76, 5)
    row = (ys[:-1, None] + np.diff(ys)[:, None] * k[None]).astype(int)
    col = (xs[:-1, None] + np.diff(xs)[:, None] * k[None]).astype(int)
    h, w = len(row), len(col)
    s = a[row[:, None, :, None], col[None, :, None, :]].reshape(h, w, 25, 4).astype(np.float32)
    clear = s[..., 3] < 128
    lab = oklab(s[..., :3])
    cost = np.linalg.norm(lab[:, :, :, None] - lab[:, :, None], axis=-1) * ~clear[:, :, None, :]
    pick = (cost.sum(-1) + clear * 99).argmin(-1)
    out = np.take_along_axis(s, pick[..., None, None], 2)[:, :, 0].astype(np.uint8)
    out[..., 3] = np.where(clear.mean(-1) < .5, 255, 0)
    out[out[..., 3] == 0] = 0
    return out


def parts(a, columns, rows, pad=0):
    """The cells of a sheet, each cut to its own content; content that reaches over the middle line stays with its cell."""
    solid = a[..., 3] > 0
    h, w = solid.shape

    def cuts(profile, count):
        out = [0]
        for i in range(1, count):
            c, r = len(profile) * i / count, len(profile) / count * .28
            lo, hi = int(c - r), int(c + r)
            part = profile[lo:hi]
            low = np.flatnonzero(part <= part.min() + 1e-9)
            out.append(lo + int(low[np.argmin(np.abs(low - (c - lo)))]))
        return out + [len(profile)]

    ys = cuts(solid.sum(1), rows)
    found = []
    for y0, y1 in zip(ys, ys[1:]):
        band = solid[y0:y1]
        xs = cuts(band.sum(0), columns)
        for x0, x1 in zip(xs, xs[1:]):
            cell = solid[y0:y1, x0:x1]
            if not cell.any():
                found.append(None)
                continue
            r, c = np.flatnonzero(cell.any(1)), np.flatnonzero(cell.any(0))
            found.append((y0 + r[0] - pad, y0 + r[-1] + 1 + pad, x0 + c[0] - pad, x0 + c[-1] + 1 + pad, y0, y1, x0, x1))
    return found


def kmeans(lab, k, rounds=24, seed=3):
    rng = np.random.default_rng(seed)
    c = lab[rng.integers(len(lab), size=1)]
    for _ in range(k - 1):
        d = ((lab[:, None] - c[None]) ** 2).sum(-1).min(1)
        c = np.vstack([c, lab[rng.choice(len(lab), p=d / d.sum())]])
    for _ in range(rounds):
        g = ((lab[:, None] - c[None]) ** 2).sum(-1).argmin(1)
        c = np.array([lab[g == i].mean(0) if (g == i).any() else c[i] for i in range(k)])
    return c, g


def nearest(lab, palette, chunk=60000):
    return np.concatenate([((lab[i:i + chunk, None] - palette[None]) ** 2).sum(-1).argmin(1) for i in range(0, len(lab), chunk)]) if len(lab) else np.zeros(0, int)


def despeckle(index):
    """A single pixel whose colour appears nowhere around it takes the colour of the majority, if there is a clear one."""
    p = np.pad(index, 1, mode='edge')
    h, w = index.shape
    around = np.stack([p[1 + y:h + 1 + y, 1 + x:w + 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1) if x or y], -1)
    out = index.copy()
    for y, x in np.argwhere(~(around == index[..., None]).any(-1)):
        value, count = np.unique(around[y, x], return_counts=True)
        if count.max() >= 5:
            out[y, x] = value[count.argmax()]
    return out
