"""Cuts and levels the sounds of the Sandstorm chat theme, shortens its music and writes the finished soundscape pack.

usage: python build_sounds.py <takes directory> <songs directory> <pack directory>
  takes   one folder per sound (sent, bells, ...) holding the WAV file of the sound tool
  songs   the finished pieces named in SONGS (FLAC)
Writes the Ogg files, manifest.json and LICENSE.txt. Needs numpy, scipy and ffmpeg; the same inputs give the same files.
The measuring and shaping helpers are those of the 8-bit pack (assets/chat-8bit/build_sounds.py).
"""
import importlib.util
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

_spec = importlib.util.spec_from_file_location('pack8bit', Path(__file__).resolve().parents[1] / 'chat-8bit' / 'build_sounds.py')
pack = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pack)
SR, take, pitched, fade, onset, level, loop_noise = pack.SR, pack.take, pack.pitched, pack.fade, pack.onset, pack.level, pack.loop_noise


def tidy(x, low=60, top=9000, head=0.004, tail=0.15):
    """Removes rumble and the harsh top and fades the ends."""
    x = x - x.mean(0)
    x = sosfilt(butter(2, low, 'high', fs=SR, output='sos'), x, axis=0)
    x = sosfilt(butter(3, top, 'low', fs=SR, output='sos'), x, axis=0)
    return fade(x, head, tail)


def cut(folder, start, end, semitones=0, **shape):
    return tidy(pitched(take(folder, start, end), semitones), **shape)


def mix(*parts):
    """Lays sounds over each other: (seconds, peak level, sound)."""
    y = np.zeros((max(int(at * SR) + len(x) for at, _, x in parts), 2))
    for at, peak, x in parts:
        i = int(at * SR)
        y[i:i + len(x)] += x * peak / np.abs(x).max()
    return y


def gust(seconds, seed, centre=420):
    """A breath of warm wind, computed here."""
    n = int(seconds * SR)
    t = np.linspace(0, 1, n)[:, None]
    x = loop_noise(n, lambda f: np.exp(-(np.log2(np.maximum(f, 1) / centre) / 1.1) ** 2), seed)
    return x * np.sin(np.pi * t ** 0.6) ** 2


# ── The chat ───────────────────────────────────────────────────────────────────
def enter(i):
    """The ship's bell, then the sail fills and the hull starts to move."""
    bell = cut('enter', 0.3, 3.6, (0, -2)[i], low=300, tail=1.0)
    sail = cut('start', 0.95, 1.6, -2, tail=0.2)
    hull = cut('creak', 0.42, 2.5, (0, -2)[i], tail=0.5)
    return mix((0, 0.75, bell), (0.7, 0.75, sail), (0.55, 0.42, gust(3.2, 21 + i)), (1.25, 0.26, hull))


def sent(i):
    """The falcon takes off with the message: quick wing beats that fly away."""
    return tidy(pitched(onset(take('sent2', 0.52, 2.6)), (0, 1.5, -1.5)[i]), low=90, tail=0.6)


def start(i):
    """The sails fill with wind."""
    a, b, tune = ((0.95, 1.65, 0), (4.62, 5.6, 0), (0.95, 1.65, -2.5))[i]
    return cut('start', a, b, tune, tail=0.18)


def received(i):
    """A short phrase on the oud."""
    return tidy(pitched(onset(take('received2', 0.55, 5.6)), (0, -2, 2)[i]), low=70, top=8000, tail=1.6)


def done(i):
    a, b, tune = ((0.66, 2.0, 0), (3.02, 5.0, 0), (0.66, 2.0, 2))[i]
    return cut('done', a, b, tune, low=150, tail=0.6)


def error(i):
    """A dry strike and its thunder."""
    return cut('error', 1.98, 7.4, (0, -1.5)[i], low=40, tail=2.2)


# ── The scene ──────────────────────────────────────────────────────────────────
def flap(i):
    a, b, tune = ((1.8, 2.3, 0), (5.62, 6.15, 0), (1.8, 2.3, -2))[i]
    return cut('flap', a, b, tune, tail=0.12)


