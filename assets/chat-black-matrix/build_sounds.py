"""Cuts and levels the sounds of the Black Matrix chat theme and writes the finished soundscape pack.

usage: python build_sounds.py <takes directory> <songs directory> <pack directory>
  takes   one folder per sound (sent, clear, ...) holding the WAV file of the sound tool
  songs   the finished pieces named in SONGS (FLAC)
Writes the Ogg files, manifest.json and LICENSE.txt. Needs numpy, scipy and ffmpeg; the same inputs give the same files.
The measuring and shaping helpers are those of the 8-bit pack (assets/chat-8bit/build_sounds.py).
The key of the theme is G major: the piano answers in G, the shimmer of the opening city stands in D.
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
SR, take, pitched, fade, level = pack.SR, pack.take, pack.pitched, pack.fade, pack.level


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


def dying(x, seconds):
    """Lets a long ringing sound die away sooner."""
    return x * np.exp(-np.arange(len(x)) / SR / seconds)[:, None]


def soft(x, times=2.2):
    """Rounds off single loud moments, so that a loop stays in the background."""
    knee = times * np.sqrt((x ** 2).mean())
    return np.where(np.abs(x) > knee, np.sign(x) * (knee + knee * np.tanh((np.abs(x) - knee) / knee)), x)


def hum(start, seconds, a, b, shape, top=1500, low=45):
    """The hum of a neon tube whose pitch glides from a to b; shape lists (second, level)."""
    x = take('bed-neon', start, start + seconds * max(a, b) + 1)
    t = np.arange(int(seconds * SR)) / SR
    place = np.cumsum(a * (b / a) ** np.minimum(1, t / (0.75 * seconds)))
    y = np.stack([np.interp(place, np.arange(len(x)), x[:, side]) for side in (0, 1)], 1)
    return tidy(y, low=low, top=top, head=0.02, tail=0.3) * np.interp(t, *zip(*shape))[:, None]


# ── The chat ───────────────────────────────────────────────────────────────────
def enter(i):
    """The umbrella snaps open, and the city shimmers up behind the rain."""
    return mix((0, 0.62, cut('umbrella', 6.18, 6.86, (0, -2)[i], low=90, top=6500, tail=0.2)),
               (0.42, 0.8, cut('clear', 2.7, 8.2, (0, -7)[i], low=110, top=6500, head=0.35, tail=2.4)))


def sent(i):
    """The letters run up into the code."""
    return cut('sent', 0.36, 2.7, (0, 2, -3)[i], low=220, top=8500, head=0.03, tail=0.9)


def start(i):
    """The code turns over like the board of a railway station."""
    a, b, tune = ((0.0, 0.46, 0), (5.13, 5.66, -1), (7.86, 8.3, 1))[i]
    late = ((2.55, 2.96), (0.0, 0.46), (5.13, 5.66))[i]
    return mix((0, 0.85, cut('start', a, b, tune, low=140, top=6500, tail=0.1)), (0.30, 0.40, cut('start', *late, tune - 2, low=180, top=4200, tail=0.12)))


def received(i):
    """A warm electric piano answers with a broken chord."""
    a, tune = ((0.16, 0), (0.16, -5), (0.86, 0))[i]
    return dying(cut('received', a, 6.8, tune, low=70, top=7000, head=0.004, tail=2.4), 2.8)


def done(i):
    """A quiet bowl."""
    return dying(cut('done', 0.36, 4.2, (2, -5, -3)[i], low=90, top=8000, head=0.01, tail=1.8), 2.2)


def error(i):
    """The current stumbles and buzzes in the wires."""
    return cut('error', 0.93, (3.6, 2.9)[i], (0, -2)[i], low=55, top=4600, head=0.01, tail=0.6)


# ── The scene ──────────────────────────────────────────────────────────────────
def sign(i):
    """A neon tube pings twice and lights up."""
    a, tune = ((0.33, 0), (1.06, -2), (0.33, 2))[i]
    return mix((0, 0.8, cut('sign2', a, a + 0.72, tune, low=300, top=7500, head=0.02, tail=0.12)),
               (0.36, 0.26, hum(6 + 4 * i, 1.3, 3.4, 3.6, [(0, 0), (0.06, 0.8), (0.12, 0.1), (0.2, 1), (0.6, 0.55), (1.3, 0)], 4200, 260)))


def fuse(i):
    """The fuse of a sign blows."""
    a, b = ((0.04, 0.74), (1.78, 2.64), (5.18, 6.1))[i]
    return mix((0, 0.8, cut('fuse2', a, b, (-3, -4, -2)[i], low=110, top=6000, head=0.003, tail=0.25)),
               (0, 0.45, hum(12 + 3 * i, 0.9, 2.2, 0.8, [(0, 1), (0.25, 0.7), (0.9, 0)], 2200)))


def clear(i):
    """The code opens: a shimmer that grows out of the rain and hangs over the city."""
    return cut('clear', 2.3, 9.3, (0, 5, -7)[i], low=110, top=9000, head=0.4, tail=3.2)


def blackout(i):
    """The great switch falls and the current runs down."""
    return mix((0, 0.85, dying(cut('blackout2', 0.08, 2.6, (-2, -4)[i], low=40, top=3400, tail=1.0), 0.42)),
               (0.05, 0.62, hum(3 + 8 * i, 3.0, 1.6, 0.42, [(0, 1), (1.2, 0.8), (3.0, 0)])))


def power(i):
    """The switch closes, and house by house the current comes back."""
    return mix((0, 0.8, dying(cut('power2', 0.97, 2.4, (0, -2)[i], low=45, top=3800, tail=0.6), 0.36)),
               (0.05, 0.5, hum(20 + 6 * i, 3.4, 0.45, 1.6, [(0, 0.15), (1.8, 1), (2.4, 0.8), (3.4, 0)])),
               (1.5, 0.22, cut('sign2', 0.33, 1.05, -1, low=250, top=6000, head=0.02, tail=0.12)))


def metro(i):
    """The elevated train rolls over the viaduct."""
    a, b = ((0.6, 11.4), (3.2, 13.4))[i]
    return cut('train2', a, b, (0, -1)[i], low=48, top=2900, head=2.2, tail=3.4)


def storm(i):
    """Thunder far behind the houses."""
    a, b = ((1.4, 9.4), (4.6, 10.7))[i]
    return cut('thunder', a, b, (-2, -4)[i], low=36, top=2200, head=0.25, tail=2.8)


def cat(i):
    a, b = ((2.34, 3.7), (5.3, 6.6))[i]
    return cut('cat', a, b, (0, -1)[i], low=240, top=6500, head=0.03, tail=0.25)


def car(i):
    """Tyres hiss over the wet street."""
    return cut('car2', (3.3, 3.9)[i], (8.8, 8.2)[i], (0, 2)[i], low=90, top=5200, head=1.6, tail=2.0)


def airship(i):
    return cut('airship', (3.6, 4.6)[i], (11.0, 11.4)[i], (0, 2)[i], low=45, top=1300, head=2.2, tail=2.6)


def pigeons(i):
    return cut('pigeons', 0.6, 2.5, (0, 2)[i], low=300, top=6500, head=0.06, tail=0.4)


def tower(i):
    """The clock over the roofs strikes the full hour."""
    return dying(cut('tower', 1.7, 7.7, (-5, -5)[i], low=55, top=(3000, 2200)[i], tail=2.6), 2.4)


def drip(i):
    """A drop from the gutter falls into the puddle."""
    a, b = ((0.16, 0.56), (5.88, 6.32), (0.16, 0.56), (5.88, 6.32))[i]
    return cut('drip2', a, b, (0, 0, 4, -3)[i], low=180, top=6500, tail=0.08)


# name: (builder, variations, file loudness, manifest gain, extra fields)
CHAT = {
    'enter': (enter, 2, -24, -13, {'wet': 0.24}),
    'sent': (sent, 3, -26, -15, {'rate': [0.98, 1.02], 'wet': 0.2}),
    'start': (start, 3, -27, -16, {'rate': [0.96, 1.04], 'wet': 0.16}),
    'received': (received, 3, -23, -12, {'wet': 0.22}),
    'done': (done, 3, -25, -14, {'wet': 0.28}),
    'error': (error, 2, -24, -14, {'rate': [0.97, 1.03]}),
}
SCENE = {
    'sign': (sign, 3, -27, -15, {'minGapS': 0.3, 'priority': True, 'rate': [0.95, 1.06]}),
    'fuse': (fuse, 3, -25, -14, {'minGapS': 0.3, 'priority': True, 'rate': [0.95, 1.05]}),
    'clear': (clear, 3, -26, -15, {'minGapS': 3, 'priority': True, 'wet': 0.32}),
    'blackout': (blackout, 2, -22, -12, {'minGapS': 3, 'priority': True, 'wet': 0.24}),
    'power': (power, 2, -24, -14, {'minGapS': 3, 'priority': True, 'wet': 0.24}),
    'metro': (metro, 2, -27, -17, {'minGapS': 8, 'rate': [0.97, 1.03], 'wet': 0.2}),
    'storm': (storm, 2, -25, -15, {'minGapS': 6, 'rate': [0.94, 1.04], 'wet': 0.28}),
    'cat': (cat, 2, -30, -19, {'minGapS': 5, 'rate': [0.97, 1.05], 'wet': 0.24}),
    'car': (car, 2, -28, -18, {'minGapS': 5, 'rate': [0.95, 1.05]}),
    'airship': (airship, 2, -29, -19, {'minGapS': 20, 'wet': 0.24}),
    'pigeons': (pigeons, 2, -28, -18, {'minGapS': 5, 'rate': [0.94, 1.06]}),
    'tower': (tower, 2, -27, -16, {'minGapS': 60, 'wet': 0.34}),
}
RANDOM = {'drip': (drip, 4, -30, 0, {})}


# ── The ambience ───────────────────────────────────────────────────────────────
LOOP = 32


def looped(x, cross=3.0):
    """Lets the end of a stretch run into its own beginning."""
    n, k = int(LOOP * SR), int(cross * SR)
    t = np.linspace(0, np.pi / 2, k)[:, None]
    y = x[:n].copy()
    y[:k] = x[:k] * np.sin(t) + x[n:n + k] * np.cos(t)
    return y


def bed(folder, start, low, top, times):
    x = take(folder, start, start + LOOP + 3.2)
    x = sosfilt(butter(2, low, 'high', fs=SR, output='sos'), x - x.mean(0), axis=0)
    x = sosfilt(butter(3, top, 'low', fs=SR, output='sos'), x, axis=0)
    return looped(soft(x, times))


def flaps():
    """Many small boards turn over far away: the code at work. Composed from the single flaps of the chat sound."""
    dice, n = np.random.default_rng(7), int(LOOP * SR)
    single = [cut('start', a, b, tune, low=260, top=3400, tail=0.12) for a, b in ((0.0, 0.46), (2.55, 2.96), (5.13, 5.66), (7.86, 8.3)) for tune in (-5, -2, 1)]
    y, at = np.zeros((n, 2)), 0.0
    while at < LOOP - 0.05:
        x = single[dice.integers(len(single))].mean(1) * 10 ** (dice.uniform(-16, 0) / 20)
        side = dice.uniform(0.15, 0.85)
        place = (int(at * SR) + np.arange(len(x))) % n
        y[place, 0] += x * np.cos(side * np.pi / 2)
        y[place, 1] += x * np.sin(side * np.pi / 2)
        at += dice.exponential(0.20) + 0.045
    for delay, share in ((0.031, 0.30), (0.067, 0.22), (0.113, 0.15), (0.181, 0.10)):          # the big hall around it
        y += share * np.roll(y[:, ::-1], int(delay * SR), axis=0)
    low = bed('bed-neon', 2.0, 45, 420, 2.0)
    return soft(y / np.sqrt((y ** 2).mean()) + 0.55 * low / np.sqrt((low ** 2).mean()), 3.2)


# ── The music ──────────────────────────────────────────────────────────────────
# Every piece keeps its own beginning and its own ending. It is shortened where it repeats itself:
# (file, leave at, go on at, crossfade in seconds, fade at the end).
SONGS = [
    ('rain-trumpet-a.flac', 132.55, 147.912, 0.6, 4.0),
    ('rain-piano-b.flac', 155.20, 220.492, 1.2, 0.5),
    ('rain-trumpet-b.flac', 42.85, 72.366, 0.8, 0.5),
]


def song(path, leave, resume, cross, end):
    x = pack.decode(path)
    n = int(cross * SR)
    i, j = int((leave - cross / 2) * SR), int((resume - cross / 2) * SR)
    t = np.linspace(0, np.pi / 2, n)[:, None]
    return fade(np.concatenate([x[:i], x[i:i + n] * np.cos(t) + x[j:j + n] * np.sin(t), x[j + n:]]), 0.02, end)


# ── The pack ───────────────────────────────────────────────────────────────────
LICENSE = """AuraGo Black Matrix city soundscape pack

