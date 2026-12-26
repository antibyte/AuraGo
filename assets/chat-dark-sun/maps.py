"""Computed maps of the Dark Sun chat theme: corona, clouds, crust of the lava sea, sheet of engraved bronze.

py -3.13 maps.py corona|clouds|crust|bronze --out DIR [--check DIR]
"""
import argparse
import math
import os
import sys
import time

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
started = time.time()


def log(*what):
    print("[%4.0f s]" % (time.time() - started), *what, flush=True)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tile_noise(shape, cells, rng, octaves=5, gain=0.5):
    """Smooth noise that repeats in both directions. cells = (rows, columns) of the first octave."""
    out, amp, norm = np.zeros(shape, np.float32), 1.0, 0.0
    for o in range(octaves):
        cy, cx = max(1, round(cells[0] * 2 ** o)), max(1, round(cells[1] * 2 ** o))
        if cy > shape[0] // 2 or cx > shape[1] // 2:
            break
        g = rng.standard_normal((cy, cx)).astype(np.float32)
        y, x = np.arange(shape[0]) * cy / shape[0], np.arange(shape[1]) * cx / shape[1]
        layer = nd.map_coordinates(g, np.meshgrid(y, x, indexing="ij"), order=3, mode="grid-wrap")
        out += amp * layer
        norm += amp * amp
        amp *= gain
    return out / math.sqrt(norm)


