"""Leaf-card atlas of the island vegetation: colour+alpha with coverage-preserving mips, normal+thickness, bark.
python plant_atlas.py <picture dir> <out dir>   (numpy + Pillow; pictures: tex/raw of the scratch tree)."""
import sys, os, json
import numpy as np
from PIL import Image

SIZE = 4096
PAD = 12
# name: (x, y, w, h) in atlas pixels
SLOTS = {
    'pine': (0, 0, 1024, 1024), 'jacaranda': (1024, 0, 1024, 1024), 'palmfrond': (2048, 0, 1024, 1024), 'bougain': (3072, 0, 1024, 1024),
    'canopy': (0, 1024, 1024, 1024), 'leafy': (1024, 1024, 1024, 1024), 'fanpalm': (2048, 1024, 1024, 1024), 'monsteraleaf': (3072, 1024, 1024, 1024),
    'banana': (0, 2048, 1024, 1024), 'cypress': (1024, 2048, 1024, 1024), 'olive': (2048, 2048, 1024, 1024), 'hibiscus': (3072, 2048, 1024, 1024),
    'fern': (0, 3072, 512, 512), 'lavender': (512, 3072, 512, 512), 'agapanthus': (0, 3584, 512, 512), 'daisy': (512, 3584, 512, 512),
    'grass': (1024, 3072, 512, 512), 'poppy': (1536, 3072, 512, 512), 'lily': (1024, 3584, 512, 512), 'monstera': (1536, 3584, 512, 512),
    'bougainhang': (2048, 3072, 512, 1024), 'patch': (2560, 3072, 512, 512), 'vine': (3072, 3072, 1024, 1024),
}
# translucency of a whole card: thin petals and young leaves let more sun through than leather leaves
THIN = {'pine': .62, 'jacaranda': .95, 'palmfrond': .8, 'bougain': 1.0, 'canopy': .7, 'leafy': .8, 'fanpalm': .75, 'monsteraleaf': .85, 'banana': 1.0,
        'cypress': .4, 'olive': .55, 'hibiscus': .9, 'fern': .95, 'lavender': .7, 'agapanthus': .85, 'daisy': .9, 'grass': .9, 'poppy': 1.0,
        'lily': .35, 'monstera': .8, 'bougainhang': 1.0, 'patch': .05, 'vine': .9}
# the island's jacarandas bloom a warm lilac, brighter than the scanned twig
GRADE = {'jacaranda': (1.45, 1.1, 1.35), 'palmfrond': (.72, .8, .95), 'fanpalm': (.85, .9, 1.0)}
PATCHES = [(214, 118, 24), (120, 62, 22), (92, 122, 40), (118, 92, 62), (30, 44, 22), (104, 122, 46), (176, 150, 92), (150, 24, 92)]


def srgb_to_lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - .055)


def half(a):
    h, w = a.shape[:2]
    return (a[0:h - h % 2:2, 0:w - w % 2:2] + a[1:h:2, 0:w - w % 2:2] + a[0:h - h % 2:2, 1:w:2] + a[1:h:2, 1:w:2]) * .25


def fill(rgb, weight):
    """Push-pull: colour of the nearest covered pixels everywhere weight is low, so no filter ever sees a halo colour."""
    pre = [(rgb * weight[..., None], weight)]
    while pre[-1][1].shape[0] > 1 and pre[-1][1].shape[1] > 1:
        p, w = pre[-1]
        pre.append((half(p), half(w)))
    p, w = pre[-1]
    out = p / np.maximum(w[..., None], 1e-6)
    for p, w in pre[-2::-1]:
        up = np.repeat(np.repeat(out, 2, 0), 2, 1)
        up = np.pad(up, ((0, max(0, w.shape[0] - up.shape[0])), (0, max(0, w.shape[1] - up.shape[1])), (0, 0)), 'edge')[:w.shape[0], :w.shape[1]]
        k = np.clip(w * 4, 0, 1)[..., None]
        out = p / np.maximum(w[..., None], 1e-6) * k + up * (1 - k)
    return out


