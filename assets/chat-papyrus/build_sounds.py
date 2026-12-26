"""Cuts and levels the sounds of the Papyrus chat theme and writes the finished soundscape pack.

usage: python build_sounds.py <takes directory> <songs directory> <pack directory>
  takes   one folder per sound (sent, harp, ...) holding the WAV file of the sound tool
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


def thump(hz, seconds):
    """A soft low push of the hand, computed here."""
    t = np.arange(int(seconds * SR)) / SR
    sweep = hz * (1 + 0.7 * np.exp(-t * 38))
    y = np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.exp(-t / (seconds / 5)) * np.minimum(1, t / 0.004)
    return fade(np.stack([y, y], 1), 0.001, 0.04)


# ── The chat ───────────────────────────────────────────────────────────────────
def enter(i):
    """A scroll is unrolled, a sistrum shimmers, the harp plays a chord."""
    return cut('enter', 0.47, 6.9, (0, -2)[i], low=60, top=8000, tail=2.0)


def sent(i):
    """The ibis takes off with the letter: wide feathery wing beats that leave."""
    return tidy(pitched(onset(take('sent4', 0.84, 3.3)), (0, 1.5, -1.5)[i]), low=90, top=8000, tail=0.8)


def start(i):
    """The old sheet is unrolled a little further."""
    a, b, tune = ((3.84, 4.76, 0), (0.95, 2.2, 0), (7.42, 8.38, -1))[i]
    return cut('start', a, b, tune, low=120, top=7000, head=0.02, tail=0.2)


def received(i):
    """A short phrase on the arched harp."""
    a, b, tune = ((0.0, 4.75, 0), (5.88, 9.95, 0), (0.0, 4.75, 2))[i]
    return tidy(onset(pitched(take('received', a, b), tune)), low=70, top=7500, tail=1.4)


def done(i):
    """One soft harp note under a shake of the sistrum."""
    tune = (0, 2, -2)[i]
    return mix((0, 0.8, cut('done', 0.0, 3.4, tune, low=120, top=8000, tail=1.2)), (0.05, 0.34, cut('gild', 0.0, 0.95, tune, low=300, tail=0.4)))


def error(i):
    """The ink pot tips over and the ink glugs out."""
    a, b, tune = ((0.12, 1.05, -2), (7.8, 8.7, -1))[i]
    return cut('error2', a, b, tune, low=70, top=6500, tail=0.25)


# ── The scene ──────────────────────────────────────────────────────────────────
def seal(i):
    """The stamp is pressed onto the sheet."""
    a, b = ((3.9, 4.2), (2.38, 2.7), (5.62, 5.95))[i]
    return mix((0, 0.62, cut('stamp', a, b, -3, low=60, top=4500, tail=0.1)), (0.004, 0.70, thump((74, 70, 78)[i], 0.34)))


def pen(i):
    a, b = ((4.84, 5.42), (3.14, 3.66), (6.94, 7.42), (1.02, 1.5))[i]
    return cut('write', a, b, -2, low=250, top=6000, head=0.02, tail=0.1)


def gift(i):
    tune = (0, 5, -3)[i]
    return mix((0, 0.8, cut('gild', 0.0, 0.95, tune, low=200, tail=0.45)), (0, 0.5, cut('stamp', 0.7, 0.92, -6, low=90, top=1400, tail=0.1)))


def procession(i):
    a, b, tune = ((0.07, 1.3, 0), (2.08, 3.3, 0), (0.07, 1.3, -2))[i]
    return cut('steps', a, b, tune, low=90, top=5000, tail=0.15)


def hippo(i):
    a, b = ((2.97, 3.75), (6.25, 7.15), (9.8, 10.7))[i]
    return cut('hippo', a, b, -2, low=45, top=5000, head=0.01, tail=0.3)


def splash(i):
    a, b = ((0.08, 1.0), (2.33, 3.0), (7.66, 8.5))[i]
    return cut('splash', a, b, 0, low=120, top=7000, tail=0.25)


def far(x, first=0.36, share=0.2):
    """Two soft answers from the other bank."""
    return mix((0, 0.8, x), (first, 0.8 * share, x[:, ::-1]), (first * 2.1, 0.8 * share * 0.45, x))


def ibis(i):
    """A small flock calls, one bird after the other."""
    call = lambda tune: cut('ibis2', 0.61, 1.16, tune, low=350, top=4200, head=0.01, tail=0.12)
    one, two, three, gap = ((2, 5, 3, 0.62), (4, 1, 6, 0.48))[i]
    return far(mix((0, 0.8, call(one)), (gap, 0.55, call(two)), (gap * 1.9, 0.62, call(three))), 0.5, 0.16)


def frog(i):
    a, b = ((0.09, 0.56), (2.88, 3.52), (5.1, 5.96), (8.08, 8.55))[i]
    return cut('frog2', a, b, 0, low=180, top=5500, head=0.02, tail=0.1)


def cat(i):
    a, b = ((0.25, 1.3), (2.24, 3.45), (4.96, 6.0))[i]
    return cut('cat', a, b, 1, low=220, top=8000, head=0.02, tail=0.2)


def startle(i):
    a, b = ((0.22, 1.45), (5.1, 6.55))[i]
    return cut('cathiss2', a, b, 2, low=250, top=8000, head=0.01, tail=0.2)


def oars(i):
    a, b, tune = ((0.9, 1.9, 0), (6.0, 7.3, 0), (0.9, 1.9, -2))[i]
    return cut('oar', a, b, tune, low=90, top=6000, head=0.03, tail=0.3)


def scarab(i):
    a, b = ((0.6, 2.3), (3.0, 4.9))[i]
    return cut('scarab', a, b, 2, low=400, top=7000, head=0.2, tail=0.5)


def harp(i):
    """The musicians on their boat, heard over the water."""
    return far(cut('harp', 0.0, 3.4, (0, -5, -2)[i], low=160, top=3400, head=0.02, tail=1.0), 0.29, 0.16)


def spill(i):
    a, b = ((3.68, 4.6), (7.8, 8.7))[i]
    return cut('error2', a, b, 3, low=120, top=6000, tail=0.2)


# name: (builder, variations, file loudness, manifest gain, extra fields)
CHAT = {
    'enter': (enter, 2, -22, -11, {'wet': 0.2}),
    'sent': (sent, 3, -23, -12, {'rate': [0.97, 1.03], 'wet': 0.1}),
    'start': (start, 3, -25, -14, {'rate': [0.96, 1.04]}),
    'received': (received, 3, -22, -11, {'wet': 0.2}),
    'done': (done, 3, -25, -14, {'rate': [0.99, 1.01], 'wet': 0.25}),
    'error': (error, 2, -22, -11, {'rate': [0.97, 1.03]}),
}
SCENE = {
    'seal': (seal, 3, -24, -12, {'minGapS': 0.5, 'priority': True, 'rate': [0.97, 1.03]}),
    'pen': (pen, 4, -30, -19, {'minGapS': 1.6, 'rate': [0.94, 1.08]}),
    'gift': (gift, 3, -25, -14, {'minGapS': 0.3, 'priority': True, 'wet': 0.22}),
    'procession': (procession, 3, -28, -17, {'minGapS': 2.5, 'rate': [0.95, 1.05]}),
    'spill': (spill, 2, -25, -14, {'minGapS': 0.6, 'priority': True, 'rate': [0.97, 1.04]}),
    'startle': (startle, 2, -25, -15, {'minGapS': 4, 'priority': True, 'rate': [0.98, 1.05]}),
    'hippo': (hippo, 3, -25, -16, {'minGapS': 12, 'rate': [0.95, 1.04]}),
    'splash': (splash, 3, -27, -17, {'minGapS': 1.5, 'rate': [0.94, 1.08]}),
    'ibis': (ibis, 2, -28, -18, {'minGapS': 8, 'rate': [0.97, 1.03], 'wet': 0.32}),
    'frog': (frog, 4, -28, -18, {'minGapS': 3, 'rate': [0.95, 1.06]}),
    'cat': (cat, 3, -27, -18, {'minGapS': 9, 'rate': [0.98, 1.04]}),
    'oars': (oars, 3, -28, -17, {'minGapS': 6, 'rate': [0.95, 1.05]}),
    'scarab': (scarab, 2, -31, -20, {'minGapS': 8, 'rate': [0.96, 1.05]}),
    'harp': (harp, 3, -27, -18, {'minGapS': 25, 'wet': 0.35}),
}


# ── The ambience ───────────────────────────────────────────────────────────────
def looped(x, seconds, cross=3.0):
    """Lets the end of a stretch run into its own beginning."""
    n, k = int(seconds * SR), int(cross * SR)
    t = np.linspace(0, np.pi / 2, k)[:, None]
    y = x[:n].copy()
    y[:k] = x[:k] * np.sin(t) + x[n:n + k] * np.cos(t)
    return y


def soft(x, times=2.2):
    """Rounds off single loud moments, so that a loop stays in the background."""
    knee = times * np.sqrt((x ** 2).mean())
    return np.where(np.abs(x) > knee, np.sign(x) * (knee + knee * np.tanh((np.abs(x) - knee) / knee)), x)


def bed(folder, start, low, top, times):
    x = take(folder, start, start + 35.2)
    x = sosfilt(butter(2, low, 'high', fs=SR, output='sos'), x - x.mean(0), axis=0)
    x = sosfilt(butter(3, top, 'low', fs=SR, output='sos'), x, axis=0)
    return looped(soft(x, times), 32)


# ── The music ──────────────────────────────────────────────────────────────────
# Every piece keeps its own beginning and its own ending. A long piece may be shortened where it repeats itself:
# (file, leave at, go on at, crossfade in seconds).
SONGS = [
    ('scroll-morning.flac', 0, 0, 0),
    ('scroll-procession.flac', 0, 0, 0),
    ('scroll-night.flac', 141.69, 170.39, 1.2),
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
LICENSE = """AuraGo living papyrus soundscape pack

