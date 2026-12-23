"""Bakes the runtime files of the island: py -3.13 bake.py <work dir with height.npy> <ui/3d/system-world/island>.

terrain.bin   adaptive triangles (right-triangulated irregular network) in 4 x 4 chunks, see terrain.json
height.bin    uint16 height grid for sea depth, plant placement and the visitor's footing
masks.webp    R rock, G lush, B sand; surface.webp: R/G world normal x/z, B ambient occlusion
"""
import sys, os, json
import numpy as np, cv2
from numba import njit
from scipy import ndimage as nd
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import land
from island import N, SIZE, CX, CZ, CELL

G = 2049; STEP = SIZE / (G - 1); LOW, HIGH = -40.0, 150.0; CHUNKS = 4


@njit(cache=True)
def errors(t, w, size):
    """Martini error pyramid (Evans et al. 1997)."""
    n = size - 1; err = np.zeros((size, size), np.float32)
    tris = n * n * 2 - 2; parents = tris - n * n
    for i in range(tris - 1, -1, -1):
        k = i + 2; ax = ay = bx = by = cx = cy = 0
        if k & 1: bx = by = cx = n
        else: ax = ay = cy = n
        k >>= 1
        while k > 1:
            mx = (ax + bx) >> 1; my = (ay + by) >> 1
            if k & 1: bx, by, ax, ay = ax, ay, cx, cy
            else: ax, ay, bx, by = bx, by, cx, cy
            cx = mx; cy = my; k >>= 1
        mx = (ax + bx) >> 1; my = (ay + by) >> 1
        e = abs((t[ay, ax] + t[by, bx]) * .5 - t[my, mx]) * w[my, mx]
        if e > err[my, mx]: err[my, mx] = e
        if i < parents:
            lx = (ax + cx) >> 1; ly = (ay + cy) >> 1; rx = (bx + cx) >> 1; ry = (by + cy) >> 1
            m = max(err[ly, lx], err[ry, rx])
            if m > err[my, mx]: err[my, mx] = m
    return err


@njit(cache=True)
def put(st, k, a, b, c, d, e, f):
    st[k, 0] = a; st[k, 1] = b; st[k, 2] = c; st[k, 3] = d; st[k, 4] = e; st[k, 5] = f


@njit(cache=True)
def extract(err, tol, size, out):
    n = size - 1; count = 0; stack = np.zeros((64, 6), np.int32); top = 0
    for s in range(2):
        if s == 0: put(stack, top, 0, 0, n, n, n, 0)
        else: put(stack, top, n, n, 0, 0, 0, n)
        top += 1
        while top:
            top -= 1; ax = stack[top, 0]; ay = stack[top, 1]; bx = stack[top, 2]; by = stack[top, 3]; cx = stack[top, 4]; cy = stack[top, 5]
            mx = (ax + bx) >> 1; my = (ay + by) >> 1
            if abs(ax - cx) + abs(ay - cy) > 1 and err[my, mx] > tol:
                put(stack, top, cx, cy, ax, ay, mx, my); top += 1
                put(stack, top, bx, by, cx, cy, mx, my); top += 1
            else:
                put(out, count, ax, ay, bx, by, cx, cy); count += 1
    return count


def main(work, out):
    os.makedirs(out, exist_ok=True)
    h = np.load(f'{work}/height.npy').astype(np.float64); M = np.load(f'{work}/masks.npy')
    g = np.arange(G) * STEP - SIZE / 2; j = (g + SIZE / 2) / CELL - .5
    jj, ii = np.meshgrid(j, j, indexing='ij'); t = nd.map_coordinates(h, [jj, ii], order=1, mode='nearest').astype(np.float32)
    X, Z = np.meshgrid(g + CX, g + CZ); px, pz = land.to_plan(np.clip(X, -200, 200), np.clip(Z, -200, 200)); x0, z0, x1, z1 = land.CITY
    near = np.hypot(X, Z) < 200; inside = near & (px > x0) & (px < x1) & (pz > z0) & (pz < z1)
    t[inside] = land.height(px, pz)[inside]
    # Error weights: fine at the shore and beside the city, coarse on the sea floor and inside the hole.
    hole = near & (px > x0 + 1.2) & (px < x1 - 1.2) & (pz > z0 + 1.2) & (pz < z1 - 1.2)
    away = np.hypot(np.maximum(np.abs(X) - 95, 0), np.maximum(np.abs(Z + 8) - 92, 0))
    weight = np.where(t < -4, .13, np.where(t < 1.2, .6, 1.0)) * (1 - .66 * land.smooth(15, 110, away)); weight[hole] = .02
    buf = np.zeros((G * G, 6), np.int32); n = extract(errors(t, weight.astype(np.float32), G), .1, G, buf)
    tri = buf[:n].reshape(-1, 3, 2); keep = ~hole[tri[:, :, 1], tri[:, :, 0]].all(1); tri = tri[keep]
    deep = (t[tri[:, :, 1], tri[:, :, 0]] < -26).all(1); tri = tri[~deep]
    centre = tri.mean(1); ch = (np.clip(centre[:, 1] / (G - 1) * CHUNKS, 0, CHUNKS - 1).astype(int) * CHUNKS + np.clip(centre[:, 0] / (G - 1) * CHUNKS, 0, CHUNKS - 1).astype(int))
    blob = bytearray(); chunks = []
    for c in range(CHUNKS * CHUNKS):
        q = tri[ch == c]
        if not len(q): continue
        key = q[:, :, 1] * G + q[:, :, 0]; uniq, idx = np.unique(key, return_inverse=True); idx = idx.reshape(-1, 3)
        gy, gx = uniq // G, uniq % G; y = t[gy, gx]
        a = np.zeros((len(uniq), 4), np.uint16); a[:, 0] = gx; a[:, 1] = np.clip((y - LOW) / (HIGH - LOW) * 65535, 0, 65535); a[:, 2] = gy
        kind = np.uint32 if len(uniq) > 65535 else np.uint16; vo = len(blob); blob += a.tobytes(); io = len(blob); blob += idx.astype(kind).tobytes(); blob += b'\0' * (-len(blob) % 4)
        chunks.append(dict(vertices=len(uniq), vertexOffset=vo, indices=int(idx.size), indexOffset=io, wide=bool(kind is np.uint32), min=float(y.min()), max=float(y.max())))
    open(f'{out}/terrain.bin', 'wb').write(blob)
    H = cv2.resize(h.astype(np.float32), (1024, 1024), interpolation=cv2.INTER_AREA)
    np.clip((H - LOW) / (HIGH - LOW) * 65535, 0, 65535).astype('<u2').tofile(f'{out}/height.bin')
    q = lambda a: np.clip(a * 255 + .5, 0, 255).astype(np.uint8)
    Image.fromarray(q(M[..., :3])).save(f'{out}/masks.webp', quality=92, method=6)
    gz, gx = np.gradient(h, CELL); L = np.sqrt(gx * gx + gz * gz + 1)
    Image.fromarray(q(np.dstack([-gx / L * .5 + .5, -gz / L * .5 + .5, M[..., 3]]))).save(f'{out}/surface.webp', quality=95, method=6)
    json.dump(dict(size=SIZE, centre=[CX, CZ], step=STEP, low=LOW, high=HIGH, heightGrid=1024, chunks=chunks), open(f'{out}/terrain.json', 'w'), separators=(',', ':'))
    print('triangles', len(tri), 'vertices', sum(c['vertices'] for c in chunks), {f: os.path.getsize(f'{out}/{f}') // 1024 for f in os.listdir(out)})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
