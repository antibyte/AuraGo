"""Cuts and levels the sounds of the Dark Sun chat theme and writes the finished soundscape pack.

usage: python build_sounds.py <takes directory> <songs directory> <pack directory>
  takes   one folder per sound (sent, ignite, ...) holding the WAV file of the sound tool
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
SR, take, pitched, fade, onset, level = pack.SR, pack.take, pack.pitched, pack.fade, pack.onset, pack.level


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


# ── The chat ───────────────────────────────────────────────────────────────────
def enter(i):
    """The great gong of the observatory, and the rings begin to turn under it."""
    tune = (0, -2)[i]
    return mix((0, 0.9, dying(cut('enter', 0.24, 8.0, tune, low=45, top=6500, tail=3.0), 3.4)),
               (0.5, 0.26, cut('rings', 0.34, 4.4, tune, low=110, top=5000, head=0.3, tail=1.6)))


def sent(i):
    """A tongue of flame runs away with the message."""
    return cut('sent', 0.36, 2.6, (0, 2, -2)[i], low=90, top=7500, head=0.03, tail=1.1)


def start(i):
    """The lock of the great ring opens and the ratchet clicks."""
    tune = (0, -2, 1)[i]
    return mix((0, 0.85, dying(soft(cut('start', 0.235, 1.5, tune - 4, low=70, top=3600, head=0.012, tail=0.7), 2.6), 0.45)),
               (0.32, 0.30, cut('start', (2.5, 3.08, 2.5)[i], (3.4, 4.1, 3.4)[i], tune, low=140, top=5200, head=0.03, tail=0.35)))


def received(i):
    """Singing bowls answer with a short phrase."""
    return dying(tidy(onset(pitched(take('received', 0.8, 6.6), (0, 2, -3)[i])), low=80, top=6500, tail=2.4), 2.6)


def done(i):
    """The rings stand in line: one gentle bell with a shimmer."""
    return dying(cut('done', 0.0, 5.0, (0, 2, -3)[i], low=90, top=8000, head=0.01, tail=2.2), 2.4)


def error(i):
    """The ground gives a dull blow and stones fall."""
    return cut('error', 0.03, 2.9, (0, -2)[i], low=42, top=4200, tail=0.7)


# ── The scene ──────────────────────────────────────────────────────────────────
def lens(i):
    """A ray of the corona falls into the lens."""
    a, b, tune = ((0.3, 3.9, 0), (2.2, 6.0, 2), (0.3, 3.9, -3))[i]
    return cut('beam', a, b, tune, low=120, top=6500, head=0.35, tail=1.5)


def ravens(i):
    """Ravens call from the rocks, wing beats close behind."""
    a, b = ((0.2, 1.55), (4.18, 5.65))[i]
    call = cut('ravens2', a, b, (0, -1)[i], low=320, top=5200, head=0.03, tail=0.2)
    return mix((0, 0.8, call), (0.55, 0.16, call[:, ::-1]), (0.1, 0.30, cut('ravens', 0.4, 1.9, 0, low=140, top=4200, head=0.1, tail=0.5)))


def rings(i):
    """Tons of bronze start to move and lock."""
    return cut('rings', 0.34, 4.6, (0, -3, 2)[i], low=80, top=5500, head=0.05, tail=1.8)


def ember(i):
    """A glowing ember flies by."""
    a, b = ((1.6, 2.7), (2.3, 3.4), (2.9, 4.1))[i]
    return cut('spark', a, b, (0, 2, -1)[i], low=260, top=8000, head=0.12, tail=0.5)


def ignite(i):
    """The oil in the bowl catches fire."""
    return cut('ignite', 0.38, (3.0, 2.4, 3.6)[i], (0, 2, -2)[i], low=60, top=6000, tail=1.2)


def hiss(i):
    """A bowl goes out."""
    a, b = ((0.24, 2.3), (2.6, 5.2))[i]
    return dying(cut('hiss', a, b, (-4, -6)[i], low=220, top=6000, head=0.03, tail=1.2), 1.1)


def diamond(i):
    """The first bead of sunlight breaks through."""
    return cut('diamond', 0.5, 6.6, (0, 2, -3)[i], low=110, top=9000, head=0.05, tail=2.4)


def eruption(i):
    """The sun throws out its fire: far, deep and long."""
    return cut('eruption', 0.05, 7.6, (0, -2)[i], low=36, top=2600, tail=3.0)


def comet(i):
    return cut('comet', 0.4, 5.6, (0, -3)[i], low=220, top=7500, head=0.9, tail=2.6)


def lava(i):
    a, b = ((0.86, 1.75), (2.42, 3.5), (4.34, 5.4), (6.14, 7.6))[i]
    return cut('bubble', a, b, (0, -2, 0, -1)[i], low=50, top=3200, head=0.01, tail=0.3)


# name: (builder, variations, file loudness, manifest gain, extra fields)
CHAT = {
    'enter': (enter, 2, -22, -11, {'wet': 0.24}),
    'sent': (sent, 3, -24, -13, {'rate': [0.97, 1.03], 'wet': 0.12}),
    'start': (start, 3, -25, -14, {'rate': [0.97, 1.03], 'wet': 0.18}),
    'received': (received, 3, -23, -12, {'wet': 0.22}),
    'done': (done, 3, -24, -13, {'rate': [0.99, 1.01], 'wet': 0.28}),
    'error': (error, 2, -22, -12, {'rate': [0.97, 1.03]}),
}
SCENE = {
    'lens': (lens, 3, -28, -17, {'minGapS': 2, 'wet': 0.3}),
    'ravens': (ravens, 2, -29, -18, {'minGapS': 5, 'rate': [0.95, 1.05], 'wet': 0.34}),
    'rings': (rings, 3, -27, -16, {'minGapS': 5, 'rate': [0.97, 1.03], 'wet': 0.26}),
    'ember': (ember, 3, -30, -18, {'minGapS': 0.5, 'rate': [0.94, 1.08]}),
    'ignite': (ignite, 3, -24, -13, {'minGapS': 0.3, 'priority': True, 'rate': [0.95, 1.05]}),
    'hiss': (hiss, 2, -26, -15, {'minGapS': 0.5, 'priority': True, 'rate': [0.96, 1.05]}),
    'diamond': (diamond, 3, -25, -14, {'minGapS': 3, 'priority': True, 'wet': 0.32}),
    'eruption': (eruption, 2, -23, -12, {'minGapS': 4, 'priority': True, 'wet': 0.2}),
    'comet': (comet, 2, -31, -20, {'minGapS': 20, 'wet': 0.3}),
    'lava': (lava, 4, -28, -18, {'minGapS': 3, 'rate': [0.92, 1.08]}),
}


# ── The ambience ───────────────────────────────────────────────────────────────
LOOP = 32


def looped(x, cross=3.0):
    """Lets the end of a stretch run into its own beginning."""
    n, k = int(LOOP * SR), int(cross * SR)
    t = np.linspace(0, np.pi / 2, k)[:, None]
    y = x[:n].copy()
    y[:k] = x[:k] * np.sin(t) + x[n:n + k] * np.cos(t)
    return y


def soft(x, times=2.2):
    """Rounds off single loud moments, so that a loop stays in the background."""
    knee = times * np.sqrt((x ** 2).mean())
    return np.where(np.abs(x) > knee, np.sign(x) * (knee + knee * np.tanh((np.abs(x) - knee) / knee)), x)


def bed(folder, start, low, top, times):
    x = take(folder, start, start + LOOP + 3.2)
    x = sosfilt(butter(2, low, 'high', fs=SR, output='sos'), x - x.mean(0), axis=0)
    x = sosfilt(butter(3, top, 'low', fs=SR, output='sos'), x, axis=0)
    return looped(soft(x, times))


# ── The music ──────────────────────────────────────────────────────────────────
# Every piece keeps its own beginning and its own ending. A long piece may be shortened where it repeats itself:
# (file, leave at, go on at, crossfade in seconds).
SONGS = [
    ('umbra-noon.flac', 118.00, 178.19, 2.0),
    ('umbra-rings.flac', 82.90, 220.82, 2.0),
    ('umbra-stars.flac', 162.59, 277.39, 2.0),
]


def song(path, leave, resume, cross):
    x = pack.decode(path)
    if not leave:
        return fade(x, 0.02, 0.3)
    n = int(cross * SR)
    i, j = int((leave - cross / 2) * SR), int((resume - cross / 2) * SR)
    t = np.linspace(0, np.pi / 2, n)[:, None]
    return fade(np.concatenate([x[:i], x[i:i + n] * np.cos(t) + x[j:j + n] * np.sin(t), x[j + n:]]), 0.02, 0.3)


# ── The pack ───────────────────────────────────────────────────────────────────
LICENSE = """AuraGo Dark Sun observatory soundscape pack

