"""Distance: two mountain ranges, sea stacks with temples, an aqueduct. One cell is 4 units."""
import sys
import numpy as np
from vox import P, Grid, noise, fbm, save, hash3
import parts as B
rng = np.random.default_rng(88)
SC = 4
NX, NY, NZ = 1000, 620, 170
OX, OY = -560, 200                                             # cells; world = cell * 4
g = Grid(NX, NY, NZ, OX, OY, 0)
X, Y = np.meshgrid(np.arange(NX) + OX, np.arange(NY) + OY, indexing='ij')


def peaks(items, warp):
    h = np.zeros((NX, NY))
    for x, y, r, top, p in items:
        d = np.hypot((X - x) + warp[0], ((Y - y) + warp[1]) * 1.15) / r
        h = np.maximum(h, top * np.clip(1 - d, 0, 1) ** p)
    return h


w = [(fbm((NX, NY), 60, rng, 4) - .5) * 70 for _ in range(2)]
ridge = (1 - np.abs(fbm((NX, NY), 40, rng, 4) * 2 - 1)) ** 1.6
H = peaks([(250, 640, 150, 142, .95), (130, 700, 170, 128, 1.0), (350, 690, 170, 150, .95), (330, 560, 90, 66, .85), (-30, 740, 170, 100, 1.05),
           (-210, 750, 210, 118, 1.05), (-400, 740, 190, 104, 1.0), (180, 570, 80, 44, .85), (60, 600, 70, 30, .9), (-120, 640, 70, 34, .9), (-470, 640, 120, 60, .9)], w)
H = H * (.52 + .62 * ridge)
sea = [(-140, 330, 24, 52), (-166, 356, 15, 30), (-268, 384, 30, 66), (-300, 372, 14, 26), (-96, 410, 20, 34), (-236, 300, 11, 17), (-352, 330, 26, 44)]
bl = hash3((X + w[0] * .06).astype(int) // 5 + 900, (Y + w[1] * .06).astype(int) // 5 + 900, np.full_like(X, 2))
for x, y, r, top in sea:                                        # stacks: steep, flat topped
    d = np.hypot(X - x + w[0] * .08, Y - y + w[1] * .08) / r + (bl - .5) * .34
    H = np.maximum(H, np.select([d < .62, d < .8, d < .95, d < 1.05], [top + np.round(bl * 5), top * .7, top * .36, 3], 0))
H = np.round(np.where(H < 2, 0, H + (bl - .5) * 3)).astype(int).clip(0, NZ - 30)
Z = np.arange(NZ)[None, None, :]
g.v[:] = np.where(Z < H[:, :, None], P['rockM'], 0)
st = noise((NZ,), 4, rng)[None, None, :]
n = fbm((NX // 2, NY // 2, NZ // 2), 12, rng, 2).repeat(2, 0).repeat(2, 1).repeat(2, 2)
t = n * .6 + st * .25 + bl[:, :, None] * .15
s = g.v > 0
g.v[s & (t > .53)] = P['rockL']; g.v[s & (t < .43)] = P['rockD']
gx, gy = np.gradient(H.astype(float)); slope = np.hypot(gx, gy)
ii, jj = np.nonzero(H > 3)
h = H[ii, jj]; sl = slope[ii, jj]; r = rng.random(len(ii)); green = (sl < 1.5 + r * 1.1) & (h < 58 + r * 34)
c = np.where(r < .4, P['leafC'], np.where(r < .75, P['cypB'], P['leafA']))
g.v[ii[green], jj[green], h[green]] = c[green]
g.v[ii[green], jj[green], h[green] - 1] = c[green]
bump = green & (r > .62)
g.v[ii[bump], jj[bump], h[bump] + 1] = P['cypA']
snow = (h > 78 + r * 16) & (sl < 3.2)
g.v[ii[snow], jj[snow], h[snow] - 1] = P['snow']
for x, y, r_, top in sea:                                       # little temples, trees and falls on the stacks
    for _ in range(int(r_ * 1.2)):
        px, py = int(x + rng.normal() * r_ * .33), int(y + rng.normal() * r_ * .33)
        z = H[px - OX, py - OY]
        if z > top * .6:
            (B.cypress(g, rng, px, py, z, int(rng.integers(5, 11))) if rng.random() < .5 else B.bush(g, rng, px, py, z + 1, float(rng.uniform(2, 3.6)), ['blosC', 'blosA', 'blosB'] if rng.random() < .3 else ['leafC', 'leafA', 'leafB']))
for x, y, r_, top in sea[:3] + sea[6:]:
    z = int(H[x - 6 - OX:x + 6 - OX, y - 6 - OY:y + 6 - OY].max())
    B.cyl(g, x, y, z - 4, 6, 5, 'trim')
    for a in range(8):
        g.box(round(x + np.cos(a * np.pi / 4) * 4.4), round(y + np.sin(a * np.pi / 4) * 4.4), z + 1, 1, 1, 6, 'white')
    B.cyl(g, x, y, z + 1, 2, 5, 'lamp'); B.cyl(g, x, y, z + 7, 6, 1, 'gold'); q = B.dome(g, x, y, z + 8, 5.4, 1.0, 0); g.box(x, y, q, 1, 1, 3, 'gold')
B.bridge(g, rng, 206, 300, 548, 40, 5, 6)                       # aqueduct between two ridges
for _ in range(26):                                             # white villages on the lower slopes
    px, py = int(rng.integers(-160, 420)), int(rng.integers(520, 640))
    z = int(H[px - OX, py - OY])
    if 6 < z < 60 and slope[px - OX, py - OY] < 3.5:
        for _k in range(5):
            a, b = px + int(rng.integers(-10, 11)), py + int(rng.integers(-5, 6)); zz = int(H[min(max(a - OX, 0), NX - 6), min(max(b - OY, 0), NY - 6)])
            g.box(a, b, zz - 3, 4, 4, 7, 'white'); g.box(a - 1, b - 1, zz + 4, 6, 6, 1, 'terraA'); g.box(a, b, zz + 5, 4, 4, 1, 'terraB'); g.set(a + 1, b - 0, zz + 1, 'glassA')
print('faces', save(sys.argv[1] if len(sys.argv) > 1 else 'work/far.npz', [g], SC))