The files of this pack have three origins. They contain no third-party recordings.

Codex sound tool generations. The effects of the chat and of the scene (enter, sent, start, received, done, error, seal,
pen, gift, procession, spill, startle, hippo, splash, ibis, frog, cat, oars, scarab, harp) and the beds bed-river.ogg,
bed-night.ogg and bed-writing.ogg were generated with the sound tool of Codex for AuraGo, then cut, tuned, looped and
levelled offline by assets/chat-papyrus/build_sounds.py.

YuE2 generations. The instrumental music (music-*.ogg) was generated for AuraGo on the maintainer's own computer with the
open model YuE2; one piece is shortened inside, all are levelled by the same script.

Own work. The low push under the seal is computed by the same script.

manifest.json records the size, SHA-256, length and loudness of every shipped file. The masters are not part of the
repository.
"""


BEDS = {
    'river': (lambda: bed('bed-river2', 2.5, 90, 7500, 3.0), -29),
    'night': (lambda: bed('bed-night', 2.5, 120, 7500, 3.0), -32),
    'writing': (lambda: bed('bed-write2', 2.0, 180, 6500, 1.8), -32),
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
    events = {prefix + name: {'src': [f'{name}-{i + 1}.ogg' for i in range(count)], 'gainDb': gain, 'wet': 0.14, **extra}
              for prefix, table in (('', CHAT), ('scene:', SCENE)) for name, (_, count, _, gain, extra) in table.items()}
    manifest = {
        'schema': 1, 'id': 'papyrus', 'gainDb': 8, 'sceneGapS': 0.18,
        'space': {'decayS': 1.9, 'lowpassHz': 3800, 'wet': 0.16},
        'beds': [
            {'id': 'river', 'src': 'bed-river.ogg', 'gainDb': -12, 'lfo': {'depthDb': 3, 'periodS': 47}},
            {'id': 'night', 'src': 'bed-night.ogg', 'gainDb': -11, 'hours': [20.1, 5.5], 'lfo': {'depthDb': 2, 'periodS': 61}},
            {'id': 'writing', 'src': 'bed-writing.ogg', 'gainDb': -14, 'busyOnly': True},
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
