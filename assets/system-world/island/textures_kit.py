"""Colour and height maps of the model kit's own sets: py -3.13 textures_kit.py <raw dir> <out dir>

Teak, bronze and linen come out of the generator already tileable, so unlike textures.py nothing is re-closed;
drift in the light is removed and the height is derived with the same band filter as the terrain sets.
"""
import sys
import numpy as np, cv2
from PIL import Image

from textures import OUT, LUMA, blur, height_from, save, wrap_error

# saturation, gain and contrast (about the mean; satin metal wants little) are applied to the colour; flat and bands as in textures.SETS.
SETS = {
    'teak':   dict(saturation=.74, gain=.88, flat=.5, bands=(1.0, .8, .35, .15, .05)),
    'bronze': dict(saturation=1.0, gain=1.0, contrast=.3, flat=.6, bands=(1.0, .7, .25, .1, .02)),
    'linen':  dict(saturation=1.0, gain=1.0, flat=.9, bands=(1.0, .8, .2, .05, .02)),
}


def flatten(img, amount):
    """Periodic version of textures.flatten: brightness drift only, so an already tileable picture stays one."""
    low = blur((img @ LUMA).astype(np.float32), img.shape[1] / 11)
    return img * ((low.mean() / np.maximum(low, 1e-3)) ** amount)[..., None]


def main(raw, out):
    for name, cfg in SETS.items():
        src = np.asarray(Image.open(f'{raw}/{name}.png').convert('RGB'), np.float32) / 255
        tile = cv2.resize(src, (OUT, OUT), interpolation=cv2.INTER_AREA).clip(0, 1)
        tile = flatten(tile, cfg['flat']).clip(0, 1)
        grey = (tile @ LUMA)[..., None]
        tile = np.clip((grey + (tile - grey) * cfg['saturation']) * cfg['gain'], 0, 1).astype(np.float32)
        mean = tile.mean((0, 1))
        tile = (mean + (tile - mean) * cfg.get('contrast', 1.0)).astype(np.float32)
        height = height_from(tile, name, cfg)
        size = save(tile, f'{out}/{name}-c.webp', 82) + save(height, f'{out}/{name}-h.webp', 80)
        print(f'{name:7s} wrap {wrap_error(src)[0]:.2f}/{wrap_error(src)[1]:.2f} -> {wrap_error(tile)[0]:.2f}/{wrap_error(tile)[1]:.2f}  {size // 1024} KB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