def thunder(i):
    a, b = ((3.3, 8.0), (7.75, 12.6))[i]
    return cut('thunder', a, b, low=35, top=3500, head=0.05, tail=2.2)


def lantern(i):
    a, b, tune = ((0.44, 0.95, -5), (5.76, 6.2, -5), (0.44, 0.95, -7))[i]
    puff = gust(0.4, 31 + i, 700)
    return mix((0, 0.32, puff), (0.09, 0.8, cut('lantern', a, b, tune, low=200, top=8000, tail=0.2)))


def skip(i):
    a, b = ((0.56, 1.2), (3.9, 4.5), (7.2, 7.95))[i]
    return cut('skip', a, b, top=7000, tail=0.2)


def dolphin(i):
    """A chatter of the sound tool with two short whistles of our own on top."""
    def whistle(way, seconds):
        t = np.linspace(0, 1, int(seconds * SR))
        hz = np.interp(t, np.linspace(0, 1, len(way)), way)
        hz = np.convolve(np.pad(hz, 2000, 'edge'), np.ones(4001) / 4001, 'valid')
        phase = 2 * np.pi * np.cumsum(hz) / SR
        y = (np.sin(phase) + 0.2 * np.sin(2 * phase)) * np.sin(np.pi * t ** 0.7) ** 0.8
        return np.stack([y, y], 1)

    a, b, tune = ((3.0, 4.35, 0), (0.0, 1.5, 0), (3.0, 4.35, 2))[i]
    first, second = (((5200, 7600, 9800, 7000), (6200, 9400, 8800)), ((7400, 5600, 8200), (5400, 8800)), ((4800, 8600, 6400), (6600, 9600, 7800)))[i]
    return tidy(mix((0, 0.55, cut('squeak3', a, b, tune, low=300, tail=0.15)), (0.02, 0.8, whistle(first, 0.34)), (0.86, 0.4, whistle(second, 0.26))), low=300, top=12000)


def creak(i):
    return cut('creak', 0.42, 2.6, (0, -3, 2)[i], top=4500, head=0.05, tail=0.6)


def bells(i):
    a, b = ((0.0, 3.1), (2.9, 5.95))[i]
    return cut('bells2', a, b, low=200, top=6000, head=0.02 + 0.2 * i, tail=0.9)


def whale(i):
    a, b = ((0.55, 5.9), (7.9, 12.9))[i]
    return cut('whale', a, b, low=45, top=2500, head=0.25, tail=1.4)


def falcon(i):
    """Two calls high above, answered by the dunes."""
    a, b = ((1.18, 2.9), (4.08, 4.95))[i]
    call = cut('falcon', a, b, -1, low=500, tail=0.12)
    return mix((0, 0.8, call), (0.42, 0.16, call[:, ::-1]), (0.83, 0.07, call))


# name: (builder, variations, file loudness, manifest gain, extra fields)
CHAT = {
    'enter': (enter, 2, -22, -11, {'wet': 0.22}),
    'sent': (sent, 3, -23, -12, {'rate': [0.97, 1.03], 'wet': 0.1}),
    'start': (start, 3, -24, -13, {'rate': [0.96, 1.04]}),
    'received': (received, 3, -22, -11, {'wet': 0.2}),
    'done': (done, 3, -25, -15, {'rate': [0.99, 1.01], 'wet': 0.25}),
    'error': (error, 2, -21, -12, {'wet': 0.18}),
}
SCENE = {
    'flap': (flap, 3, -27, -17, {'minGapS': 4, 'rate': [0.92, 1.06]}),
    'thunder': (thunder, 2, -24, -15, {'minGapS': 9, 'rate': [0.92, 1.04], 'wet': 0.25}),
    'lantern': (lantern, 3, -27, -15, {'minGapS': 0.25, 'priority': True, 'rate': [0.97, 1.03]}),
    'skip': (skip, 3, -26, -15, {'minGapS': 0.4, 'rate': [0.94, 1.06]}),
    'dolphin': (dolphin, 3, -27, -18, {'minGapS': 2.5, 'rate': [0.97, 1.04], 'wet': 0.2}),
    'creak': (creak, 3, -29, -17, {'minGapS': 7, 'rate': [0.9, 1.05]}),
    'bells': (bells, 2, -27, -18, {'minGapS': 5, 'wet': 0.3}),
    'whale': (whale, 2, -24, -14, {'minGapS': 15, 'wet': 0.35}),
    'falcon': (falcon, 2, -28, -18, {'minGapS': 5, 'rate': [0.97, 1.03], 'wet': 0.35}),
}