def blur(a, r):
    if r < 1:
        return a
    for axis in (0, 1):
        pad = [(r + 1, r) if i == axis else (0, 0) for i in range(a.ndim)]
        c = np.cumsum(np.pad(a, pad, 'edge'), axis=axis, dtype=np.float64)
        n = a.shape[axis]
        a = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis) - np.take(c, range(0, n), axis)) / (2 * r + 1)
    return a.astype(np.float32)


def load_card(path, w, h, name):
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255
    al = np.clip((a[..., 3] - .09) / .84, 0, 1)
    ys, xs = np.nonzero(al > .25)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgb, al = a[y0:y1, x0:x1, :3], al[y0:y1, x0:x1]
    # soft pixels carry backdrop fringes: take their colour from the solid neighbourhood
    rgb = fill(rgb, np.where(al > .92, 1.0, al * .02).astype(np.float32))
    if name in GRADE:
        rgb = lin_to_srgb(srgb_to_lin(rgb) * np.array(GRADE[name], np.float32)).astype(np.float32)
    cw, ch = rgb.shape[1], rgb.shape[0]
    k = min((w - 2 * PAD) / cw, (h - 2 * PAD) / ch)
    nw, nh = max(1, int(cw * k)), max(1, int(ch * k))
    pre = np.dstack([rgb * al[..., None], al])
    res = np.dstack([np.asarray(Image.fromarray(pre[..., i].astype(np.float32), 'F').resize((nw, nh), Image.LANCZOS)) for i in range(4)])
    res = np.clip(res, 0, 1)
    col = res[..., :3] / np.maximum(res[..., 3:], 1e-4)
    out = np.zeros((h, w, 4), np.float32)
    ox, oy = (w - nw) // 2, h - PAD - nh
    out[oy:oy + nh, ox:ox + nw, :3] = np.clip(col, 0, 1)
    out[oy:oy + nh, ox:ox + nw, 3] = res[..., 3]
    out[..., :3] = fill(out[..., :3], np.where(out[..., 3] > .5, 1.0, out[..., 3] * .05).astype(np.float32))
    return out, (ox, oy, nw, nh)


