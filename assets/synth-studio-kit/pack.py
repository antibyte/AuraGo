"""python pack.py <finish>  -> ui/img/synth-studio/<finish>/*.webp
Reads the raw renders from $KIT_WORK/raw/<look>/ and writes the knob frame data to $KIT_WORK/<finish>.json."""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
FINISHES = {'graphite': 'a', 'walnut': 'b', 'silver': 'c'}
LOOK = FINISHES.get(sys.argv[1], sys.argv[1])
FINISH = {v: k for k, v in FINISHES.items()}[LOOK]
WORK = os.environ.get('KIT_WORK') or os.path.join(tempfile.gettempdir(), 'synth-studio-kit')
RAW = os.path.join(WORK, 'raw', LOOK)
OUT = os.environ.get('KIT_OUT') or os.path.join(HERE, '..', '..', 'ui', 'img', 'synth-studio', FINISH)
os.makedirs(OUT, exist_ok=True)

exec(open(os.path.join(HERE, 'spec.py')).read())


def load(name):
    p = os.path.join(RAW, name + '.png')
    return Image.open(p).convert('RGBA') if os.path.exists(p) else None


def to_f(im):
    return np.asarray(im).astype(np.float32) / 255


def shadow_layer(name, gain=1.0, cap=0.55, blur=1.0, pad_fade=True):
    sh = load(name + '_sh')
    if sh is None:
        return None
    a = sh.getchannel('A').filter(ImageFilter.GaussianBlur(blur * sh.width / 100))
    s = np.asarray(a).astype(np.float32) / 255
    s = np.clip((s - 0.015) * gain, 0, None)
    s = cap * (1 - np.exp(-s / cap))           # soft limit
    if pad_fade:
        h, w = s.shape
        if name.startswith('knob'):
            xx = (np.arange(w) + 0.5) / w * 2 - 1
            yy = (np.arange(h) + 0.5) / h * 2 - 1
            r = np.sqrt(xx[None, :] ** 2 + yy[:, None] ** 2)
            f = np.clip((0.995 - r) / 0.27, 0, 1)
            return s * f * f * (3 - 2 * f)
        # smooth fade that reaches zero before the border; wide where the sprite keeps a wide margin
        m = max(2, int(min(w, h) * (0.16 if name.startswith('fader') else 0.07)))
        rx = np.clip((np.minimum(np.arange(w), np.arange(w)[::-1]) - 3) / m, 0, 1)
        ry = np.clip((np.minimum(np.arange(h), np.arange(h)[::-1]) - 3) / m, 0, 1)
        f = np.outer(ry, rx)
        s = s * f * f * (3 - 2 * f)
    return s


def compose(obj, s):
    """object over a black shadow of alpha s"""
    o = to_f(obj)
    if s is None:
        return obj
    oa = o[..., 3]
    a = oa + s * (1 - oa)
    rgb = o[..., :3] * oa[..., None] / np.maximum(a, 1e-5)[..., None]
    out = np.dstack([rgb, a])
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def down(im, w, h, sharpen=True):
    r = im.resize((w * 2, h * 2), Image.LANCZOS)
    if sharpen:
        rgb = r.convert('RGB').filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=1))
        rgb.putalpha(r.getchannel('A'))
        r = rgb
    return r


def save(im, name, q=90):
    path = os.path.join(OUT, name + '.webp')
    im.save(path, 'WEBP', quality=q, alpha_quality=96, method=6, exact=False)
    return os.path.getsize(path)


# ---------------------------------------------------------------- pointer
def pointer(name):
    cw = CANVAS[name][0]
    R = BODY[name] / 2
    r0, r1 = POINTER[LOOK][name][:2]
    wid = POINTER[LOOK][name][2]
    k = 16
    W = cw * k
    c = W / 2
    col = {'a': (217, 255, 246), 'b': (255, 246, 222), 'c': (250, 251, 252)}[LOOK]
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    def capsule(w, fill, grow=0.0):
        half = w / 2 * k
        x0, x1 = c - half, c + half
        y0, y1 = c - (r1 * R + grow) * k, c - (r0 * R - grow) * k
        d.rounded_rectangle([x0, y0, x1, y1], radius=half, fill=fill)

    capsule(wid + 1.2, (0, 0, 0, 170), 0.6)        # machined groove around the inlay
    capsule(wid, col + (255,))
    capsule(wid * 0.45, tuple(min(255, v + 14) for v in col) + (255,), -wid * 0.25)
    return im.resize((cw * 2, cw * 2), Image.LANCZOS)


