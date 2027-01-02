"""Height maps to float fields for the relief geometry. usage: panels.py <out dir>"""
import sys
from pathlib import Path
import cv2, numpy as np
SRC, OUT = Path(__file__).resolve().parent.parent / 'maps', Path(sys.argv[1])


def load(n, w, h, blur=1.1):
    a = cv2.imread(str(SRC / f'{n}.webp'), 0).astype(np.float32) / 255
    a = cv2.bilateralFilter(a, 7, .06, 2.); a = cv2.resize(a, (w, h), interpolation=cv2.INTER_CUBIC)
    a = cv2.GaussianBlur(a, (0, 0), blur); lo, hi = np.percentile(a, (.3, 99.8))
    return np.clip((a - lo) / (hi - lo), 0, 1)


if __name__ == '__main__':
    np.savez(OUT / 'panels.npz', wall1=load('wall1', 1024, 1536), wall2=load('wall2', 1024, 1536), vault=load('vault', 1536, 1024),
             frieze=load('frieze', 1536, 1024), floor=load('floor', 1024, 1024), skin=load('skin', 1024, 1024))
    print('panels done')