# ── The ambience ───────────────────────────────────────────────────────────────
def looped(x, seconds, cross=3.0):
    """Lets the end of a stretch run into its own beginning."""
    n, k = int(seconds * SR), int(cross * SR)
    t = np.linspace(0, np.pi / 2, k)[:, None]
    y = x[:n].copy()
    y[:k] = x[:k] * np.sin(t) + x[n:n + k] * np.cos(t)
    return y


def bed_wind():
    """Warm wind over the dunes with a little sand running along the crests; computed here."""
    n = 32 * SR
    slow = lambda cycles, phase: np.sin(2 * np.pi * (cycles * np.arange(n) / n + phase))[:, None]
    bell = lambda f, centre, width: np.exp(-(np.log2(np.maximum(f, 1) / centre) / width) ** 2)
    wind = loop_noise(n, lambda f: bell(f, 260, 1.3), 1) * (1 + 0.28 * slow(2, 0.1) + 0.14 * slow(5, 0.6))
    whistle = loop_noise(n, lambda f: bell(f, 620, 0.35), 2) * (1 + 0.5 * slow(3, 0.35) + 0.3 * slow(7, 0.8))
    sand = loop_noise(n, lambda f: bell(f, 4200, 0.7), 3) * (1 + 0.6 * slow(3, 0.4) + 0.3 * slow(8, 0.15))
    return wind * 0.7 + whistle * 0.12 + sand * 0.05


def bed_ship():
    """On board: wood, ropes and canvas over the hiss of the runners."""
    x = take('bed-ship', 3.0, 38.5)
    x = sosfilt(butter(2, 70, 'high', fs=SR, output='sos'), x, axis=0)
    x = sosfilt(butter(3, 6500, 'low', fs=SR, output='sos'), x, axis=0)
    knee = 0.035
    x = np.where(np.abs(x) > knee, np.sign(x) * (knee + (knee * np.tanh((np.abs(x) - knee) / knee))), x)   # knocks stay soft
    return looped(x, 32)


def bed_storm():
    """The storm wall; heard only while the agent is at work."""
    x = sosfilt(butter(3, 5000, 'low', fs=SR, output='sos'), take('bed-storm', 2.0, 37.5), axis=0)
    return looped(x, 32)


# ── The music ──────────────────────────────────────────────────────────────────
# Every piece keeps its own beginning and its own ending. The middle is shortened where the piece repeats itself:
# (file, leave at, go on at, crossfade in seconds). The joint of the travelling piece lies exactly 40 bars apart.
SONGS = [
    ('sand-morning.flac', 99.89, 201.04, 2.5),
    ('sand-sailing.flac', 70.356, 171.394, 0.05),
    ('sand-night.flac', 68.41, 382.71, 1.5),
]


def song(path, leave, resume, cross):
    x = pack.decode(path)
    if not leave:
        return x
    n = int(cross * SR)
    i, j = int((leave - cross / 2) * SR), int((resume - cross / 2) * SR)
    t = np.linspace(0, np.pi / 2, n)[:, None]
    return np.concatenate([x[:i], x[i:i + n] * np.cos(t) + x[j:j + n] * np.sin(t), x[j + n:]])


