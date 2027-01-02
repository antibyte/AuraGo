"""Signed distance helpers (numba) and the writer for volume files that mesh.py turns into polygons."""
import math
import numpy as np
from numba import njit, prange

F = dict(fastmath=True, inline='always')


@njit(**F)
def smin(a, b, k):
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * h * k / 6.0


@njit(**F)
def smax(a, b, k):
    return -smin(-a, -b, k)


@njit(**F)
def ell(x, y, z, a, b, c):
    k0 = math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2)
    k1 = math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2)
    return k0 * (k0 - 1.0) / max(k1, 1e-9)


@njit(**F)
def ss(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


@njit(**F)
def mix(a, b, t):
    return a + (b - a) * t


@njit(**F)
def capsule(px, py, pz, ax, ay, az, bx, by, bz, ra, rb):
    """Round cone with linear radius; returns distance and the parameter along the axis."""
    dx, dy, dz = bx - ax, by - ay, bz - az
    t = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / (dx * dx + dy * dy + dz * dz + 1e-12)
    t = min(max(t, 0.0), 1.0)
    return math.sqrt((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 + (pz - az - t * dz) ** 2) - (ra + (rb - ra) * t), t


def save(path, field, origin, voxel):
    band = 4 * voxel
    np.savez(path, f=np.clip(field, -band, band).astype(np.float32), o=np.array(origin, np.float64), v=voxel)
    print(path, field.shape, 'inside', int((field < 0).sum()), flush=True)
