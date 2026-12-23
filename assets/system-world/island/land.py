"""Plan-to-world mapping of the System World island (numpy twin of ui/js/desktop/apps/sysworld-land.js).

Plan space is the flat street grid of the simulation (metres, x east, z south). World space is the island.
`C` is a conformal polynomial, `H` the terrace height. Keep every constant equal to the JS module.
"""
import numpy as np

R = 95.0
A2 = 0.030 + 0.125j      # quadratic term: bends the grid around the southern bay
A3 = 0.018 - 0.012j      # cubic term: slight asymmetry
XS = (-67.0, -18.0, 18.0, 67.0)
ZS = (-77.0, -32.0, 13.0, 59.0)
LEVELS = (2.5, 9.5, 17.0)            # south, middle, north terrace (world y, sea = 0)
CITY = (-85.0, -94.0, 85.0, 80.0)    # plan rectangle x0, z0, x1, z1
# Terrace walls: between these plan z values the plots step from one level to the next.
WALL_SM = (20.0, 23.0)
WALL_MN = (-25.6, -22.6)
# North-south streets climb between their level junctions with eased ends.
RAMP_SM = (20.0, 52.0)
RAMP_MN = (-25.0, 6.0)
STREET_IN, STREET_OUT = 6.2, 7.6     # half width of the ramp band, end of its side wall
OUTER = 60.4                         # beyond |x| the whole band follows the street ramp


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(a, b, x, ease=0.14):
    """0..1 between a and b: linear with parabolic ends (share `ease` of the length each)."""
    t = np.clip((x - a) / (b - a), 0, 1)
    k = 1 / (1 - ease)
    lo = k * t * t / (2 * ease)
    hi = 1 - k * (1 - t) ** 2 / (2 * ease)
    mid = k * (t - ease / 2)
    return np.where(t < ease, lo, np.where(t > 1 - ease, hi, mid))


def height(x, z):
    """Terrace height at plan (x, z)."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    s, m, n = LEVELS
    terrace = n + (m - n) * smooth(*WALL_MN, z) + (s - m) * smooth(*WALL_SM, z)
    street = n + (m - n) * ramp(*RAMP_MN, z) + (s - m) * ramp(*RAMP_SM, z)
    d = np.min([np.abs(x - v) for v in XS], axis=0)
    w = np.maximum(1 - smooth(STREET_IN, STREET_OUT, d), smooth(OUTER - 1.4, OUTER, np.abs(x)))
    return terrace + (street - terrace) * w


def to_world(x, z):
    w = (np.asarray(x, float) + 1j * np.asarray(z, float)) / R
    f = R * (w + A2 * w * w + A3 * w ** 3)
    return f.real, f.imag


def derivative(x, z):
    w = (np.asarray(x, float) + 1j * np.asarray(z, float)) / R
    return 1 + 2 * A2 * w + 3 * A3 * w * w


def to_plan(X, Z, steps=12):
    t = (np.asarray(X, float) + 1j * np.asarray(Z, float)) / R
    w = t.copy()
    for _ in range(steps):
        f = w + A2 * w * w + A3 * w ** 3 - t
        w = w - f / (1 + 2 * A2 * w + 3 * A3 * w * w)
    return w.real * R, w.imag * R
