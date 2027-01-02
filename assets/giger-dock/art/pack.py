"""Turns the rendered pictures into what the browser loads. usage: pack.py <render dir> <live dir> <out dir> [what...]
Light pictures are stored as (x / scale) ^ (1 / GAMMA); haze and mean scattering are already in them, the moving shafts are not."""
import json, math, os, sys
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from PIL import Image
import air
GAMMA, NEAR, FAR = 2.6, 6., 100.
LIGHTS = air.LIGHTS
VIEWS = {'wide': dict(eye=(0., -20., 4.2), fov=56., horizon=.56), 'tall': dict(eye=(3.5, -29., 4.2), fov=25., horizon=.60)}
TOP = {'sunL': 4., 'sunR': 4., 'key': 2.2, 'fill': 1.6, 'amber': 3.2}
rnd = np.random.default_rng(5)


def webp(path, a, q, lossless=False):
    Image.fromarray(a).save(path, 'WEBP', quality=q, method=6, lossless=lossless, exact=lossless)


def coded(x, scale):
    y = np.clip(x / scale, 0, 1) ** (1 / GAMMA) * 255
    return np.clip(y + rnd.random(y.shape, np.float32) - .5 + .5, 0, 255).astype(np.uint8)


def sky(w, h, D):
    """What shines through the openings: bright and misty near the horizon, calm above."""
    up = D[..., 2]; side = D[..., 0]
    g = .34 + .80 * np.exp(-((up - .10) / .22) ** 2); n = np.zeros((h, w), np.float32)
    for k, a in ((5, .5), (11, .3), (23, .2)):
        n += a * cv2.resize(rnd.random((k, k * 2), np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    s = np.zeros((h, w), np.float32)                               # run-down grime on the panes: fine across, long downwards
    for kx, ky, a in ((260, 9, .40), (620, 30, .35), (1100, 420, .25)):
        s += a * cv2.resize(rnd.random((ky, kx), np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    s = np.clip((s - .22) / .46, 0, 1); s = s * s * (3 - 2 * s)
    return (g * (.72 + .5 * n) * (.16 + .84 * s))[..., None].astype(np.float32)


def plate(src, out, kind, name, quality, size=None):
    v = VIEWS[kind]; air.FOV, air.HORIZON, air.TX = v['fov'], v['horizon'], math.tan(math.radians(v['fov'] / 2))
    ch = {k: air.rd(f'{src}/{kind}-{name}-{k}.exr') for k in LIGHTS}; h, w = ch['key'].shape[:2]; al = ch['key'][..., 3:]
    z = air.rd(f'{src}/{kind}-{name}-depth.exr')[..., 0] * 100
    if z.shape != (h, w):
        z = cv2.resize(z, (w, h), interpolation=cv2.INTER_NEAREST)
    # Where a pane meets the wall the render averages distance and empty sky: such a pixel takes the distance of its nearest
    # solid neighbour. Otherwise it claims to stand in front of the glider and punches a hole into it.
    A = al[..., 0]; solid = cv2.erode(np.where(A > .98, z, 1e9).astype(np.float32), np.ones((3, 3), np.uint8))
    z = np.where(A > .98, z, np.where(A > .5, np.where(solid < 1e9, solid, np.minimum(z / np.maximum(A, .5), FAR)), FAR))
    D = air.rays(w, h)
    s = 2 if w > 1600 else 1                                       # scattering is smooth: march a small picture
    sm = air.march(D[::s, ::s], z[::s, ::s].astype(np.float64), np.array(v['eye']), air.LAMPS, air.BETA, 40)
    T = np.exp(-air.BETA * .8 * np.minimum(z, 95.))[..., None]; HAZE = .38
    up = lambda a: cv2.resize(cv2.GaussianBlur(a, (0, 0), 1.2 if s > 1 else .8), (w, h), interpolation=cv2.INTER_LINEAR)[..., None]
    S = sky(w, h, D); tint = lambda c: np.array(c, np.float32)
    add = {'fill': up(sm[..., 1]) * tint(air.SCAT['fill'][0]) * air.SCAT['fill'][1], 'key': up(sm[..., 2]) * tint(air.SCAT['key'][0]) * air.SCAT['key'][1],
           'amber': up(sm[..., 3]) * tint(air.SCAT['amber'][0]) * air.SCAT['amber'][1]}
    shine = {'sunL': .16, 'sunR': .16, 'key': .08, 'fill': 1., 'amber': 0.}

    def one(k):
        c = (ch[k][..., :3] + (1 - al) * S * tint((.80, .92, 1.)) * shine[k]) * T * (1.6 if k == 'amber' else 1.) + HAZE * add.get(k, 0.)
        if size:
            c = cv2.resize(c, size, interpolation=cv2.INTER_AREA)
        webp(f'{out}/{kind}-{name}-{k}.webp', coded(c, TOP[k]), quality)
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(one, LIGHTS))
    if name != 'hall':
        return
    m = air.rd(f'{src}/{kind}-hall-mask.exr'); b = air.rd(f'{src}/{kind}-hall-bone.exr')[..., 0]; n = air.rd(f'{src}/{kind}-hall-normal.exr')[..., :3]
    w2, h2 = w // 2, h // 2; near = np.minimum(np.minimum(z[::2, ::2], z[1::2, ::2]), np.minimum(z[::2, 1::2], z[1::2, 1::2]))
    shut = cv2.morphologyEx(near.astype(np.float32), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)); near = np.where(shut > near * 1.25, shut, near)   # lone pixels are no walls
    d = np.clip(np.log(np.clip(near, NEAR, FAR) / NEAR) / math.log(FAR / NEAR), 0, 1)
    half = lambda a: cv2.resize(a, (w2, h2), interpolation=cv2.INTER_AREA)
    pulse, floor = half(m[..., 0]), half(m[..., 1])
    g = np.where(floor > .5, 255, np.round(pulse * 160)); webp(f'{out}/{kind}-data.webp', np.stack([np.round(d * 255), g, np.round(half(b) * 255)], -1).astype(np.uint8), 90, True)
    N = half(n * al) + (1 - half(al))[..., None] * .5; webp(f'{out}/{kind}-normal.webp', np.clip(N * 255, 0, 255).astype(np.uint8), 88)


def env(src, out):
    D = None
    for k in LIGHTS:
        c = air.rd(f'{src}/wide-env-{k}.exr'); h, w = c.shape[:2]
        v = (np.arange(h) + .5) / h; up = np.sin((.5 - v) * math.pi)[:, None, None]; s = (.30 + .6 * np.exp(-((up - .1) / .3) ** 2)) * np.array((.80, .92, 1.)) * {'sunL': .5, 'sunR': .5, 'key': .1, 'fill': 1., 'amber': 0}[k]
        webp(f'{out}/env-{k}.webp', coded((c[..., :3] + (1 - c[..., 3:]) * s).astype(np.float32), TOP[k]), 86)


def craft(live, out):
    d = np.load(f'{live}/bake.npz'); ao = np.load(f'{live}/ao.npz'); parts, blob, base = [], [], 0
    P = {n: np.load(f'{live}/m-{n}.npz') for n in ('shell', 'lens', 'belly', 'light', 'cabin')}
    allp = np.concatenate([p['p'] for p in P.values()]); lo, hi = allp.min(0), allp.max(0); peak = {l: float(np.percentile(np.concatenate([d[f'{n}-{l}'].max(1) for n in ('shell', 'belly', 'cabin')]), 99.7)) for l in LIGHTS}
    verts, index = [], []
    for n, p in P.items():
        k = len(p['p']); N = p['n'].astype(np.float64); N /= np.abs(N).sum(1, keepdims=True); o = N[:, :2].copy(); neg = N[:, 2] < 0; o[neg] = (1 - np.abs(N[neg][:, 1::-1])) * np.where(N[neg][:, :2] >= 0, 1, -1)
        v = np.zeros(k, dtype=[('p', '<u2', 3), ('ao', '<u2'), ('n', '<i2', 2), ('l', 'u1', 4), ('m', 'u1', 4)])
        v['p'] = np.round((p['p'] - lo) / (hi - lo) * 65535); v['n'] = np.round(np.clip(o, -1, 1) * 32767)
        if n in ('shell', 'belly', 'cabin'):
            L = np.stack([np.sqrt(np.clip(d[f'{n}-{l}'] @ np.array((.3, .5, .2)) / peak[l], 0, 1)) for l in LIGHTS], 1); v['l'] = np.round(L[:, :4] * 255); v['m'][:, 0] = np.round(L[:, 4] * 255); v['ao'] = np.round(np.clip(ao[n], 0, 1) * 65535)
        else:
            v['ao'] = 65535
        t = p['t'].reshape(-1); parts.append(dict(name=n, base=base, points=k, first=sum(len(i) for i in index), count=len(t))); base += k; verts.append(v); index.append(t.astype('<u2'))
        assert k < 65536
    vb = np.concatenate(verts).tobytes(); ib = np.concatenate(index).tobytes(); open(f'{out}/craft.bin', 'wb').write(vb + ib)
    return dict(stride=verts[0].dtype.itemsize, vertexBytes=len(vb), lo=lo.tolist(), hi=hi.tolist(), parts=parts, peak=peak, rest=d['matrix'].T.round(6).reshape(-1).tolist())


if __name__ == '__main__':
    src, live, out = sys.argv[1:4]; what = sys.argv[4:] or ['wide', 'tall', 'mirror', 'env', 'craft']; f = f'{out}/scene.json'
    J = json.load(open(f)) if os.path.exists(f) else {}
    J.update(gamma=GAMMA, near=NEAR, far=FAR, top=TOP)
    J['views'] = {k: dict(eye=v['eye'], tan=math.tan(math.radians(v['fov'] / 2)), horizon=v['horizon'], aspect=16 / 9 if k == 'wide' else 9 / 20) for k, v in VIEWS.items()}
    if 'wide' in what: plate(src, out, 'wide', 'hall', 86)
    if 'tall' in what: plate(src, out, 'tall', 'hall', 84)
    if 'mirror' in what: plate(src, out, 'wide', 'mirror', 78); plate(src, out, 'tall', 'mirror', 78)
    if 'env' in what: env(src, out)
    if 'craft' in what: J['craft'] = craft(live, out)
    json.dump(J, open(f, 'w', newline='\n'), separators=(',', ':')); print('packed', what)