def patch_card(w, h):
    rng = np.random.default_rng(5)
    out = np.ones((h, w, 4), np.float32)
    cell_w, cell_h = w // 4, h // 2
    for i, c in enumerate(PATCHES):
        cx, cy = (i % 4) * cell_w, (i // 4) * cell_h
        n = blur(rng.random((cell_h, cell_w)).astype(np.float32), 2)
        n = (n - n.mean()) * 1.6 + 1
        out[cy:cy + cell_h, cx:cx + cell_w, :3] = np.clip(np.array(c, np.float32) / 255 * n[..., None], 0, 1)
    return out, (0, 0, w, h)


def coverage(alpha, scale):
    return float((alpha * scale > .5).mean())


def mip_chain(card, levels):
    """Colour averaged in linear light and premultiplied; alpha rescaled per level to keep level 0's coverage."""
    lin = srgb_to_lin(card[..., :3])
    al = card[..., 3]
    pre = lin * al[..., None]
    target = coverage(al, 1)
    weight = al.copy()
    out = [card]
    for _ in range(levels):
        pre, weight = half(pre), half(weight)
        lo, hi = .3, 6.0
        for _ in range(20):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if coverage(weight, mid) < target else (lo, mid)
        scale = (lo + hi) / 2
        col = pre / np.maximum(weight[..., None], 1e-5)
        col = fill(col.astype(np.float32), np.where(weight > .02, 1.0, 0.0).astype(np.float32))
        out.append(np.dstack([lin_to_srgb(col), np.clip(weight * scale, 0, 1)]).astype(np.float32))
    return out


def data_card(card, name):
    """R,G normal (tangent space, +y up the picture), B translucency."""
    rgb, al = card[..., :3], card[..., 3]
    h, w = al.shape
    lum = rgb @ np.array([.3, .6, .1], np.float32)
    dome = blur(blur(al, w // 24), w // 24)
    leaf = blur(al, max(2, w // 128))
    detail = blur(lum, 1) - blur(lum, max(3, w // 96))
    height = dome * w * .11 + leaf * w * .012 + detail * w * .03 * al
    gy, gx = np.gradient(height)
    n = np.dstack([-gx, gy, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    woody = np.clip((r - g) * 8, 0, 1) * np.clip((g - b + .02) * 10, 0, 1) * np.clip((.62 - lum) * 4, 0, 1)
    thick = THIN[name] * np.clip(.45 + lum * 1.1, 0, 1) * (1 - woody * .9)
    return np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(thick, 0, 1)]).astype(np.float32)


def save(a, path, q, alpha=False):
    img = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA' if alpha else 'RGB')
    img.save(path, 'WEBP', quality=q, method=6, exact=True, **({'alpha_quality': 92} if alpha else {}))
    print(os.path.basename(path), img.size, os.path.getsize(path) // 1024, 'KB')


def bark(src, out, name, depth):
    im = Image.open(os.path.join(src, name + '.png')).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    save(a, os.path.join(out, name + '.webp'), 84)
    lum = a @ np.array([.3, .6, .1], np.float32)
    lum = np.pad(lum, 32, 'wrap')
    height = (blur(lum, 2) * .7 + blur(lum, 9) * .6) * depth
    gy, gx = np.gradient(height)
    n = np.dstack([-gx, gy, np.ones_like(gx)])[32:-32, 32:-32]
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    small = Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
    small.save(os.path.join(out, name + '-n.webp'), 'WEBP', quality=86, method=6)
    print(name + '-n', os.path.getsize(os.path.join(out, name + '-n.webp')) // 1024, 'KB')


def main(src, out, work):
    os.makedirs(out, exist_ok=True)
    levels = 7
    mips = [np.zeros((SIZE >> i, SIZE >> i, 4), np.float32) for i in range(levels + 1)]
    data = np.zeros((SIZE // 2, SIZE // 2, 3), np.float32)
    data[..., :2] = .5
    rects = {}
    for name, (x, y, w, h) in SLOTS.items():
        if name == 'patch':
            card, box = patch_card(w, h)
        else:
            path = os.path.join(src, 'p_' + name + '.png')
            if not os.path.exists(path):
                raise SystemExit('missing picture ' + path)
            card, box = load_card(path, w, h, name)
        chain = mip_chain(card, levels)
        for i, c in enumerate(chain):
            mips[i][y >> i:(y >> i) + c.shape[0], x >> i:(x >> i) + c.shape[1]] = c
        data[y // 2:(y + h) // 2, x // 2:(x + w) // 2] = data_card(half(card), name)
        ox, oy, nw, nh = box
        rects[name] = [(x + ox) / SIZE, (y + oy) / SIZE, (x + ox + nw) / SIZE, (y + oy + nh) / SIZE]
        print(name, box, round(coverage(card[..., 3], 1), 3))
    save(mips[0], os.path.join(out, 'atlas.webp'), 82, True)
    # levels 1.. side by side: level 1 left, the rest stacked in a column beside it
    sheet = np.zeros((SIZE // 2, SIZE // 2 + SIZE // 4, 4), np.float32)
    layout, cy = [], 0
    for i in range(1, levels + 1):
        s = SIZE >> i
        px, py = (0, 0) if i == 1 else (SIZE // 2, cy)
        sheet[py:py + s, px:px + s] = mips[i]
        layout.append([px, py, s])
        if i > 1:
            cy += s
    save(sheet, os.path.join(out, 'atlas-mips.webp'), 86, True)
    save(data, os.path.join(out, 'atlas-data.webp'), 84)
    bark(src, out, 'bark', 9.0)
    bark(src, out, 'palmbark', 10.0)
    with open(os.path.join(out, 'atlas.json'), 'w') as f:
        json.dump({'size': SIZE, 'mips': layout, 'rects': {k: [round(v, 6) for v in r] for k, r in rects.items()}}, f, separators=(',', ':'))
    preview = Image.fromarray((mips[2] * 255).astype(np.uint8), 'RGBA')
    bg = Image.new('RGBA', preview.size, (70, 90, 120, 255))
    bg.alpha_composite(preview)
    os.makedirs(work, exist_ok=True)
    bg.convert('RGB').save(os.path.join(work, 'atlas_preview.jpg'), quality=90)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(sys.argv[2], '..'))
