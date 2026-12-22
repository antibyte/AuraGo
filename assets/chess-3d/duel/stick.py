"""Quick look at an authored duel without Blender: both skeletons as thick limbs, side view and a 3/4 view."""
import math

import numpy as np
from PIL import Image, ImageDraw

from duelrig import FPS, nrm

BONES = [('Hips', 'Spine', 9), ('Spine', 'Spine1', 10), ('Spine1', 'Spine2', 11), ('Spine2', 'Neck', 11), ('Neck', 'Head', 5),
         ('LeftArm', 'LeftForeArm', 5), ('LeftForeArm', 'LeftHand', 4), ('RightArm', 'RightForeArm', 5), ('RightForeArm', 'RightHand', 4),
         ('LeftArm', 'RightArm', 6), ('LeftUpLeg', 'LeftLeg', 7), ('LeftLeg', 'LeftFoot', 5), ('LeftFoot', 'LeftToeBase', 4),
         ('RightUpLeg', 'RightLeg', 7), ('RightLeg', 'RightFoot', 5), ('RightFoot', 'RightToeBase', 4), ('LeftUpLeg', 'RightUpLeg', 7)]


def view(yaw, pitch):
    y, p = math.radians(yaw), math.radians(pitch)
    fwd = np.array([math.cos(p) * math.cos(y), -math.sin(p), math.cos(p) * math.sin(y)])   # looking direction
    right = nrm(np.cross(fwd, [0, 1, 0]))
    return right, np.cross(right, fwd), fwd


def draw(im, clips, i, cam, px, centre, weapon_len):
    right, up, fwd = cam
    d = ImageDraw.Draw(im)
    w, h = im.size

    def pr(p):
        q = np.asarray(p) - centre
        return (w / 2 + q @ right * px, h * 0.5 - q @ up * px), q @ fwd

    gy = [pr((x, 0, z))[0] for x, z in ((-.0275, -.0825), (.0275, -.0825), (.0275, .0825), (-.0275, .0825))]
    d.polygon(gy, outline=(120, 120, 130))
    for z in (-.0275, .0275):
        d.line([pr((-.0275, 0, z))[0], pr((.0275, 0, z))[0]], fill=(120, 120, 130))
    items = []
    for c, col in clips:
        k = min(i, c.n - 1)
        f = c.frames[k]
        s = c.rig.scale * px
        for a, b, r in BONES:
            pa, da = pr(c.pl.world(f['P'][a]))
            pb, db = pr(c.pl.world(f['P'][b]))
            shade = 1.0 if 'Right' not in a else 0.72
            items.append(((da + db) / 2, 'l', pa, pb, max(2, r / 100 * s * 0.75), tuple(int(v * shade) for v in col)))
        hd = c.pl.world(f['P']['Head'] + f['G']['Head'] @ np.array([0, 0.045, 0.0]))
        nose = c.pl.world(f['P']['Head'] + f['G']['Head'] @ np.array([0, 0.045, 0.07]))
        ph, dh = pr(hd)
        pn, dn = pr(nose)
        items.append((dh, 'c', ph, None, 0.058 * s, col))
        items.append((dn, 'c', pn, None, 0.018 * s, (250, 220, 120)))
        for hnd in ('LeftHand', 'RightHand'):
            pa, da = pr(c.pl.world(f['P'][hnd]))
            tip = c.pl.world(f['P'][hnd] + f['G'][hnd] @ np.array([0, 0.09, 0]))
            pb, db = pr(tip)
            items.append((da, 'l', pa, pb, 0.028 * s, (240, 200, 170) if hnd[0] == 'L' else (190, 150, 120)))
        if f['w']:
            o, m = f['w']['world_pos'], f['w']['world_m']
            pa, da = pr(o - m[:, 1] * weapon_len[0])
            pb, db = pr(o + m[:, 1] * weapon_len[1])
            items.append(((da + db) / 2 - 0.002, 'l', pa, pb, 3, (235, 235, 245)))
            pe, _ = pr(o + m[:, 1] * weapon_len[1] * 0.8 + m[:, 0] * 0.006)
            pc, _ = pr(o + m[:, 1] * weapon_len[1] * 0.8)
            items.append((da - 0.003, 'l', pc, pe, 2, (255, 120, 90)))
    for it in sorted(items, key=lambda q: -q[0]):
        if it[1] == 'l':
            d.line([it[2], it[3]], fill=it[5], width=int(it[4]))
            r = it[4] / 2
            for p in (it[2], it[3]):
                d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=it[5])
        else:
            r = it[4]
            d.ellipse([it[2][0] - r, it[2][1] - r, it[2][0] + r, it[2][1] + r], fill=it[5])


def sheet(clips, times, path, weapon_len=(0.028, 0.064), cols=8, size=230, zoom=1700, centre=(0, 0.045, -0.018), views=((0, 6), (-52, 14))):
    """clips = [(attacker, colour), (victim, colour)]; one row per view under each other."""
    rows = math.ceil(len(times) / cols)
    out = Image.new('RGB', (cols * size, rows * len(views) * size), (44, 46, 54))
    d = ImageDraw.Draw(out)
    for n, t in enumerate(times):
        i = int(round(t * FPS))
        for v, (yaw, pitch) in enumerate(views):
            im = Image.new('RGB', (size, size), (52, 55, 64) if n % 2 else (47, 50, 58))
            draw(im, clips, i, view(yaw, pitch), zoom, np.array(centre), weapon_len)
            x, y = (n % cols) * size, (n // cols * len(views) + v) * size
            out.paste(im, (x, y))
            if v == 0:
                d.text((x + 5, y + 4), f'{t:.2f}', fill=(230, 230, 120))
    out.save(path)
