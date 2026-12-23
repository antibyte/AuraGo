"""The mountain islands on the horizon: py -3.13 far.py <ui/3d/system-world/island> [preview dir]

far.bin   per island int16 vertices (grid x, height in decimetres, grid z) and uint16 triangles
far.webp  greyscale atlas, four planes under each other: normal x, normal z, ambient occlusion, woodland
far.json  placement, offsets and atlas cells
Deterministic: every island has its own seed.
"""
import sys, os, json
import numpy as np, cv2
from numba import njit
from scipy import ndimage as nd
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from bake import errors, extract
from island import erode
import land

G = 257
CELL_PX = 384
S = land.smooth
# centre x, centre z (world metres), length, width, peak height, turn (radians), seed, triangle budget
ISLANDS = [
    (-1520, -1880, 1600, 800, 280, .55, 11, 15000),
    (260, -3750, 2500, 1000, 500, -.06, 23, 19000),
    (2050, -2250, 1750, 900, 360, -.62, 37, 16000),
    (-640, -1430, 500, 300, 122, -.3, 41, 6500),
    (-3050, -640, 1500, 760, 300, 1.2, 53, 11000),
    (2150, 420, 700, 430, 170, 1.0, 67, 7500),
    (-1560, 1150, 620, 390, 135, -.9, 79, 6500),
]


def value_noise(x, y, rng_table):
    return nd.map_coordinates(rng_table, [y % rng_table.shape[0], x % rng_table.shape[1]], order=3, mode='grid-wrap')


def fbm(x, y, seed, octaves=6, gain=.5, ridged=False):
    rng = np.random.default_rng(seed)
    out = np.zeros_like(x); amp, tot, weight = 1.0, 0.0, 1.0
    for o in range(octaves):
        table = rng.random((64, 64)) * 2 - 1
        v = value_noise(x * 2 ** o + rng.random() * 64, y * 2 ** o + rng.random() * 64, table)
        if ridged:
            v = (1 - np.abs(v)) ** 2
            out += amp * v * weight
            weight = np.clip(v * 1.6, 0, 1)
        else:
            out += amp * v
        tot += amp; amp *= gain
    return out / tot