def save(path, channels, quality=90, lossless=False):
    a = np.stack([np.clip(c, 0, 1) for c in channels], -1) if isinstance(channels, (list, tuple)) else np.clip(channels, 0, 1)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
    im.save(path, lossless=lossless, quality=quality, method=6)
    log(os.path.basename(path), im.size, im.mode, "%d KB" % (os.path.getsize(path) // 1024))


# ---------------------------------------------------------------------------------------------------------------- corona
REACH = 6.0          # solar radii from the middle to the upper edge of the map
SOURCE = 2.15        # from here on every line of force runs straight outwards


def corona(out, check, seed=3, W=2048):
    """Lines of force of a quiet sun as in the potential-field model, in log-polar coordinates (there angles stay true)."""
    H = round(W * 584 / 2048)
    zoom = W / 2048
    rng = np.random.default_rng(seed)
    th = np.linspace(0, 2 * math.pi, W, endpoint=False)
    ln = (np.arange(H) + 0.5) / H * math.log(REACH)
    # Harmonics: a few belts that carry the big streamers, many small active regions.
    modes = [(m, a * rng.uniform(0.75, 1.25), rng.uniform(0, 6.283)) for m, a in ((1, 0.45), (2, 0.70), (3, 1.00), (4, 1.05), (5, 0.85), (6, 0.8))]
    modes += [(m, 1.05 * rng.normal() * (7.0 / m) ** 0.25, rng.uniform(0, 6.283)) for m in range(7, 31)]

    def field(t, w):
        r = np.exp(np.minimum(w, math.log(SOURCE)))
        br, bt = np.zeros_like(t), np.zeros_like(t)
        for m, a, d in modes:
            k = a / (1 + SOURCE ** (-2.0 * m))
            up, back = r ** (-m - 1.0), r ** (m - 1.0) * SOURCE ** (-2.0 * m)
            br += k * (up + back) * np.cos(m * t + d)
            bt += k * (up - back) * np.sin(m * t + d)
        return br, bt

    T, L = np.meshgrid(th, ln)
    br, bt = field(T, L)
    size = np.hypot(br, bt) + 1e-6
    step_t, step_l = W / (2 * math.pi), H / math.log(REACH)
    dx, dy = bt / size, br / size
    ys, xs = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing="ij")

    def look(a, y, x):
        return nd.map_coordinates(a, [np.clip(y, 0, H - 1), x % W], order=1, mode="grid-wrap", prefilter=False)

    def follow(noise, reach, step=1.0):
        """Average of the noise along the line of force through every point."""
        total, weight = noise.copy(), 1.0
        for sign in (1, -1):
            y, x = ys.copy(), xs.copy()
            vx, vy = dx * sign, dy * sign
            px, py = vx, vy
            alive = np.ones_like(y)
            for i in range(int(reach / step)):
                y, x = y + py * step, x + px * step
                alive = alive * ((y > -0.5) & (y < H))
                nx, ny = look(dx, y, x), look(dy, y, x)
                s = np.where(nx * px + ny * py < 0, -1.0, 1.0)
                px, py = nx * s, ny * s
                k = math.cos(math.pi / 2 * i * step / reach) ** 2
                total += k * alive * look(noise, y, x) + k * (1 - alive) * 0
                weight += k
        return total / weight

    log("field")
    layers = []
    for blur, reach, k in ((0.55, 70, 1.0), (1.3, 95, 0.9), (2.8, 120, 0.8)):
        n = nd.gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), blur, mode=("nearest", "wrap"))
        f = follow(n / n.std(), reach * zoom, 1.6)
        f = f - nd.gaussian_filter(f, 26 * zoom, mode=("nearest", "wrap"))
        layers.append(k * f / f.std())
        log("lines", blur)
    fil = sum(layers) / 1.55
    # Where does every line start, and does it come back? Follow it to the surface.
    y, x = ys.copy(), xs.copy()
    sign = np.where(br > 0, -1.0, 1.0)                  # down towards the sun
    px, py = dx * sign, dy * sign
    length, top, live = np.zeros_like(y), y.copy(), np.ones_like(y)
    for i in range(420):
        y, x = y + py * 2.0 * live, x + px * 2.0 * live
        live = live * (y > 0.5)
        length += 2.0 * live
        top = np.maximum(top, y)
        nx, ny = look(dx, y, x), look(dy, y, x)
        s = np.where(nx * px + ny * py < 0, -1.0, 1.0)
        px, py = nx * s, ny * s
        if live.sum() < 50:
            break
    foot = (x % W) / W
    # Upwards: closed lines never reach the source surface.
    y, x = ys.copy(), xs.copy()
    px, py = -dx * sign, -dy * sign
    live = np.ones_like(y)
    limit = math.log(SOURCE) * step_l
    free = (ys >= limit).astype(np.float32)
    for i in range(260):
        y, x = y + py * 2.0 * live, x + px * 2.0 * live
        free = np.maximum(free, (y >= limit) * live)
        live = live * (y > 0.5) * (y < limit)
        nx, ny = look(dx, y, x), look(dy, y, x)
        s = np.where(nx * px + ny * py < 0, -1.0, 1.0)
        px, py = nx * s, ny * s
        if live.sum() < 50:
            break
    closed = nd.gaussian_filter(1.0 - free, 9.0 * zoom, mode=("nearest", "wrap"))
    log("feet")
    # Streamers sit above the places where the polarity changes.
    b, _ = field(th[None], np.full((1, W), math.log(SOURCE)))
    b = b[0]
    zero = np.where(np.sign(b) != np.sign(np.roll(b, -1)))[0]
    streams = np.zeros((H, W), np.float32)
    for z in zero:
        power, sway = rng.uniform(0.65, 1.15), rng.normal() * 0.05
        d = (xs - z - 0.5 - sway * step_t * np.maximum(0, ys / step_l - math.log(SOURCE)) + W / 2) % W - W / 2
        wide = 0.30 * np.exp(-np.maximum(0, ys / step_l - 0.25) * 1.25) + 0.060
        streams = np.maximum(streams, power * np.exp(-(d / step_t / wide) ** 2))
    n = tile_noise((H, W), (1, 9), rng, 4)
    rays = nd.gaussian_filter(rng.standard_normal((1, W)).astype(np.float32), (0, 5), mode="wrap")
    rays = rays / rays.std()
    foot_rays = look(np.repeat(rays, H, 0), np.zeros_like(foot), foot * W)
    density = 0.30 + 0.80 * streams + 0.13 * closed + 0.10 * n + 0.09 * foot_rays * (1 - closed)
    # Prominences: low closed loops over a few active regions.
    r = ys / step_l
    spots = np.zeros_like(r)
    for a, wide, high in ((0.42, 0.075, 0.115), (1.30, 0.035, 0.055), (2.72, 0.050, 0.070), (4.25, 0.10, 0.150), (5.02, 0.030, 0.045), (5.85, 0.05, 0.085)):
        d = (xs / step_t - a + math.pi) % (2 * math.pi) - math.pi
        h = high * np.sqrt(np.clip(1 - (d / wide) ** 2, 0, 1))
        arch = np.exp(-((r - h * 0.80) / (0.011 + 0.10 * h)) ** 2) + 0.55 * np.exp(-((r - h * 0.45) / (0.016 + 0.1 * h)) ** 2)
        spots = np.maximum(spots, arch * (np.abs(d) < wide))
    knots = tile_noise((H, W), (18, 60), rng, 4)
    spots = np.clip(spots * (0.75 + 0.55 * knots), 0, 1)
    low = np.exp(-r / 0.012) * np.clip(0.55 + 0.45 * tile_noise((H, W), (10, 110), rng, 3), 0, 1.2)      # chromosphere with its spikes
    fire = np.clip(np.maximum(nd.gaussian_filter(spots, 0.8, mode=("nearest", "wrap")), 0.8 * low), 0, 1)
    if W == 2048:
        save(os.path.join(out, "corona.webp"), [0.5 + 0.17 * fil, density / 1.45, fire], 92)
    small = (slice(None, None, 2), slice(None, None, 2))
    a = foot * 2 * math.pi
    if W == 2048:
        save(os.path.join(out, "corona-lines.webp"), [(0.5 + 0.5 * np.cos(a))[small], (0.5 + 0.5 * np.sin(a))[small], np.clip(length / (420 * zoom), 0, 1)[small]], 92)
    if check:
        n = 1100 if W == 2048 else 420
        v, u = np.meshgrid(np.linspace(1, -1, n) * 4.6, np.linspace(-1, 1, n) * 4.6, indexing="ij")
        r = np.hypot(u, v)
        at = [np.clip(np.log(np.maximum(r, 1)) * step_l, 0, H - 1), np.arctan2(v, u) % (2 * math.pi) * step_t]
        g = lambda a: nd.map_coordinates(a.astype(np.float32), at, order=1, mode="grid-wrap")
        fall = 1.9 * np.exp(-(r - 1) * 5.2) + 0.62 * r ** -2.6 + 0.10 * r ** -1.2
        light = fall * g(np.clip(density, 0, 2)) ** 1.5 * np.exp(0.42 * g(fil) * smooth(1.0, 1.25, r)) * smooth(6.2, 3.4, r)
        c = light[..., None] * np.array([1.0, 0.90, 0.80]) + (g(fire) * 1.3)[..., None] * np.array([1.0, 0.16, 0.22])
        c = np.where((r < 1)[..., None], 0.004, c + np.array([0.016, 0.012, 0.030]))
        c = c * 1.6
        m = np.clip(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0, 1) ** (1 / 2.2)
        Image.fromarray((m * 255).astype(np.uint8)).save(os.path.join(check, "corona%s.jpg" % ("" if W == 2048 else "-%d" % seed)), quality=90)


