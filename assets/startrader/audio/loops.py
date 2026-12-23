# Finds loop points: [S, E) where the music after S matches the music after E, so a crossfade at the seam lines up.
# py -3.13 loops.py   -> loops.json
import subprocess, json, sys, glob, os
import numpy as np
from concurrent.futures import ProcessPoolExecutor

SR = 22050
HOP = 512
USABLE = {'boss': 6.5, 'combat': 1, 'cruise': 3.5, 'deep-space': 8, 'port-core': 6, 'port-frontier': 7.5, 'port-pirate': 5,
          'tension': 3.5, 'title': 3.5, 'hyper': 1.5}
XF = {'combat': 1.0, 'boss': 1.0, 'hyper': 1.0, 'tension': 1.5}


def load(f, sr=SR, ch=1):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True)
    return np.frombuffer(p.stdout, np.float32)


def bands(x):
    n = 2048
    k = (len(x) - n) // HOP
    idx = np.arange(n)[None, :] + HOP * np.arange(k)[:, None]
    S = np.abs(np.fft.rfft(x[idx] * np.hanning(n), axis=1))
    f = np.fft.rfftfreq(n, 1 / SR)
    # 60 semitone-wide bands from 65 Hz (pitch content) + 8 wide ones (timbre)
    ed = 65.4 * 2 ** (np.arange(61) / 12)
    B = np.stack([S[:, (f >= a) & (f < b)].sum(1) if ((f >= a) & (f < b)).any() else np.zeros(k) for a, b in zip(ed[:-1], ed[1:])], 1)
    w = np.geomspace(100, 10000, 9)
    W = np.stack([S[:, (f >= a) & (f < b)].sum(1) for a, b in zip(w[:-1], w[1:])], 1)
    L = np.log1p(np.concatenate([B * 4, W], 1))
    flux = np.maximum(0, np.diff(L, axis=0, prepend=L[:1])).sum(1, keepdims=True)
    L = np.concatenate([L, flux * 0.6], 1)
    L = L - L.mean(0)
    return (L / (np.linalg.norm(L, axis=1, keepdims=True) + 1e-6)).astype(np.float32), np.sqrt((x[idx] ** 2).mean(1))


def one(name):
    f = 'sfx-raw/music_hyper-1.mp3' if name == 'hyper' else f'music-raw/{name}.mp3'
    x = load(f)
    dur = len(x) / SR
    F, rms = bands(x)
    fps = SR / HOP
    win = int(3 * fps)                       # three seconds have to match
    end = int((dur - USABLE[name]) * fps) - win
    smax = int(min(14, dur * 0.2) * fps)
    lo = int(max(dur * 0.6, dur - USABLE[name] - 32) * fps)
    best = []
    G = F @ F.T if len(F) < 9000 else None
    csF = None
    for lag in range(lo - smax, end):         # lag = E - S in frames
        s0 = max(0, lo - lag)
        s1 = min(smax, end - lag)
        if s1 <= s0:
            continue
        a = F[s0:s1 + win]
        b = F[s0 + lag:s1 + win + lag]
        d = (a * b).sum(1)
        c = np.concatenate([[0], np.cumsum(d)])
        m = (c[win:] - c[:-win]) / win
        i = int(np.argmax(m[:s1 - s0])) if s1 > s0 else 0
        s = s0 + i
        la = 20 * np.log10(rms[s:s + win].mean() + 1e-6)
        lb = 20 * np.log10(rms[s + lag:s + lag + win].mean() + 1e-6)
        score = float(m[i]) - 0.02 * abs(la - lb) + 0.22 * lag / fps / dur
        best.append((score, s, s + lag, la - lb))
    best.sort(reverse=True)
    alts = [(round(float(b[0]), 2), round(b[1] / fps, 1), round(b[2] / fps, 1)) for b in best[:1]]
    score, s, e, dl = best[0]
    # sample level: best shift within +-60 ms by cross correlation of one second
    S, E = s * HOP, e * HOP
    n = SR
    r = int(0.06 * SR)
    a = x[S:S + n]
    seg = x[E - r:E + n + r]
    A = np.fft.rfft(a, len(seg) + n)
    Bf = np.fft.rfft(seg, len(seg) + n)
    cc = np.fft.irfft(Bf * np.conj(A))[:2 * r]
    nr = np.sqrt(np.convolve(seg ** 2, np.ones(n), 'valid')[:2 * r]) * np.sqrt((a ** 2).sum()) + 1e-9
    q = cc / nr
    j = int(np.argmax(q))
    E2 = E - r + j
    return name, dict(file=f, start=round(S / SR, 5), end=round(E2 / SR, 5), dur=round(dur, 2), match=round(float(score), 3), level=round(float(dl), 1),
                      corr=round(float(q[j]), 3), xf=XF.get(name, 1.5))


if __name__ == '__main__':
    names = sys.argv[1:] or list(USABLE)
    with ProcessPoolExecutor(5) as ex:
        R = dict(ex.map(one, names))
    json.dump(R, open('loops.json', 'w'), indent=1)
    for n, r in R.items():
        print(n.ljust(14), r)