def build(cx, cz, length, width, peak, turn, seed):
    rng = np.random.default_rng(seed)
    ca, sa = np.cos(turn), np.sin(turn)
    # Square grid that holds the turned ellipse with room for bays and headlands.
    ex = np.hypot(length * ca, width * sa); ez = np.hypot(length * sa, width * ca)
    size = max(ex, ez) * 1.12
    a = np.linspace(-size / 2, size / 2, G)
    X, Z = np.meshgrid(a, a)
    u = (X * ca + Z * sa) / (length / 2); v = (-X * sa + Z * ca) / (width / 2)
    n = size / 240
    wx = fbm(X / 240, Z / 240, seed + 1, 4) * 150 + fbm(X / 70, Z / 70, seed + 2, 3) * 30
    wz = fbm(X / 240, Z / 240, seed + 3, 4) * 150 + fbm(X / 70, Z / 70, seed + 4, 3) * 30
    qu = u + wx / (length / 2); qv = v + wz / (width / 2)
    r = np.hypot(qu, qv)
    inside = 1 - r                                  # > 0 is land
    # Spine with several summits of different height, saddles between them.
    spine_off = fbm((X + wx) / 300, (Z + wz) / 300, seed + 5, 3) * .55
    summits = np.zeros_like(X)
    count = int(np.clip(length / 330, 2, 6))
    main_at = rng.integers(count)
    for k in range(count):
        at = -.66 + 1.32 * (k + .5) / count + rng.uniform(-.1, .1)
        h = 1.0 if k == main_at else rng.uniform(.45, .82)
        ru, rv = rng.uniform(.26, .42), rng.uniform(.38, .62)
        d = np.hypot((qu - at) / ru, (qv - spine_off - rng.uniform(-.14, .14)) / rv)
        summits = np.maximum(summits, h * S(0, 1, np.clip(1 - d / 2.1, 0, 1)) ** .9)
    spine = np.clip(1 - np.abs(qv - spine_off) / .95, 0, 1) * np.clip(1 - np.abs(qu) ** 3, 0, 1)
    body = np.maximum(summits, spine * .34)
    ridge = fbm((X + wx * .5) / 190, (Z + wz * .5) / 190, seed + 6, 6, .55, True)
    ridge2 = fbm((X + wx) / 75, (Z + wz) / 75, seed + 7, 5, .55, True)
    h = body * (.82 + .36 * ridge) + (ridge2 - .4) * .06 * np.clip(body * 3, 0, 1)
    shore = S(0, .2, inside)
    h = np.clip(h, 0, None) * shore
    h *= peak / h.max()
    # Low ground along the coast, broken by bluffs and coves.
    bluff = S(-.1, .5, fbm(X / 120, Z / 120, seed + 8, 3))
    h += S(0, .035, inside) * (2 + 22 * bluff * min(1, peak / 300)) + S(0, .3, inside) * 5
    h = np.where(inside > 0, h, -2 - np.clip(-inside, 0, 1) * 60)
    # Gullies from droplets, in units that match the slopes the island tool erodes.
    cell = size / (G - 1); k = .42 / cell
    e = erode(np.ascontiguousarray(h * k), np.ascontiguousarray(np.ones_like(h) * .8), 36000, seed, 90) / k
    h = np.where(h > 1, np.maximum(nd.gaussian_filter(e, 1.1), 1.2), h)
    # Limestone benches on the steep flanks.
    gy, gx = np.gradient(nd.gaussian_filter(h, 1.2), cell); steep = S(.55, 1.2, np.hypot(gx, gy))
    step = peak / 11
    q = (h + fbm(X / 90, Z / 90, seed + 9, 3) * step) / step; f = q - np.floor(q)
    h = h + steep * S(2, 12, h) * ((np.floor(q) + S(.2, .85, f)) - q) * step * .45
    return X, Z, h, size


def mesh(h, budget):
    """Right-triangulated network with the tolerance that meets the triangle budget."""
    t = np.ascontiguousarray(h.astype(np.float32))
    weight = np.where(t < -3, .05, 1.0).astype(np.float32)
    err = errors(t, weight, G)
    buf = np.zeros((G * G, 6), np.int32)
    lo, hi = .02, 40.0
    for _ in range(22):
        mid = (lo + hi) / 2
        n = extract(err, mid, G, buf)
        tri = buf[:n].reshape(-1, 3, 2)
        keep = (t[tri[:, :, 1], tri[:, :, 0]] > -1.9).any(1)
        if keep.sum() > budget: lo = mid
        else: hi = mid
    n = extract(err, hi, G, buf)
    tri = buf[:n].reshape(-1, 3, 2)
    return tri[(t[tri[:, :, 1], tri[:, :, 0]] > -1.9).any(1)], hi


def bake_maps(X, Z, h, size, seed, peak):
    cell = size / (G - 1)
    a = np.linspace(0, G - 1, CELL_PX)
    jj, ii = np.meshgrid(a, a, indexing='ij')
    H = nd.map_coordinates(h, [jj, ii], order=3, mode='nearest')
    px = size / (CELL_PX - 1)
    Hs = nd.gaussian_filter(H, .6)
    gy, gx = np.gradient(Hs, px)
    L = np.sqrt(gx * gx + gy * gy + 1)
    nx, nz = -gx / L, -gy / L
    ao = np.ones_like(H)
    for s, k in ((2, .5), (6, .55), (18, .4)):
        ao -= np.clip((nd.gaussian_filter(H, s) - H) / (s * px * .45), 0, 1) * k
    ao = np.clip(ao, .25, 1)
    XX = nd.map_coordinates(X, [jj, ii], order=1); ZZ = nd.map_coordinates(Z, [jj, ii], order=1)
    slope = np.hypot(gx, gy)
    damp = np.clip((nd.gaussian_filter(H, 7) - H) / 9, -.5, 1)
    patch = fbm(XX / 130, ZZ / 130, seed + 10, 5, .6)
    grain = fbm(XX / 24, ZZ / 24, seed + 11, 3, .7)
    wood = S(1.9, 1.0, slope - damp * .5) * S(3, 9, H) * S(peak * .93, peak * .55, H - damp * peak * .25)
    wood *= S(-.28, .05, patch + damp * .35 + grain * .28)
    return nx * .5 + .5, nz * .5 + .5, wood, ao


