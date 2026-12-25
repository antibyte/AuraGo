"""Step 1: painted sheets -> small sheets with one real pixel per art pixel.

usage: python -I snap_sheets.py <folder with the painted PNGs> [name ...]
Writes sheets/<name>.png (RGBA, art resolution). Sprites lie bottom-centred in equal cells, landscapes stay whole.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from pixelgrid import Image, load, np, parts, snap  # noqa: E402

# name: (size of an art pixel in the painting, columns, rows); no columns = one landscape
SHEETS = {
    'far': (5.46, 0, 0), 'hills1': (5.31, 0, 0), 'hills2': (5.36, 0, 0), 'hills3': (5.31, 0, 0),
    'village1': (5.33, 0, 0), 'village2': (5.33, 0, 0), 'village3': (4.07, 0, 0), 'ground': (7.95, 0, 0),
    'hero_run': (7.04, 4, 2), 'hero_a': (6.3, 4, 3), 'slime': (8.7, 4, 2), 'trees': (5.36, 6, 1), 'clouds': (8.9, 2, 4),
    'islands': (7.8, 3, 1), 'props1': (8.05, 5, 3), 'chest': (10.4, 4, 1), 'critters': (9.0, 4, 3), 'magic': (9.0, 4, 3),
    'dragon': (8.2, 3, 2), 'sails': (7.5, 1, 1), 'icons1': (8.1, 5, 4), 'icons2': (8.1, 5, 4), 'icons3': (8.4, 5, 4), 'portraits': (8.0, 3, 2),
}


def sheet(source, name):
    size, columns, rows = SHEETS[name]
    a = load(source / f'{name}.png')
    if not columns:
        return snap(a, size)
    cut = []
    for part in parts(a, columns, rows):
        if part is None:
            cut.append(None)
            continue
        y0, y1, x0, x1 = part[:4]
        m = 0 if name == 'portraits' else 3
        cut.append(snap(a[max(0, y0 - m):y1 + m, max(0, x0 - m):x1 + m], size))
    h, w = (max(c.shape[k] for c in cut if c is not None) + 2 for k in (0, 1))
    out = np.zeros((rows * h, columns * w, 4), np.uint8)
    for i, c in enumerate(cut):
        if c is not None:
            solid = c[..., 3] > 0
            c = c[np.flatnonzero(solid.any(1))[0]:np.flatnonzero(solid.any(1))[-1] + 1, np.flatnonzero(solid.any(0))[0]:np.flatnonzero(solid.any(0))[-1] + 1]
            y, x = (i // columns + 1) * h - 1 - c.shape[0], i % columns * w + (w - c.shape[1]) // 2
            out[y:y + c.shape[0], x:x + c.shape[1]] = c
    return out


if __name__ == '__main__':
    source, names = Path(sys.argv[1]), sys.argv[2:] or list(SHEETS)
    (HERE / 'sheets').mkdir(exist_ok=True)
    for name in names:
        s = sheet(source, name)
        Image.fromarray(s).save(HERE / 'sheets' / f'{name}.png', optimize=True)
        print(name, s.shape[1], 'x', s.shape[0], flush=True)