def lit_glow(img, rect_css, colour, amount=0.55, radius=3.5, corner=12):
    """soft accent halo around a lit part; rect in CSS px of the canvas"""
    w, h = img.size
    m = Image.new('L', (w, h), 0)
    x0, y0, x1, y1 = [v * 2 for v in rect_css]
    ImageDraw.Draw(m).rounded_rectangle([x0, y0, x1, y1], radius=corner, fill=255)
    halo = np.asarray(m.filter(ImageFilter.GaussianBlur(radius * 2))).astype(np.float32) / 255
    inner = np.asarray(m).astype(np.float32) / 255
    halo = halo * (1 - inner) * amount
    o = to_f(img)
    oa = o[..., 3]
    # light adds onto the dark seat and spills over the surroundings
    col = np.array(colour, np.float32) / 255
    rgb = o[..., :3] * oa[..., None] * (1 - halo[..., None]) + col * halo[..., None]
    a = halo + oa * (1 - halo)
    rgb = rgb / np.maximum(a, 1e-5)[..., None]
    return Image.fromarray((np.clip(np.dstack([rgb, a]), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


# ---------------------------------------------------------------- finishing on top of the render
def rr_mask(size, box, r, k=4):
    """anti-aliased rounded rect, box in CSS px of the canvas, 2x output"""
    w, h = size
    m = Image.new('L', (w * k, h * k), 0)
    ImageDraw.Draw(m).rounded_rectangle([v * 2 * k for v in box], radius=r * 2 * k, fill=255)
    return np.asarray(m.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255


def paint(img, mask, colour, alpha):
    """blend colour over the sprite inside mask, keeping the sprite's alpha"""
    o = to_f(img).copy()
    a = np.clip(mask * alpha, 0, 1)[..., None]
    o[..., :3] = o[..., :3] * (1 - a) + np.array(colour, np.float32) / 255 * a
    return Image.fromarray((np.clip(o, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def vramp(size, y0, y1, a0, a1):
    """vertical ramp in CSS px: a0 at y0 -> a1 at y1, clamped"""
    w, h = size
    y = (np.arange(h) + 0.5) / 2
    t = np.clip((y - y0) / (y1 - y0), 0, 1)
    return np.repeat((a0 + (a1 - a0) * t)[:, None], w, axis=1).astype(np.float32)


def finish_key(im, state):
    # top face of the cap in canvas CSS px (80 x 52, centre 40/26)
    dy = {'up': 1.0, 'down': -0.2, 'lit': 1.0}[state]
    top = 26 - dy - 29.4 / 2
    bot = 26 - dy + 29.4 / 2
    face = rr_mask(im.size, (10.5, top, 69.5, bot), 4.4)
    lip = np.clip(face - rr_mask(im.size, (10.5, top + 1.0, 69.5, bot + 1.0), 4.4), 0, 1)
    low = np.clip(face - rr_mask(im.size, (10.5, top - 1.0, 69.5, bot - 1.0), 4.4), 0, 1)
    if state == 'down':
        im = paint(im, face * vramp(im.size, top, top + 7, 1, 0), (0, 0, 0), 0.55)
        im = paint(im, low, (255, 255, 255), 0.07)
    else:
        lit = state == 'lit'
        im = paint(im, face * vramp(im.size, top, 26, 1, 0), (255, 255, 255), (0.02 if LOOK == 'b' else 0.10) if lit else 0.055)
        im = paint(im, face * vramp(im.size, 26, bot, 0, 1), (0, 0, 0), 0.06 if lit else 0.14)
        im = paint(im, lip, (255, 255, 255), {'a': 0.60, 'b': 0.38, 'c': 0.60}[LOOK] if lit else (0.30 if LOOK != 'c' else 0.75))
        im = paint(im, low, (0, 0, 0), 0.16)
    return im


def finish_wkey(im, state):
    down_ = state == 'down'
    h = im.size[1]
    # soft highlight along the left edge, faint shade along the right one
    if not down_:
        im = paint(im, rr_mask(im.size, (1.3, -4, 3.0, 110.5), 0.8), (255, 255, 255), 0.85)
        im = paint(im, rr_mask(im.size, (37.4, -4, 38.9, 111.0), 0.6), (90, 84, 70), 0.14)
    else:
        w = im.size[0]
        x = (np.arange(w) + 0.5) / 2
        sh = np.repeat(np.clip(1 - (x - 1) / 4.5, 0, 1)[None, :], h, axis=0).astype(np.float32)
        cap = rr_mask(im.size, (1, -4, 39, 117), 3)
        both = np.maximum(sh, sh[:, ::-1] * 0.55)
        im = paint(im, both * cap, (20, 18, 12), 0.22)
        im = paint(im, vramp(im.size, 0, 6, 1, 0) ** 1.6 * cap, (20, 18, 12), 0.34)
    # opaque dark gap behind and beside the key, so neighbours never merge
    bg = Image.new('RGBA', im.size, (14, 15, 17, 255))
    bg.alpha_composite(im)
    bg.putalpha(Image.fromarray((rr_mask(im.size, (0, -6, 40, 120), 4.4) * 255).astype(np.uint8), 'L'))
    return bg


# ---------------------------------------------------------------- plate
def fnoise(n, fx, fy, seed, beta=0.0):
    """periodic gaussian noise band-limited to sigma fx/fy (cycles per tile)"""
    r = np.random.default_rng(seed)
    spec = np.fft.fft2(r.standard_normal((n, n)))
    kx = np.fft.fftfreq(n) * n
    ky = np.fft.fftfreq(n) * n
    KX, KY = np.meshgrid(kx, ky)
    filt = np.exp(-((KX / fx) ** 2 + (KY / fy) ** 2))
    filt *= 1 - np.exp(-((np.sqrt(KX ** 2 + KY ** 2) / 6.0) ** 2))   # no large blotches: invisible tiling
    out = np.real(np.fft.ifft2(spec * filt))
    return out / out.std()


def plate():
    n = 512
    if LOOK == 'a':
        base = (0x23, 0x26, 0x2a)
        h = 0.9 * fnoise(n, 3, 250, 1) + 0.55 * fnoise(n, 9, 190, 2) + 0.22 * fnoise(n, 190, 190, 3)
        lum = h / h.std() * 0.0046
    elif LOOK == 'b':
        base = (0x1a, 0x18, 0x17)
        hgt = fnoise(n, 70, 70, 4) + 0.45 * fnoise(n, 150, 150, 5)
        shade = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)        # lit from the top
        lum = (shade / shade.std() * 0.013 + fnoise(n, 220, 220, 6) * 0.003)
    else:
        base = (0xc9, 0xca, 0xcb)
        hgt = fnoise(n, 150, 150, 7)
        shade = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)
        lum = shade / shade.std() * 0.008 + fnoise(n, 110, 110, 8) * 0.004 + fnoise(n, 25, 180, 9) * 0.002
    img = np.array(base, np.float32)[None, None, :] / 255 * np.ones((n, n, 3), np.float32)
    img = img + lum[..., None]
    img = np.clip(img * 255 + np.random.default_rng(11).uniform(-.5, .5, (n, n, 1)), 0, 255)
    return Image.fromarray((img + 0.5).astype(np.uint8), 'RGB')


# ---------------------------------------------------------------- pack
sizes = {}
meta = {'look': LOOK, 'strip': 'horizontal', 'scale': 2, 'pointer': 'rotate by the knob angle, 0 deg = 12 o\'clock', 'knobs': {}}

for name in ('knob-l', 'knob-m', 'knob-s'):
    teeth, frames = PERIODS[LOOK][name]
    cw = CANVAS[name][0]
    s = shadow_layer(f'{name}_f00', gain=0.9 if LOOK == 'c' else 1.25, cap=0.40 if LOOK == 'c' else 0.55, blur=1.2)
    imgs = []
    for f in range(frames):
        o = load(f'{name}_f{f:02d}')
        if o is None:
            break
        imgs.append(down(compose(o, s), cw, cw))
    if len(imgs) != frames:
        continue
    strip = Image.new('RGBA', (cw * 2 * frames, cw * 2), (0, 0, 0, 0))
    for f, im in enumerate(imgs):
        strip.paste(im, (f * cw * 2, 0))
    sizes[name] = save(strip, name, 89)
    sizes[name + '-ptr'] = save(pointer(name), name + '-ptr', 95)
    meta['knobs'][name] = {'frames': frames, 'period': round(360 / teeth, 4), 'canvas': cw, 'body': BODY[name]}

ACCENT = {'a': (134, 243, 223), 'b': (255, 160, 40), 'c': (143, 242, 220)}[LOOK]
for name in ('fader-v', 'fader-h', 'key-up', 'key-down', 'key-lit', 'pad-up', 'pad-lit',
             'wkey-up', 'wkey-down', 'bkey-up', 'bkey-down', 'cheek'):
    o = load(name)
    if o is None:
        continue
    w, h = CANVAS[name]
    piano = name.startswith(('wkey', 'bkey'))
    gain, cap = 1.15, 0.55
    if piano:
        gain, cap = 0.9, 0.5
    if LOOK == 'c' and not piano:
        gain, cap = 0.9, 0.42
    if name == 'key-down':
        cap = 0.32
    s = shadow_layer(name, gain=gain, cap=cap, blur=0.5, pad_fade=not name.startswith('wkey'))
    im = down(compose(o, s), w, h, sharpen=not name.startswith('cheek'))
    if name.startswith('key'):
        im = finish_key(im, name.split('-')[1])
    if name.startswith('wkey'):
        im = finish_wkey(im, name.split('-')[1])
    if name == 'key-lit':
        im = lit_glow(im, (8.5, 8.5, 71.5, 43.5), ACCENT, 0.62, 3.6, 13)
    if name == 'pad-lit':
        im = lit_glow(im, (12, 12, 108, 108), (255, 255, 255), 0.50, 3.4, 30)
    sizes[name] = save(im, name, 90)

frames = [load(f'screw_f{i:02d}') for i in range(5)]
if all(frames):
    strip = Image.new('RGBA', (160, 32), (0, 0, 0, 0))
    for i, o in enumerate(frames):
        s = shadow_layer(f'screw_f{i:02d}', gain=1.0, cap=0.5, blur=0.5)
        strip.paste(down(compose(o, s), 16, 16), (i * 32, 0))
    sizes['screw'] = save(strip, 'screw', 92)

p = plate()
sizes['plate'] = save(p, 'plate', 92)

json.dump(meta, open(os.path.join(WORK, FINISH + '.json'), 'w'), indent=1)
total = sum(sizes.values())
for k, v in sizes.items():
    print(f'{k:12s} {v / 1024:6.1f} KB')
print(f'total {total / 1024:.1f} KB')
