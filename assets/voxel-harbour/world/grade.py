"""Adds the light channels the way the page does, to judge a look before anything runs in a browser."""
import os, sys
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
MOODS = {  # sky fill, morning/moon side, high sun, evening sun, lamps, zenith, horizon, exposure
    'dawn': ((.42, .44, .62), (1.9, 1.02, .72), (0, 0, 0), (0, 0, 0), .35, (.36, .45, .72), (1.0, .72, .62), 1.0),
    'day':  ((.52, .66, .86), (0, 0, 0), (2.5, 2.25, 1.85), (0, 0, 0), 0, (.16, .42, .80), (.72, .86, .95), .88),
    'gold': ((.46, .44, .58), (0, 0, 0), (0, 0, 0), (3.3, 1.72, .78), .30, (.34, .42, .68), (1.25, .74, .40), .95),
    'night': ((.030, .052, .115), (.10, .15, .27), (0, 0, 0), (0, 0, 0), 1.5, (.010, .022, .065), (.05, .085, .17), 1.35)}


def tone(x):
    """Filmic curve with a soft shoulder; keeps hue better than a per-channel clip."""
    x = np.maximum(x, 0)
    a, b, c, d, e = 2.51, .03, 2.43, .59, .14
    y = x * .72
    y = (y * (a * y + b)) / (y * (c * y + d) + e)
    y = np.clip(y, 0, 1)
    return np.where(y <= .0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - .055)


def load(stem, name):
    im = cv2.imread(f'{stem}_{name}.exr', cv2.IMREAD_UNCHANGED)
    return None if im is None else np.dstack([im[..., 2], im[..., 1], im[..., 0], im[..., 3]]).astype(np.float32)


def mix(stem, mood):
    m = MOODS[mood]
    out, alpha = 0, None
    for name, c in zip(('sky', 'sunA', 'sunB', 'sunC', 'lamp'), m[:4] + ((m[4],) * 3,)):
        im = load(stem, name)
        if im is None:
            continue
        alpha = im[..., 3:]; out = out + im[..., :3] * np.array(c, np.float32)
    return out, alpha


if __name__ == '__main__':
    stem, dst = sys.argv[1:3]
    for mood in (sys.argv[3].split(',') if len(sys.argv) > 3 else MOODS):
        rgb, al = mix(stem, mood); h, w = al.shape[:2]; m = MOODS[mood]
        dep = load(stem, 'depth')
        if dep is not None:                                      # air between the viewer and far things
            d = dep[..., :1] / np.maximum(dep[..., 3:], 1e-3) * 8000
            f = 1 - np.exp(-np.maximum(d - 900, 0) / 5200)
            hz = np.array(m[6]) * .75 + np.array(m[5]) * .4
            rgb = rgb * (1 - f) + hz * f * al
        t = np.clip(np.linspace(0, 1, h) / .42, 0, 1)[:, None, None] ** .8
        bg = np.array(m[5]) * (1 - t) + np.array(m[6]) * t
        low = np.array([.02, .16, .18]) * np.array(m[5]).mean() * 3 + np.array(m[6]) * .25
        bg = np.where(np.linspace(0, 1, h)[:, None, None] > .42, low, bg) * np.ones((h, w, 1))
        cv2.imwrite(f'{dst}_{mood}.png', (tone((rgb + bg * (1 - al)) * m[7])[..., ::-1] * 255).astype(np.uint8))
