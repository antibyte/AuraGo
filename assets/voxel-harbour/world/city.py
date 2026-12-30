"""The harbour city itself: terraced hill, gorge, crag, streets, plants."""
import sys
import time
import numpy as np
T0 = time.time()


def tick(what):
    print(f'{time.time() - T0:6.1f} s  {what}', flush=True)


from vox import P, Grid, noise, fbm, save, hash3
import parts as B

rng = np.random.default_rng(1927)
NX, NY, NZ, OX, OY = 690, 470, 290, -320, 0
g = Grid(NX, NY, NZ, OX, OY, -6)
X, Y = np.meshgrid(np.arange(NX) + OX, np.arange(NY) + OY, indexing='ij')

# ---- the hill as terraces -----------------------------------------------------------------------------------------
QUAY, STEP, LEVELS, TOP = 6, 18, 7, 132


def blocks(cell, seed):
    """Random value per irregular rock column."""
    wx = (noise((NX, NY), cell * 1.7, rng) - .5) * cell * 1.1; wy = (noise((NX, NY), cell * 1.7, rng) - .5) * cell * 1.1
    u, v = ((X + wx) // cell).astype(int), ((Y + wy) // cell).astype(int)
    return hash3(u + 512, v + 512, np.full_like(u, seed))


warp = (fbm((NX, NY), 90, rng, 2) - .5)
cx, cy = 36, 372
dx = X - cx
rx = np.where(dx < 0, 222, 134)
r = ((np.abs(dx) / rx) ** 3.0 + (np.maximum(cy - Y, 0) / 274.) ** 3.0 + (np.maximum(Y - cy, 0) / 230.) ** 3) ** (1 / 3.) + warp * .13
r += np.clip((-dx - 60) / 400., 0, .1)                          # the left shoulder steps down earlier
land = r < 1.0
s_ = (1 - r) * 274
lev = np.where(s_ < 46, 0, np.floor((s_ - 46) / 26) + 1)
lev = np.clip(lev, 0, LEVELS)
H = np.where(land, np.minimum(QUAY + lev * STEP, TOP), 0).astype(int)
gorge = (X > 160) & (X < 214)
fallx = 172
bl, bs = blocks(12, 3), blocks(6, 5)
back = Y > 316 + (bl - .5) * 26 + (bs - .5) * 8
GH = np.where(back, 118 + np.round((bl - .5) * 22) + (Y > 352) * 14 + (Y > 392) * 14, 0)
H = np.where(gorge, np.where(back, GH, 0), H).astype(int)
# the crag with the lighthouse: ledges and broken columns
q = ((np.abs(X - 280) / 84.) ** 3 + (np.abs(Y - 236) / 104.) ** 3) ** (1 / 3.) + (fbm((NX, NY), 60, rng, 2) - .5) * .16 + (bl - .5) * .13 + (bs - .5) * .07
CH = np.select([q < .70, q < .80, q < .90, q < .985, q < 1.05], [84 + np.round((bl - .5) * 6), 62 + np.round(bl * 16), 36 + np.round(bl * 18), 14 + np.round(bl * 14), 2 + np.round(bs * 6)], 0)
plat = (np.abs(X - 250) < 32) & (np.abs(Y - 200) < 25)
CH = np.where(plat & (q < .9), 84, CH)
crag = X >= 200
H = np.where(crag, np.maximum(CH, np.where(gorge & back, H, 0)), H).astype(int)
wall = (X >= 206) & (Y > 330 + (bl - .5) * 30 + (bs - .5) * 8)
WH = 92 + np.round((bl - .5) * 26) + (Y > 362) * 16 + (Y > 398) * 16 - np.clip((X - 250) * .22, 0, 40)
H = np.where(wall, np.maximum(H, WH), H).astype(int)
rock2 = gorge | crag

Z = np.arange(NZ)[None, None, :] - 6
g.v[:] = np.where((Z < H[:, :, None]) & (H[:, :, None] > 0), P['rockM'], 0)
sub = (slice(150 - OX, NX), slice(80, NY), slice(0, 180))       # rock: strata, joints between the columns, small losses
S = g.v[sub]
n1 = fbm(S.shape, (14, 14, 22), rng, 2)
strata = noise((S.shape[2],), 5, rng)[None, None, :]
tone = n1 * .5 + strata * .28 + bl[sub[0], sub[1]][:, :, None] * .22
S[(S > 0) & (tone > .54)] = P['rockL']; S[(S > 0) & (tone < .43)] = P['rockD']
xx, yy = X[sub[0], sub[1]], Y[sub[0], sub[1]]
flatkeep = ((np.abs(xx - 250) < 32) & (np.abs(yy - 200) < 25))[:, :, None]
air = S == 0
near = np.zeros_like(air)
for ax in (0, 1):
    for k in (1, 2, 3):
        near |= np.roll(air, k, ax) | np.roll(air, -k, ax)
S[near & ~air & ~flatkeep & (n1 < .40)] = 0
del n1, tone, air, near

# terrace fronts as masonry, tops paved
city = land & ~rock2
zz = np.arange(NZ) - 6
nb = np.minimum.reduce([np.roll(H, 1, 1), np.roll(H, 1, 0), np.roll(H, -1, 0)])
lo = np.maximum(nb, 0)
cz = slice(6, 6 + TOP + 1)
zc = zz[cz][None, None, :]
row = zc // 4
off = (row % 2) * 4
joint = ((X[:, :, None] + Y[:, :, None] + off) % 9 == 0) | (zc % 4 == 0)
pick = (((X + Y)[:, :, None] + off) // 9 * 31 + row * 17) % 5
wallc = np.where(joint, P['stoneM'], np.where(pick < 3, P['stoneL'], P['sand'])).astype(np.uint8)
face = city[:, :, None] & (zc >= lo[:, :, None]) & (zc < H[:, :, None])
V = g.v[:, :, cz]; V[face] = wallc[face]
ii, jj = np.nonzero(city)
g.v[ii, jj, H[ii, jj] + 5] = np.where((ii + jj) % 6 > 0, P['pave'], P['pave2'])
del wallc, face, joint, pick
tick('terrain')

occ = np.zeros((NX, NY), bool)                                 # True: nothing else may stand here
occ |= ~land & ~crag


def mark(x, y, w, d, pad=0):
    occ[max(0, int(x) - pad - OX):int(x) + w + pad - OX, max(0, int(y) - pad - OY):int(y) + d + pad - OY] = True


def free(x, y, w, d):
    s = occ[int(x) - OX:int(x) + w - OX, int(y) - OY:int(y) + d - OY]
    return s.size == w * d and not s.any()


def level(x, y):
    return int(H[int(x) - OX, int(y) - OY])


# ---- landmarks ----------------------------------------------------------------------------------------------------
CX, CYF = 40, 318
g.clear(CX - 60, CYF - 30, TOP, 120, 120, 170)
B.cathedral(g, rng, CX, CYF, TOP + 6)
mark(CX - 54, CYF - 18, 108, 110)
zc_ = level(-46, 296); B.campanile(g, rng, -46, 304, zc_, 216 - zc_); mark(-56, 294, 20, 22)
B.palace(g, rng, -150, 246, level(-128, 262)); mark(-153, 238, 58, 40)

# grand stairway from the quay to the cathedral
sx = 32
for yi in range(80, CYF - 16):
    lv = level(sx + 8, yi)
    ahead = level(sx + 8, min(yi + 22, CYF - 17))
    f = [level(sx + 8, min(yi + q, CYF - 17)) for q in range(0, 23)]
    first = next((q for q, a in enumerate(f) if a > lv), None)
    zt = lv + (0 if first is None else max(0, (18 - first)) if ahead > lv else 0)
    if first is not None and f[first] - lv > 18:
        zt = lv + max(0, int((f[first] - lv) * (1 - first / 22)))
    g.box(sx, yi, lv, 17, 1, zt - lv, 'stoneL')
    g.box(sx - 1, yi, lv, 1, 1, zt - lv + 3, 'trim'); g.box(sx + 17, yi, lv, 1, 1, zt - lv + 3, 'trim')
    if yi % 2 == 0:
        g.box(sx, yi, zt - 1 if zt > lv else lv - 1, 17, 1, 1, 'trim')
mark(sx - 2, 80, 21, CYF - 16 - 80)

lamp_at = []
beam = B.lighthouse(g, rng, 252, 196, 84)
mark(226, 176, 50, 48)
road = 84
B.bridge(g, rng, 132, 226, 202, road, 14, 2); mark(128, 198, 100, 24)
g.box(112, 200, 24, 26, 30, road - 30, 'stoneL'); mark(110, 196, 26, 30)

# ---- waterfall ----------------------------------------------------------------------------------------------------
fw = 24
for i in range(fw):
    x = fallx + i
    col = H[x - OX]
    ys = np.nonzero(col > 60)[0]
    if not len(ys):
        continue
    y = max(int(ys[0]) + 2, 312)
    top = 120
    g.clear(x, y - 16, 0, 1, 40, 176)
    g.box(x, y + 12, 0, 1, 28, top, 'rockD')
    wob = int(2 * np.sin(i * .9) + 1.5 * np.sin(i * 2.3))
    for k in range(top):
        ledge = 0 if k > 84 else (5 if k > 38 else 11)
        g.box(x, y + 6 - ledge + (wob if k % 40 < 3 else wob // 2), k, 1, 3, 1, 'fall')
        g.box(x, y + 9 - ledge + wob // 2, k, 1, 12, 1, 'rockD')
    g.box(x, y + 4, top, 1, 60, 2, 'fall')
mark(fallx - 4, 286, fw + 8, 130)

# ---- the quay -----------------------------------------------------------------------------------------------------
front = np.full(NX, 9999)
for i in range(NX):
    j = np.nonzero(city[i])[0]
    if len(j):
        front[i] = j[0]
for i in range(NX):                                             # edge stones
    if front[i] < 9999:
        g.box(i + OX, front[i], QUAY - 1, 1, 2, 2, 'trim')
        if (i % 17) == 0 and i + OX < 150:
            g.box(i + OX, front[i] + 1, QUAY + 1, 2, 2, 3, 'iron')


def jetty(x, y0, ln):
    g.box(x, y0 - ln, 3, 9, ln + 6, 2, 'woodL')
    for j in range(0, ln, 2):
        g.box(x, y0 - ln + j, 4, 9, 1, 1, 'wood')
    for j in range(0, ln + 1, 11):
        for q in (0, 8):
            g.box(x + q, y0 - ln + j, -5, 1, 1, 13, 'woodD')
    B.lantern(g, x + 1, y0 - ln + 2, 5, 8)
    g.box(x + 5, y0 - ln + 9, 5, 4, 4, 4, 'woodL'); g.box(x + 5, y0 - ln + 15, 5, 3, 3, 3, 'wood')


for jx, ln in ((-112, 36), (-22, 42), (92, 36)):
    jetty(jx, int(front[jx - OX]), ln)


for i in range(96):                                             # mole
    x = -306 + i
    y = int(212 - 26 * np.sin(i / 96 * 2.2))
    g.box(x, y, -6, 1, 13, 14, 'stoneM'); g.box(x, y, 7, 1, 13, 2, 'stoneL')
    if i % 7 < 3:
        g.box(x, y - 1 - i % 2, -6, 2, 2, 7 + i % 5, 'rockM')
    if i % 2 == 0:
        g.box(x, y, 9, 1, 1, 3, 'trim')
    g.set(x, y, 12, 'trim')
B.turret(g, -298, 212, 8, 6, 34, lit='lamp', cap=1.2, ribs=6)
for x, y in ((-262, 196), (-236, 192)):
    B.lantern(g, x, y + 4, 9, 8)
for _ in range(46):
    x, y = int(rng.integers(-250, 260)), int(rng.integers(40, 190))
    if land[x - OX, y] or crag[x - OX, y] and CH[x - OX, y] > 0 or -60 < x < 120 and y < 110:
        continue
    near_land = land[max(0, x - OX - 26):x - OX + 26, y:min(NY, y + 34)].any() or x > 150
    if near_land:
        q = float(rng.uniform(2, 5.5)); m, n_ = B.ellipsoid(q * 1.3, q, q * .8, rng, .5, 2.5)
        g.stamp((m * P[str(rng.choice(['rockM', 'rockL', 'rockD']))]).astype(np.uint8), x - n_[0], y - n_[1], -n_[2] + 1)


def boat(x, y, ln, col, sail=False):
    w = max(3, ln // 4)
    for i in range(ln):
        t = abs(i / (ln - 1) * 2 - 1)
        ww = max(1, round(w * (1 - t ** 3)))
        up = 1 if t > .75 else 0
        g.box(x + i, y - ww, 0, 1, 2 * ww + 1, 3 + up, col)
        g.clear(x + i, y - ww + 1, 2, 1, max(2 * ww - 1, 0), 3)
        g.box(x + i, y - ww, 3 + up, 1, 1, 1, 'trim'); g.box(x + i, y + ww, 3 + up, 1, 1, 1, 'trim')
    g.box(x + ln // 3, y - w + 1, 2, 2, 2 * w - 1, 1, 'woodL'); g.box(x + 2 * ln // 3, y - w + 1, 2, 2, 2 * w - 1, 1, 'woodL')
    if sail:
        m = x + ln // 2
        g.box(m, y, 2, 1, 1, ln + 4, 'wood')
        for k in range(ln - 2):
            for i in range(int((ln - 2 - k) * .55)):
                g.set(m + 1 + i, y, 6 + k, 'sail' if (k // 5) % 2 else 'awnW')


for bx, by, ln, c, s in ((-96, 82, 17, 'awnR', False), (-6, 68, 19, 'hull', True), (108, 74, 16, 'shutB', False),
                         (62, 60, 15, 'awnT', False), (-146, 104, 18, 'white', True), (-54, 74, 14, 'ochre', False), (134, 96, 15, 'awnR', True)):
    boat(bx, min(by, int(front[bx - OX]) - 10), ln, c, s)

# ---- houses along the terraces ------------------------------------------------------------------------------------
count = 0
for lv in range(0, LEVELS):
    zt = QUAY + lv * STEP
    here = city & (H == zt)
    for turn in range(3):
        x = -262 + int(rng.integers(0, 5))
        while x < 160:
            done = False
            for w in ([int(rng.integers(24, 34)), 20, 15, 12] if lv == 0 else [int(rng.integers(17, 28)), 16, 13, 11]):
                xs = np.arange(x, x + w) - OX
                if xs[-1] >= NX:
                    continue
                lo, hi = [], []
                for i in xs:
                    c = np.nonzero(here[i] & ~occ[i])[0]
                    if len(c) < 7:
                        break
                    gap = np.nonzero(np.diff(c) > 1)[0]
                    lo.append(int(c[0])); hi.append(int(c[gap[0]] if len(gap) else c[-1]))
                if len(lo) < w or max(lo) - min(lo) > (10 if turn == 0 else 24):
                    continue
                y0 = max(lo) + ((14 if lv == 0 else 5) if turn == 0 else 3)
                d = int(np.clip(min(hi) - y0 + 6, 0, 20))
                if d < 11 or not free(x - 1, y0, w + 2, max(min(hi) - y0, 4)):
                    continue
                fl = int(rng.choice([1, 2, 3], p=[.14, .56, .30])) if lv else int(rng.choice([2, 3], p=[.6, .4]))
                B.house(g, rng, x, y0, zt, w, d, fl, shop=(lv == 0 and w > 16) or rng.random() < .08, lamps=True)
                mark(x, y0 - 2, w, d + 2)
                count += 1; done = True
                x += w + int(rng.choice([1, 2, 3, 6, 10], p=[.28, .26, .2, .16, .1]))
                break
            if not done:
                x += 3
tick(f'houses {count}')

# a hamlet around the lighthouse, on the ledges of the crag
for x, y, w, d, fl in ((286, 178, 20, 15, 2), (311, 190, 17, 14, 1), (268, 232, 20, 15, 2), (294, 224, 19, 15, 2), (322, 214, 16, 13, 2), (216, 232, 16, 14, 2),
                       (228, 148, 17, 14, 2), (252, 140, 21, 15, 2), (281, 143, 18, 14, 2), (307, 156, 17, 14, 1), (240, 262, 20, 14, 3), (286, 262, 22, 14, 3)):
    f = CH[x - OX:x + w - OX, y - OY:y + d - OY]; zt = int(np.median(f))
    if zt < 12:
        print('no ground', x, y); continue
    g.box(x - 1, y - 2, max(zt - 26, 0), w + 2, d + 3, zt - max(zt - 26, 0), 'stoneL'); g.clear(x - 2, y - 5, zt, w + 4, d + 6, 60)
    B.house(g, rng, x, y, zt, w, d, fl, lamps=True); mark(x - 1, y - 4, w + 2, d + 5)
# street lanterns
for lv in range(0, LEVELS):
    zt = QUAY + lv * STEP
    for x in range(-190, 160, 27):
        x2 = x + int(rng.integers(-5, 6))
        c = np.nonzero(city[x2 - OX] & (H[x2 - OX] == zt))[0]
        if len(c) > 5 and not occ[x2 - OX - 1:x2 - OX + 2, c[0] + 1:c[0] + 4].any():
            B.lantern(g, x2, int(c[0]) + 2, zt, 9); mark(x2 - 1, int(c[0]) + 1, 3, 3)
# balustrades on terrace edges
for i in range(NX):
    for j in np.nonzero(city[i, 1:] & (H[i, 1:] > H[i, :-1] + 9))[0] + 1:
        x, y, z = i + OX, j, H[i, j]
        if occ[i, j] or H[i, j] <= QUAY:
            continue
        if x % 2 == 0:
            g.box(x, y, z, 1, 1, 3, 'trim')
        g.set(x, y, z + 3, 'trim')

# ---- plants -------------------------------------------------------------------------------------------------------
def spot(x, y):
    i, j = int(x) - OX, int(y) - OY
    return 2 < i < NX - 3 and 2 < j < NY - 3 and not occ[i - 2:i + 3, j - 2:j + 3].any() and H[i, j] > 3


def ground(x, y):
    i, j = int(x) - OX, int(y) - OY
    col = np.nonzero(g.v[i, j])[0]
    return int(col[-1]) - 5 if len(col) else 0


n = {'cyp': 0, 'blo': 0, 'leaf': 0, 'pine': 0}
for _ in range(9000):
    x, y = int(rng.integers(-262, 366)), int(rng.integers(80, 500))
    if not spot(x, y):
        continue
    onrock = rock2[x - OX, y]
    z = ground(x, y) if onrock else level(x, y)
    if z < 8 and onrock:
        continue
    u = rng.random()
    if y > 420 and rng.random() < .6:
        continue
    if onrock and rng.random() < .62:
        continue
    if u < (.2 if y > 140 else .05):
        B.cypress(g, rng, x, y, z, int(rng.integers(20, 40))); mark(x - 3, y - 3, 7, 7); n['cyp'] += 1
    elif u < .27:
        s = int(rng.integers(11, 17)); B.tree(g, rng, x, y, z, s, 'blossom'); mark(x - 7, y - 6, 15, 13); n['blo'] += 1
    elif u < .34:
        s = int(rng.integers(8, 13)); B.tree(g, rng, x, y, z, s, 'olive' if rng.random() < .4 else 'leaf'); mark(x - 5, y - 5, 11, 11); n['leaf'] += 1
    elif u < .37 and onrock:
        B.tree(g, rng, x, y, z, int(rng.integers(14, 22)), 'pine'); mark(x - 7, y - 7, 15, 15); n['pine'] += 1
    else:
        B.bush(g, rng, x, y, z, float(rng.uniform(2.2, 5.2)), rng.choice([['leafC', 'leafA', 'leafB'], ['leafA', 'bouA', 'bouA'], ['leafC', 'leafB', 'flowW'], ['leafC', 'leafA', 'grassB']]))
        mark(x - 2, y - 2, 5, 5)
tick(str(n))
# three large blossom trees as anchors of the picture
for x, y, s in ((-98, 196, 22), (112, 172, 21), (-176, 236, 18), (282, 166, 18), (206, 356, 20)):
    B.tree(g, rng, x, y, ground(x, y) if rock2[x - OX, y] else level(x, y), s, 'blossom')

# hanging plants on terrace walls
for i in range(2, NX - 2):
    for j in np.nonzero(city[i, 1:] & (H[i, 1:] > H[i, :-1] + 9))[0] + 1:
        v = noise_line = hash3(np.array([i // 13]), np.array([j // 9]), np.array([3]))[0]
        if v < .34 and rng.random() < .8:
            B.vines(g, rng, i + OX, j - 1, int(H[i, j]) + 1, 1, 'f', drop=15, flower='bouA' if v < .13 else None)

tick('vines')
# grass and moss on every free rock top, loose tufts on paving edges
top = np.zeros_like(g.v, bool); top[:, :, :-1] = (g.v[:, :, :-1] > 0) & (g.v[:, :, 1:] == 0)
rk = np.isin(g.v, [P['rockL'], P['rockM'], P['rockD']])
patch = noise((NX, NY), 17, rng)[:, :, None]
rr = hash3(*[a.astype(np.int32) for a in np.nonzero(top & rk)])
idx = np.argwhere(top & rk); pt = patch[idx[:, 0], idx[:, 1], 0]
sel = idx[(rr < .25 + pt * 1.1) & (idx[:, 2] > 9)]
c = np.where(hash3(sel[:, 0], sel[:, 1], sel[:, 2], 5) < .5, P['grassA'], P['moss'])
g.v[sel[:, 0], sel[:, 1], sel[:, 2]] = c
tuft = sel[hash3(sel[:, 0], sel[:, 1], sel[:, 2], 9) < .22]
g.v[tuft[:, 0], tuft[:, 1], np.minimum(tuft[:, 2] + 1, NZ - 1)] = P['grassB']
# vines over the cliffs
edge = sel[hash3(sel[:, 0], sel[:, 1], sel[:, 2], 21) < .05]
for i, j, k in edge:
    for s in (-1,):
        if 0 < j and g.v[i, j - 1, k] == 0:
            for q in range(int(rng.uniform(2, 20))):
                if k - q > 6 and g.v[i, j - 1, k - q] == 0 and rng.random() < .88:
                    g.v[i, j - 1, k - q] = P['leafA'] if rng.random() < .6 else P['leafB']

g.v[:, :, :5] = np.where(g.v[:, :, :5] > 0, g.v[:, :, :5], 0)
tick('moss')
out = sys.argv[1] if len(sys.argv) > 1 else 'work/city.npz'
print('faces', save(out, [g]), 'beam', beam)

tick('saved')