The files of this pack have two origins. They contain no third-party recordings.

Codex sound tool generations. The effects of the chat and of the scene (enter, sent, start, received, done, error, lens,
ravens, rings, ember, ignite, hiss, diamond, eruption, comet, lava) and the beds bed-lava.ogg, bed-fire.ogg, bed-night.ogg
and bed-gears.ogg were generated with the sound tool of Codex for AuraGo, then cut, tuned, looped and levelled offline by
assets/chat-dark-sun/build_sounds.py.

YuE2 generations. The instrumental music (music-*.ogg) was generated for AuraGo on the maintainer's own computer with the
open model YuE2; the pieces are shortened inside and levelled by the same script.

manifest.json records the size, SHA-256, length and loudness of every shipped file. The masters are not part of the
repository.
"""


BEDS = {
    'lava': (lambda: bed('bed-lava', 2.0, 40, 3600, 2.6), -29),
    'fire': (lambda: bed('bed-fire', 2.0, 110, 6500, 2.6), -32),
    'night': (lambda: bed('bed-night4', 2.0, 70, 5500, 3.0), -31),
    'gears': (lambda: bed('bed-gears', 2.0, 120, 5500, 2.4), -32),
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
    events = {prefix + name: {'src': [f'{name}-{i + 1}.ogg' for i in range(count)], 'gainDb': gain, 'wet': 0.16, **extra}
              for prefix, table in (('', CHAT), ('scene:', SCENE)) for name, (_, count, _, gain, extra) in table.items()}
    manifest = {
        'schema': 1, 'id': 'dark-sun', 'gainDb': 8, 'sceneGapS': 0.18,
        'space': {'decayS': 3.2, 'lowpassHz': 3400, 'wet': 0.2},
        'beds': [
            {'id': 'lava', 'src': 'bed-lava.ogg', 'gainDb': -12, 'lfo': {'depthDb': 3, 'periodS': 53}},
            {'id': 'fire', 'src': 'bed-fire.ogg', 'gainDb': -15, 'lfo': {'depthDb': 2, 'periodS': 37}},
            {'id': 'night', 'src': 'bed-night.ogg', 'gainDb': -12, 'hours': [20.1, 5.5], 'lfo': {'depthDb': 2, 'periodS': 67}},
            {'id': 'gears', 'src': 'bed-gears.ogg', 'gainDb': -14, 'busyOnly': True},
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