# ---------------------------------------------------------------------------------------------------------------- clouds
def clouds(out, check):
    """Thin evening clouds, drawn out by the wind. R: long veils, G: torn banks, B: fine grain, repeats sideways and upwards."""
    H, W = 512, 2048
    rng = np.random.default_rng(7)
    ys, xs = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing="ij")
    wx, wy = tile_noise((H, W), (2, 3), rng, 4), tile_noise((H, W), (3, 4), rng, 4)

    def warped(a, k):
        return nd.map_coordinates(a, [ys + wy * k * 0.5, xs + wx * k * 2.2], order=1, mode="grid-wrap")

    veil = warped(tile_noise((H, W), (7, 4), rng, 6, 0.62), 26)
    strand = warped(tile_noise((H, W), (26, 5), rng, 4, 0.6), 34)
    veil = smooth(-0.35, 2.1, veil + 0.42 * strand)
    bank = warped(tile_noise((H, W), (5, 6), rng, 7, 0.56), 34)
    bank = smooth(0.0, 1.9, bank + 0.25 * strand)
    grain = 0.5 + 0.2 * warped(tile_noise((H, W), (30, 44), rng, 4, 0.6), 12)
    save(os.path.join(out, "clouds.webp"), [veil, bank, grain], 84)
    if check:
        Image.fromarray((np.stack([veil, bank, grain], -1).clip(0, 1) * 255).astype(np.uint8)).save(os.path.join(check, "clouds.jpg"), quality=88)