def main(out, preview=None):
    os.makedirs(out, exist_ok=True)
    cols = 4; rows = (len(ISLANDS) + cols - 1) // cols
    atlas = np.zeros((4, rows * CELL_PX, cols * CELL_PX), np.float32)
    blob = bytearray(); meta = []; triangles = 0
    for i, (cx, cz, length, width, peak, turn, seed, budget) in enumerate(ISLANDS):
        X, Z, h, size = build(cx, cz, length, width, peak, turn, seed)
        tri, tol = mesh(h, budget)
        key = tri[:, :, 1] * G + tri[:, :, 0]
        uniq, idx = np.unique(key, return_inverse=True); idx = idx.reshape(-1, 3)
        gy, gx = uniq // G, uniq % G
        verts = np.stack([gx, np.round(h[gy, gx] * 10), gy], 1).astype('<i2')
        vo = len(blob); blob += verts.tobytes(); blob += b'\0' * (-len(blob) % 4)
        io = len(blob); blob += idx.astype('<u2').tobytes(); blob += b'\0' * (-len(blob) % 4)
        c, r = i % cols, i // cols
        nx, nz, wood, ao = bake_maps(X, Z, h, size, seed, peak)
        for p, plane in enumerate((nx, nz, ao, wood)):
            atlas[p, r * CELL_PX:(r + 1) * CELL_PX, c * CELL_PX:(c + 1) * CELL_PX] = plane
        meta.append(dict(centre=[cx, cz], size=round(float(size), 2), grid=G, peak=round(float(h.max()), 1), cell=[c, r],
                         vertices=len(uniq), vertexOffset=vo, indices=int(idx.size), indexOffset=io))
        triangles += len(tri)
        print(f'island {i}: size {size:.0f} m, peak {h.max():.0f} m, {len(tri)} triangles, tolerance {tol:.2f} m')
        if preview:
            os.makedirs(preview, exist_ok=True)
            sun = np.array([-.7, .5, -.4]); sun /= np.linalg.norm(sun)
            n = np.dstack([nx * 2 - 1, np.sqrt(np.clip(1 - (nx * 2 - 1) ** 2 - (nz * 2 - 1) ** 2, 0, 1)), nz * 2 - 1])
            lit = np.clip(n @ sun, 0, 1) * .9 + .25
            col = np.where(wood[..., None] > .5, np.array([.16, .24, .10]), np.array([.72, .66, .55])) * (lit * ao)[..., None]
            cv2.imwrite(f'{preview}/far{i}.png', (np.clip(col, 0, 1) * 255).astype(np.uint8)[..., ::-1])
    open(f'{out}/far.bin', 'wb').write(blob)
    planes = np.vstack(list(atlas))
    Image.fromarray((np.clip(planes, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/far.webp', quality=82, method=6)
    json.dump(dict(cellPx=CELL_PX, cols=cols, rows=rows, islands=meta), open(f'{out}/far.json', 'w'), separators=(',', ':'))
    total = sum(os.path.getsize(f'{out}/{f}') for f in ('far.bin', 'far.webp', 'far.json'))
    print('triangles', triangles, 'bytes', total)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