# ── The pack ───────────────────────────────────────────────────────────────────
LICENSE = """AuraGo sand ship soundscape pack

The files of this pack have three origins. They contain no third-party recordings.

Codex sound tool generations. The effects of the chat and of the scene (enter, sent, start, received, done, error, flap,
thunder, lantern, skip, dolphin, creak, bells, whale, falcon) and the beds bed-ship.ogg and bed-storm.ogg were generated
with the sound tool of Codex for AuraGo, then cut, tuned, looped and levelled offline by
assets/chat-sandstorm/build_sounds.py.

YuE2 generations. The instrumental music (music-*.ogg) was generated for AuraGo on the maintainer's own computer with the
open model YuE2 and shortened and levelled by the same script.

Own work. The desert wind (bed-wind.ogg), the gusts under some effects and the whistles of the dolphins are computed by the
same script.

manifest.json records the size, SHA-256, length and loudness of every shipped file. The masters are not part of the
repository.
"""


BEDS = {'wind': (bed_wind, -28), 'ship': (bed_ship, -30), 'storm': (bed_storm, -26)}


def make(job):
    """Builds one file; runs in its own process. Returns its manifest entry."""
    kind, name, i, takes, songs, out = job
    pack.TAKES, files = Path(takes), {}
    if kind == 'bed':
        build, loudness = BEDS[name]
        pack.write(Path(out), f'bed-{name}', level(build(), loudness), 2, files)
    elif kind == 'music':
        path, *joint = SONGS[i]
        pack.write(Path(out), f'music-{i + 1}', level(song(Path(songs) / path, *joint), -18), 2, files)
    else:
        build, _, loudness, *_ = {**CHAT, **SCENE}[name]
        pack.write(Path(out), f'{name}-{i + 1}', level(build(i), loudness), 3, files)
    return files


def main():
    takes, songs, out = sys.argv[1:4]
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    jobs = [('music', '', i) for i in range(len(SONGS))] + [('bed', name, 0) for name in BEDS]
    jobs += [('effect', name, i) for table in (CHAT, SCENE) for name, row in table.items() for i in range(row[1])]
    files = {}
    with ProcessPoolExecutor(4) as pool:
        for made in pool.map(make, [(*job, takes, songs, str(out)) for job in jobs]):
            files.update(made)
    for old in out.glob('*.ogg'):
        if old.name not in files:
            old.unlink()
    tracks = [{'src': f'music-{i + 1}.ogg', 'seconds': round(files[f'music-{i + 1}.ogg']['seconds'])} for i in range(len(SONGS))]
    events = {prefix + name: {'src': [f'{name}-{i + 1}.ogg' for i in range(count)], 'gainDb': gain, 'wet': 0.14, **extra}
              for prefix, table in (('', CHAT), ('scene:', SCENE)) for name, (_, count, _, gain, extra) in table.items()}
    manifest = {
        'schema': 1, 'id': 'sandstorm', 'gainDb': 8, 'sceneGapS': 0.18,
        'space': {'decayS': 2.4, 'lowpassHz': 3600, 'wet': 0.18},
        'beds': [
            {'id': 'wind', 'src': 'bed-wind.ogg', 'gainDb': -12, 'busyDb': 2, 'lfo': {'depthDb': 3, 'periodS': 53}},
            {'id': 'ship', 'src': 'bed-ship.ogg', 'gainDb': -12, 'busyDb': 1, 'lfo': {'depthDb': 2, 'periodS': 37}},
            {'id': 'storm', 'src': 'bed-storm.ogg', 'gainDb': -14, 'busyOnly': True},
        ],
        'music': {'gainDb': -13, 'fadeS': 6, 'gapS': [15, 45], 'order': 'shuffle', 'tracks': tracks},
        'events': events,
        'busy': {'attackS': 2.5, 'releaseS': 6},
        'license': 'LICENSE.txt', 'files': files,
    }
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
    (out / 'LICENSE.txt').write_text(LICENSE, encoding='utf-8', newline='\n')
    print(f"total {sum(f['bytes'] for f in files.values())} bytes, {len(files)} files")


if __name__ == '__main__':
    main()
