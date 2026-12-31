"""Pictures of the Orbit desktop: python pack.py <work dir> <out dir>

Packs the output of planet.mjs (planet.rgb, flow.rg) and computes the tileable detail sheet speck.webp:
red = streaks along the orbit of the ring grains, green = drawn-out cloud wisps, blue = fine grit.
Needs numpy and Pillow. Deterministic (fixed seeds)."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

N = 512


def field(seed, sx, sy, power, low):
    """Periodic noise by filtering white noise in frequency space; sx > sy draws it out along x."""
    noise = np.fft.rfft2(np.random.default_rng(seed).standard_normal((N, N)))
    fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.rfftfreq(N) * N, indexing="ij")
    f = np.hypot(fx * sx, fy * sy)
    gain = np.where(f > 0, 1 / np.maximum(f, low) ** power, 0) * np.exp(-((np.hypot(fx, fy) / (N * .42)) ** 4))
    out = np.fft.irfft2(noise * gain, s=(N, N))
    out = (out - out.mean()) / out.std()
    return np.clip(.5 + out * .165, 0, 1)


def warped(seed, base, amount):
    """Bend a sheet with a smooth periodic displacement so that the wisps curl."""
    dx, dy = (field(seed + k, 1, 1, 2.6, 2) - .5 for k in (0, 1))
    y, x = np.meshgrid(np.arange(N), np.arange(N), indexing="ij")
    fx, fy = (x + dx * amount * N) % N, (y + dy * amount * N * .5) % N
    x0, y0 = np.floor(fx).astype(int) % N, np.floor(fy).astype(int) % N
    ax, ay = fx - np.floor(fx), fy - np.floor(fy)
    x1, y1 = (x0 + 1) % N, (y0 + 1) % N
    return (base[y0, x0] * (1 - ax) + base[y0, x1] * ax) * (1 - ay) + (base[y1, x0] * (1 - ax) + base[y1, x1] * ax) * ay


def main():
    work, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    raw = np.fromfile(work / "planet.rgb", np.uint8)
    width = int(round((raw.size / 3 / .625) ** .5))
    Image.fromarray(raw.reshape(-1, width, 3)).save(out / "planet.webp", quality=84, method=6)
    flow = np.fromfile(work / "flow.rg", np.uint8).reshape(320, 512, 2)
    Image.fromarray(np.dstack([flow, np.full(flow.shape[:2], 128, np.uint8)])).save(out / "flow.webp", lossless=True, method=6)
    speck = np.dstack([field(11, 9, 1, 1.15, 6), warped(31, field(21, 5, 1, 1.25, 5), .16), field(41, 1, 1, .55, 24)])
    Image.fromarray((speck * 255 + .5).astype(np.uint8)).save(out / "speck.webp", quality=90, method=6)
    for file in sorted(out.glob("*.webp")):
        print(file.name, file.stat().st_size)


main()
