"""Raw ElevenLabs takes -> trimmed, levelled mono Ogg Vorbis for the duel pack, with a measured report.

usage: python sfx_build.py <raw dir> <out dir>"""
import glob
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

SR = 48000
raw, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)

# kind: (longest seconds, fade-out seconds, loudness of the loudest 60 ms in dBFS)
RULES = {
    'ash': (3.2, .6, -24), 'bone': (1.0, .15, -12), 'boom': (2.6, .8, -11), 'burn': (3.4, .6, -17), 'burncry-f': (2.8, .3, -13), 'burncry-m': (2.8, .3, -13),
    'choke-f': (1.8, .25, -17), 'choke-m': (1.8, .25, -17), 'cry-f': (1.7, .25, -13), 'cry-m': (1.7, .25, -13), 'draw': (1.0, .2, -18), 'groan-f': (2.0, .3, -18), 'groan-m': (2.0, .3, -18),
    'hammer': (1.3, .3, -10), 'hammer-armor': (1.6, .4, -10), 'holy': (3.0, .8, -17), 'ignite': (1.9, .5, -12), 'kick': (.8, .15, -13), 'magic': (3.0, .6, -17), 'pull': (1.0, .15, -15),
    'riser': (2.4, .1, -17), 'shatter': (2.0, .4, -12), 'slam': (1.2, .3, -11), 'slam-armor': (1.6, .4, -11), 'slash': (.9, .15, -12), 'slash-armor': (1.1, .3, -12), 'spurt': (1.4, .3, -17),
    'stab': (.9, .15, -12), 'stab-armor': (1.1, .3, -12), 'staff': (1.6, .4, -11), 'whoosh': (.8, .12, -15), 'yell': (1.2, .2, -14),
}


def read(path):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(p.stdout, np.float32).astype(np.float64)


def env(x, ms):
    n = int(SR * ms / 1000)
    c = np.cumsum(np.concatenate([[0], x * x]))
    m = len(x) // n
    i = np.arange(m) * n
    return np.sqrt((c[i + n] - c[i]) / n + 1e-14)


def one(path):
    name = os.path.basename(path)[:-4]
    kind = name[5:].rsplit('-', 1)[0]
    longest, fade, level = RULES[kind]
    x = read(path)
    e = env(x, 5)
    db = 20 * np.log10(e / e.max())
    on = int(np.argmax(db > -34))
    start = max(0, on * 5 - 6) * SR // 1000
    end = (len(db) - int(np.argmax(db[::-1] > -42))) * 5 * SR // 1000
    end = min(len(x), end, start + int(longest * SR))
    y = x[start:end].copy()
    y -= y.mean()
    k = min(len(y) // 2, int(fade * SR))
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    a = min(len(y), int(.003 * SR))
    y[:a] *= np.linspace(0, 1, a)
    loud = env(y, 60).max() if len(y) > SR * .06 else np.sqrt((y * y).mean())
    y *= 10 ** (level / 20) / loud
    # soft limiter: transients above -3 dBFS are bent, never clipped
    t = 10 ** (-3 / 20)
    over = np.abs(y) > t
    y[over] = np.sign(y[over]) * (t + (.97 - t) * np.tanh((np.abs(y[over]) - t) / (.97 - t)))
    e2 = env(y, 10)
    dest = os.path.join(out, name + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', '2.5', dest],
                   input=y.astype(np.float32).tobytes(), check=True)
    return name, dict(dur=round(len(y) / SR, 2), cut=round(start / SR, 2), peak=round(int(np.argmax(e2)) * .01, 2), rise=round(int(np.argmax(e2 > e2.max() * .5)) * .01, 2), limited=round(float(over.mean()) * 100, 2), kb=round(os.path.getsize(dest) / 1024, 1))

with ThreadPoolExecutor(4) as pool:
    report = dict(pool.map(one, sorted(glob.glob(os.path.join(raw, '*.mp3')))))
json.dump(report, open(os.path.join(os.path.dirname(os.path.abspath(out)), 'report.json'), 'w'), indent=1)
for n, r in report.items():
    print(f"{n:22} {r['dur']:.2f}s cut {r['cut']:.2f} half {r['rise']:.2f} peak {r['peak']:.2f} lim {r['limited']:.2f}% {r['kb']}KB")
print('total KB', round(sum(r['kb'] for r in report.values())))
