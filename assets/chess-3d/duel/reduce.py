"""Shared key frames of a clip: the fewest frames whose linear interpolation stays within a small error."""
import numpy as np


def _err(q, h, wq, wp, i, j, tol_q, tol_h):
    if j - i < 2:
        return 0.0
    k = np.arange(i + 1, j)
    u = ((k - i) / (j - i))[:, None, None]
    m = q[i] * (1 - u) + q[j] * u                        # nlerp is close enough to slerp for small steps
    m /= np.linalg.norm(m, axis=2, keepdims=True)
    d = np.clip(np.abs((m * q[k]).sum(2)), 0, 1)
    e = float((2 * np.degrees(np.arccos(d)) / tol_q[None, :]).max())
    u = u[:, :, 0]
    e = max(e, float(np.linalg.norm(h[i] * (1 - u) + h[j] * u - h[k], axis=1).max()) / tol_h)
    if wq is not None:
        m = wq[i] * (1 - u) + wq[j] * u
        m /= np.linalg.norm(m, axis=1, keepdims=True)
        e = max(e, float(2 * np.degrees(np.arccos(np.clip(np.abs((m * wq[k]).sum(1)), 0, 1))).max()) / float(tol_q.min()))
        e = max(e, float(np.linalg.norm(wp[i] * (1 - u) + wp[j] * u - wp[k], axis=1).max()) / tol_h)
    return e


def keys(q, h, wq=None, wp=None, tol_q=None, tol_h=.0012, longest=12):
    n = len(q)
    tol_q = np.full(q.shape[1], .5) if tol_q is None else tol_q
    out, i = [0], 0
    while i < n - 1:
        j = i + 1
        while j < min(n - 1, i + longest) and _err(q, h, wq, wp, i, j + 1, tol_q, tol_h) <= 1:
            j += 1
        out.append(j)
        i = j
    return np.array(out)


if __name__ == '__main__':
    import sys
    from duelrig import EXPORT
    z = np.load(sys.argv[1])
    for tq in (.3, .5, .8, 1.2):
        t = np.full(len(EXPORT), tq)
        for c, name in enumerate(EXPORT):
            if 'Hand' in name or 'Head' in name or 'Toe' in name:
                t[c] = tq * 2
        ka = keys(z['a_quat'], z['a_hips'], z['wq'] if len(z['wq']) > 1 else None, z['wp'], t, .0015)
        kv = keys(z['v_quat'], z['v_hips'], None, None, t, .0015)
        print(tq, 'frames', len(z['a_quat']), 'attacker', len(ka), 'victim', len(kv))