The files of this pack have two origins. They contain no third-party recordings.

Codex sound tool generations. The effects of the chat and of the scene (enter, sent, start, received, done, error, sign,
fuse, clear, blackout, power, metro, storm, cat, car, airship, pigeons, tower, drip) and the beds bed-rain.ogg,
bed-gutter.ogg, bed-city.ogg and bed-flaps.ogg were generated with the sound tool of Codex for AuraGo, then cut, tuned,
combined, looped and levelled offline by assets/chat-black-matrix/build_sounds.py.

YuE2 generations. The instrumental music (music-*.ogg) was generated for AuraGo on the maintainer's own computer with the
open model YuE2; the pieces are shortened inside and levelled by the same script.

manifest.json records the size, SHA-256, length and loudness of every shipped file. The masters are not part of the
repository.
"""


BEDS = {
    'rain': (lambda: bed('bed-rain', 2.0, 120, 6800, 2.8), -29),
    'gutter': (lambda: bed('bed-gutter', 2.0, 160, 5200, 2.6), -32),
    'city': (lambda: bed('bed-city', 2.0, 90, 1800, 2.4), -31),
    'flaps': (flaps, -31),
}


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
        build, _, loudness, *_ = {**CHAT, **SCENE, **RANDOM}[name]
        pack.write(Path(out), f'{name}-{i + 1}', level(build(i), loudness), 3, files)
    return files


def main():
    takes, songs, out = sys.argv[1:4]
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    jobs = [('music', '', i) for i in range(len(SONGS))] + [('bed', name, 0) for name in BEDS]
    jobs += [('effect', name, i) for table in (CHAT, SCENE, RANDOM) for name, row in table.items() for i in range(row[1])]
    files = {}
    with ProcessPoolExecutor(4) as pool:
        for made in pool.map(make, [(*job, takes, songs, str(out)) for job in jobs]):
            files.update(made)
    for old in out.glob('*.ogg'):
        if old.name not in files:
            old.unlink()
    tracks = [{'src': f'music-{i + 1}.ogg', 'seconds': round(files[f'music-{i + 1}.ogg']['seconds'])} for i in range(len(SONGS))]
    events = {prefix + name: {'src': [f'{name}-{i + 1}.ogg' for i in range(count)], 'gainDb': gain, 'wet': 0.16, **extra}
              for prefix, table in (('', CHAT), ('scene:', SCENE)) for name, (_, count, _, gain, extra) in table.items()}
    manifest = {
        'schema': 1, 'id': 'black-matrix', 'gainDb': 8, 'sceneGapS': 0.18,
        'space': {'decayS': 2.4, 'lowpassHz': 3600, 'wet': 0.2},
        'beds': [
            {'id': 'rain', 'src': 'bed-rain.ogg', 'gainDb': -12, 'lfo': {'depthDb': 3, 'periodS': 59}},
            {'id': 'gutter', 'src': 'bed-gutter.ogg', 'gainDb': -17, 'lfo': {'depthDb': 3, 'periodS': 43}},
            {'id': 'city', 'src': 'bed-city.ogg', 'gainDb': -13, 'hours': [5.5, 22.5], 'lfo': {'depthDb': 2, 'periodS': 71}},
            {'id': 'flaps', 'src': 'bed-flaps.ogg', 'gainDb': -16, 'busyOnly': True},
        ],
        'random': [
            {'id': 'drip', 'src': [f'drip-{i + 1}.ogg' for i in range(4)], 'everyS': [7, 26], 'gainDb': [-24, -18], 'pan': [-0.8, 0.8], 'rate': [0.9, 1.12], 'wet': 0.34},
        ],
        'music': {'gainDb': -13, 'fadeS': 6, 'gapS': [15, 45], 'order': 'shuffle', 'tracks': tracks},
        'events': events,
        'busy': {'attackS': 1.6, 'releaseS': 3},
        'license': 'LICENSE.txt', 'files': files,
    }
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
    (out / 'LICENSE.txt').write_text(LICENSE, encoding='utf-8', newline='\n')
    print(f"total {sum(f['bytes'] for f in files.values())} bytes, {len(files)} files")


if __name__ == '__main__':
    main()