# ---------------------------------------------------------------------------------------------------------------- crust
def crust(out, check):
    """Skin of the lava sea, repeats in both directions.

    crust.webp: distance to the wide cracks, distance to the fine ones, mottling. crust-relief.webp: slope x, slope y, height."""
    N = 2048
    rng = np.random.default_rng(41)
    ys, xs = np.meshgrid(np.arange(N, dtype=np.float32), np.arange(N, dtype=np.float32), indexing="ij")

    def cracks(count, bend, seed):
        """Second nearest minus nearest point of a warped honeycomb, in pixels."""
        r = np.random.default_rng(seed)
        g = int(math.sqrt(count))
        p = np.stack([(np.repeat(np.arange(g), g) + 0.5 + r.uniform(-0.46, 0.46, g * g)) * N / g, (np.tile(np.arange(g), g) + 0.5 + r.uniform(-0.46, 0.46, g * g)) * N / g], 1)
        from scipy.spatial import cKDTree
        tree = cKDTree(p % N, boxsize=N)
        a, b = tile_noise((N, N), (g * 0.7, g * 0.7), r, 6, 0.55), tile_noise((N, N), (g * 0.7, g * 0.7), r, 6, 0.55)
        q = np.stack([(ys + a * bend) % N, (xs + b * bend) % N], -1).reshape(-1, 2)
        d, i = tree.query(q, k=2, workers=4)
        s = p[i[:, 0]] - p[i[:, 1]]
        s = (s + N / 2) % N - N / 2
        edge = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm(s, axis=1))
        return edge.reshape(N, N).astype(np.float32), i[:, 0].reshape(N, N)

    wide, plate = cracks(36, 46, 3)
    fine, small = cracks(400, 17, 5)
    log("cracks")
    # Many wide cracks are healed for a part of their length.
    heal = tile_noise((N, N), (5, 5), rng, 4)
    wide = wide + 26 * smooth(0.25, 1.3, heal)
    fine = fine + 14 * smooth(-0.9, 0.7, tile_noise((N, N), (7, 7), rng, 4)) + 1.5
    lift = np.random.default_rng(9).uniform(0, 1, 400)[small] * 0.6 + np.random.default_rng(8).uniform(0, 1, 36)[plate] * 0.4
    lift = nd.gaussian_filter(lift.astype(np.float32), 2.0, mode="wrap")
    folds = tile_noise((N, N), (14, 14), rng, 6, 0.55)
    ropes = np.sin(tile_noise((N, N), (6, 6), rng, 3) * 9.0 + folds * 1.3)
    height = 0.55 * smooth(0, 26, wide) + 0.35 * smooth(0, 13, fine) + 0.16 * folds + 0.05 * ropes + 0.45 * lift
    height += 0.05 * tile_noise((N, N), (90, 90), rng, 4, 0.6)
    gy, gx = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 6.0, (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 6.0
    save(os.path.join(out, "crust.webp"), [np.sqrt(np.clip(wide / 64, 0, 1)), np.sqrt(np.clip(fine / 32, 0, 1)), 0.5 + 0.18 * folds + 0.10 * tile_noise((N, N), (60, 60), rng, 4)], 88)
    half = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean((1, 3))
    save(os.path.join(out, "crust-relief.webp"), [0.5 + 0.5 * np.tanh(half(gx)), 0.5 + 0.5 * np.tanh(half(gy)), half(height) / 1.6], 90)
    if check:
        n = np.stack([-gx, -gy, np.ones_like(gx) * 1.4], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        l = np.clip(n @ np.array([0.5, 0.5, 0.7]), 0, 1)
        hot = np.exp(-(wide / 5.0) ** 1.2) + 0.45 * np.exp(-(fine / 2.6) ** 1.3)
        c = (0.05 + 0.16 * l)[..., None] * np.array([1, 0.95, 1.0]) + hot[..., None] * np.array([1.0, 0.33, 0.05]) * 1.5
        Image.fromarray((np.clip(c, 0, 1) ** 0.6 * 255).astype(np.uint8)).resize((1024, 1024), 1).save(os.path.join(check, "crust.jpg"), quality=88)


# ---------------------------------------------------------------------------------------------------------------- bronze
# Rows of the sheet, from top to bottom: name, height in pixels. Every row has a rim of 8 pixels above and below.
ROWS = (("band0", 176), ("band1", 176), ("scale0", 152), ("scale1", 152), ("plain", 144), ("rim", 64))
PAD, SHEET = 8, (2048, 1024)


def rows():
    out, y = {}, 0
    for name, h in ROWS:
        out[name] = (y + PAD, y + PAD + h)
        y += h + 2 * PAD
    assert y <= SHEET[1], y
    return out


def bronze(out, check):
    W, H = SHEET
    rng = np.random.default_rng(3)
    where = rows()
    sheet = {k: np.zeros((H, W), np.float32) for k in ("height", "ink", "edge")}
    emblems, glyphs = (np.asarray(Image.open(os.path.join(HERE, "source", n)).convert("L"), np.float32) / 255 for n in ("emblems.png", "glyphs.png"))

    def signs(a, cols):
        """The signs of a sheet, one by one: the widest gaps of a row lie between them."""
        out_ = []
        for row in (a[:a.shape[0] // 2], a[a.shape[0] // 2:]):
            ink = np.where((row > 0.25).any(0))[0]
            gaps = np.sort(np.argsort(np.diff(ink))[-(cols - 1):])
            for x0, x1 in zip([ink[0], *ink[gaps + 1]], [*ink[gaps], ink[-1]]):
                c = row[:, x0:x1 + 1]
                y = np.where((c > 0.25).any(1))[0]
                out_.append(c[y[0]:y[-1] + 1])
        return out_
    emblems, glyphs = signs(emblems, 6), signs(glyphs, 9)

    def put(target, a, cx, cy, size):
        k = size / max(a.shape)
        im = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))), Image.LANCZOS), np.float32) / 255
        y, x = round(cy - im.shape[0] / 2), round(cx - im.shape[1] / 2)
        target[y:y + im.shape[0], x:x + im.shape[1]] = np.maximum(target[y:y + im.shape[0], x:x + im.shape[1]], im)

    def draw(h, f, over=4):
        im = Image.new("L", (W, h * over), 0)
        f(ImageDraw.Draw(im), h * over, over)
        return np.asarray(im.resize((W, h), Image.LANCZOS), np.float32) / 255

    for k in (0, 1):        # broad band: six raised emblems between two beaded lines
        y0, y1 = where["band%d" % k]
        h = y1 - y0
        a = np.zeros((h, W), np.float32)
        for i in range(6):
            put(a, emblems[k * 6 + i], (i + 0.5) * W / 6, h / 2, h * 0.66)

        def lines(d, hh, o):
            for y in (0.085, 0.915):
                d.rectangle([0, (y - 0.011) * hh, W, (y + 0.011) * hh], fill=255)
            for i in range(6):          # small stars between the emblems
                x, s = i * W / 6, 4.5
                for q in (x, x + W):
                    d.ellipse([q - s, hh / 2 - s * o, q + s, hh / 2 + s * o], fill=255)
                    for yy in (0.33, 0.67):
                        d.ellipse([q - s * 0.55, hh * yy - s * 0.55 * o, q + s * 0.55, hh * yy + s * 0.55 * o], fill=255)
        a = np.maximum(a, draw(h, lines))
        sheet["ink"][y0:y1] = a
        sheet["height"][y0:y1] = 0.8 * a
    for k in (0, 1):        # flat ring: a mark for every degree, a glyph for every ten
        y0, y1 = where["scale%d" % k]
        h = y1 - y0
        a = np.zeros((h, W), np.float32)
        for i in range(9):
            put(a, glyphs[k * 9 + i], (i + 0.5) * W / 9, h * 0.60, h * 0.46)

        def scale(d, hh, o):
            for i in range(91):
                x = i * W / 90
                low, wide = (0.40, 2.4) if i % 10 == 0 else (0.29, 1.8) if i % 5 == 0 else (0.21, 1.2)
                d.rectangle([x - wide, 0.085 * hh, x + wide, low * hh], fill=255)
            d.rectangle([0, 0.070 * hh, W, 0.095 * hh], fill=255)
            d.rectangle([0, 0.915 * hh, W, 0.935 * hh], fill=255)
        a = np.maximum(a, draw(h, scale))
        sheet["ink"][y0:y1] = a
        sheet["height"][y0:y1] = -0.8 * a              # cut into the metal
    y0, y1 = where["rim"]
    x = np.arange(W)
    v = np.linspace(-1, 1, y1 - y0)[:, None]
    bead = np.sqrt(np.clip(1 - ((x % 32 - 16) / 13.0) ** 2 - (v / 0.62) ** 2, 0, 1))
    sheet["height"][y0:y1] = bead * 1.2
    for name, (a, b) in where.items():
        v = np.minimum(np.arange(b - a), np.arange(b - a)[::-1])[:, None].astype(np.float32)
        sheet["edge"][a:b] = np.repeat(np.exp(-v / 3.2), W, 1)
    dents = tile_noise((H, W), (20, 40), rng, 3, 0.5)
    scratch = nd.gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), (0.4, 9), mode="wrap")
    scratch = np.maximum(0, scratch / scratch.std() - 1.9)
    height = sheet["height"] + 0.10 * dents - 0.10 * scratch + 0.05 * tile_noise((H, W), (90, 180), rng, 3, 0.6)
    soft = nd.gaussian_filter(height, 5, mode=("nearest", "wrap"))
    hollow = np.clip((soft - height) * 1.5, 0, 1)
    ridge = np.clip((height - soft) * 1.7, 0, 1)
    age = tile_noise((H, W), (6, 12), rng, 6, 0.6)
    patina = np.clip(smooth(-0.2, 1.7, age) * 0.65 + hollow * 0.8, 0, 1) * (1 - 0.85 * ridge) * (1 - 0.7 * sheet["edge"])
    engraved = np.where(sheet["height"] < -0.05, sheet["ink"], 0)
    raised = np.where(sheet["height"] > 0.05, sheet["ink"], 0)
    base = np.array([0.565, 0.372, 0.185])
    c = base * (1 + 0.10 * tile_noise((H, W), (12, 24), rng, 5)[..., None])
    c = c + (np.array([0.225, 0.215, 0.160]) - c) * (patina * 0.85)[..., None]
    shine = np.clip(ridge * 0.9 + sheet["edge"] * 0.75 + raised * 0.45, 0, 1)
    c = c + (np.array([0.93, 0.68, 0.36]) - c) * shine[..., None]
    c = c * (1 - 0.80 * engraved[..., None]) * (1 - 0.45 * hollow[..., None])
    rough = np.clip(0.36 + 0.34 * patina + 0.35 * engraved - 0.16 * shine + 0.05 * dents, 0.16, 0.95)
    metal = np.clip(1 - 0.35 * patina - 0.5 * engraved, 0, 1)
    light = np.clip(engraved + np.where(sheet["height"] > 0.05, 0, 0), 0, 1)          # the cuts can glow
    for a, b in (where["band0"], where["band1"]):
        light[a:b] = np.clip(nd.gaussian_filter(raised, 2.6, mode=("nearest", "wrap"))[a:b] * 2.2, 0, 1) * (1 - 0.72 * raised[a:b])      # an outline of light around the emblems
    ao = np.clip(1 - 0.75 * hollow - 0.4 * engraved, 0, 1)
    gy, gx = np.gradient(nd.gaussian_filter(height, 0.7, mode=("nearest", "wrap")))
    k = 3.4
    n = np.stack([-gx * k, gy * k, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)

    def spread(a):              # the rims of the rows continue the rows
        a = a.copy()
        for y0, y1 in where.values():
            a[y0 - PAD:y0], a[y1:y1 + PAD] = a[y0:y0 + 1], a[y1 - 1:y1]
        return a
    save(os.path.join(out, "bronze.webp"), spread(c.astype(np.float32)), 88)
    save(os.path.join(out, "bronze-relief.webp"), spread((n * 0.5 + 0.5).astype(np.float32)), 90)
    save(os.path.join(out, "bronze-surface.webp"), list(np.moveaxis(spread(np.stack([ao, rough, metal], -1)), -1, 0)), 84)
    save(os.path.join(out, "bronze-glow.webp"), spread(np.repeat(light[..., None], 3, -1)), 84)
    print("rows", {k: [round(a / H, 5), round(b / H, 5)] for k, (a, b) in where.items()})
    if check:
        l = np.clip(n @ (np.array([0.4, 0.5, 0.75]) / np.linalg.norm([0.4, 0.5, 0.75])), 0, 1)[..., None]
        a = np.concatenate([np.clip(c, 0, 1) * (0.25 + l), light[..., None] * np.array([1, 0.5, 0.15])], 1)[:, ::1]
        Image.fromarray((np.clip(a[:, :1500], 0, 1) * 255).astype(np.uint8)).save(os.path.join(check, "bronze.jpg"), quality=90)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", nargs="+", choices=("corona", "clouds", "crust", "bronze"))
    ap.add_argument("--out", required=True)
    ap.add_argument("--check")
    ap.add_argument("--seeds", help="small trial pictures of the corona for these numbers")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name in args.what:
        if args.seeds:
            for seed in args.seeds.split(","):
                corona(args.out, args.check, int(seed), 640)
        else:
            globals()[name](args.out, args.check)
