"""Cuts and levels the sounds of the 8-bit chat theme, computes its ambience and writes the finished soundscape pack.

usage: python build_sounds.py <takes directory> <music masters> <pack directory>
  takes      one folder per sound (sent, received, ...) holding the WAV file of the sound tool
  masters    music-1.wav ... music-4.wav from build_music.py
Writes the Ogg files, manifest.json and LICENSE.txt. Needs numpy, scipy and ffmpeg; the same inputs give the same files.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter, resample_poly, sosfilt

SR = 48000


# ── Reading, measuring, shaping ────────────────────────────────────────────────
def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)


def take(folder, start=0.0, end=None):
    x = decode(sorted((TAKES / folder).glob('*.wav'))[0])
    return x[int(start * SR):None if end is None else int(end * SR)]


def lufs(x):
    """Integrated loudness after ITU-R BS.1770 (K weighting, 400 ms blocks, both gates)."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    y = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
    size, hop = int(0.4 * SR), int(0.1 * SR)
    if len(y) < size:
        y = np.concatenate([y, np.zeros((size - len(y), 2))])
    power = np.array([(y[i:i + size] ** 2).mean(0).sum() for i in range(0, len(y) - size + 1, hop)])
    level = lambda p: -0.691 + 10 * np.log10(p + 1e-20)
    power = power[level(power) > -70]
    power = power[level(power) > level(power.mean()) - 10]
    return level(power.mean())


def true_peak(x):
    return 20 * np.log10(np.abs(resample_poly(x, 4, 1, axis=0)).max() + 1e-20)


def pitched(x, semitones):
    """Plays faster or slower, as a sampler does."""
    if not semitones:
        return x
    at = np.arange(0, len(x) - 1, 2 ** (semitones / 12))
    return np.stack([np.interp(at, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)


def fade(x, head=0.003, tail=0.04):
    x = x.copy()
    a, b = int(head * SR), min(int(tail * SR), len(x))
    x[:a] *= np.linspace(0, 1, a)[:, None]
    x[len(x) - b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None]
    return x


def onset(x, share=0.45):
    """Drops everything before the sound is really there, so that it starts at once, and cuts on a zero crossing."""
    level = np.abs(x).max(1)
    first = int(np.argmax(level > share * level[:int(0.15 * SR)].max()))
    mono = x.mean(1)
    for i in range(max(1, first - int(0.003 * SR)), max(1, first - int(0.008 * SR)), -1):
        if mono[i] * mono[i - 1] <= 0:
            return x[i:]
    return x[max(0, first - int(0.004 * SR)):]


def punch(x):
    """Lifts a slow swell in the first 60 ms, so that every sound is heard the moment it is asked for."""
    n, block = int(0.06 * SR), SR // 500
    env = np.array([np.abs(x[i:i + block]).max() for i in range(0, n, block)])
    gain = np.clip(0.75 * env.max() / (env + 1e-9), 1, 5)
    gain = np.interp(np.arange(n), np.arange(len(gain)) * block + block / 2, gain)
    y = x.copy()
    y[:n] *= (1 + (gain - 1) * np.clip((n - np.arange(n)) / (n / 3), 0, 1))[:len(y[:n]), None]
    return y


def ring(x, length=0.3):
    """Lets the last note sound out: repeats its last period and lets it die away."""
    mono = x[-int(0.06 * SR):].mean(1)
    spectrum = np.correlate(mono, mono, 'full')[len(mono) - 1:]
    low, high = SR // 2000, SR // 100
    period = low + int(np.argmax(spectrum[low:high]))
    body = x[:len(x) - int(0.004 * SR)]
    cycle = body[-period:]
    n = int(length * SR)
    tail = np.tile(cycle, (n // period + 1, 1))[:n] * np.exp(-np.arange(n) / SR / (length / 4))[:, None]
    return np.concatenate([body, tail])


def effect(x, semitones=0, top=6500, decay=None, tail=0.05, trim=True):
    """The common path of every effect: tune, trim, soften the top, shape the end."""
    x = pitched(x - x.mean(0), semitones)
    x = sosfilt(butter(2, 70, 'high', fs=SR, output='sos'), x, axis=0)
    x = sosfilt(butter(4, top, 'low', fs=SR, output='sos'), x, axis=0)
    if trim:
        x = onset(x)
    x = punch(x)
    # cut the silent rest
    loud = np.nonzero(np.abs(x).max(1) > 0.012 * np.abs(x).max())[0]
    x = x[:loud[-1] + int(0.02 * SR)]
    if decay:
        x = x * np.exp(-np.arange(len(x)) / SR / decay)[:, None]
    assert len(x) > 0.05 * SR and np.abs(x).max() > 0.001, 'the cut holds no sound'
    return fade(x, tail=tail)


def level(x, target, ceiling=-2.0):
    """Brings a sound to its loudness; single peaks above the ceiling are rounded off softly."""
    knee = 10 ** ((ceiling - 1.0) / 20)
    x = x * 10 ** ((target - lufs(x)) / 20)
    for _ in range(8):
        over = np.abs(x) > knee * 0.8
        if true_peak(x) <= ceiling:
            break
        y = x.copy()
        y[over] = np.sign(x[over]) * (knee * 0.8 + knee * 0.2 * np.tanh((np.abs(x[over]) - knee * 0.8) / (knee * 0.2)))
        x = y * min(1.0, 10 ** ((target - lufs(y)) / 20))
    return x


# ── The effects ────────────────────────────────────────────────────────────────
def sent(i):
    """A short upward run of the sparkle that came with the hero's jump; four starts, four pitches."""
    start = (0.0, 1.93, 5.95, 3.95)[i]
    return effect(onset(take('sent', start, start + 0.7))[:int(0.47 * SR)], (-5, -3, -7, -2)[i], decay=0.35, tail=0.12, trim=False)


def received(i):
    """One rising treasure arpeggio out of the long take, its top note left to ring."""
    start, end, tune = ((0.0, 1.085, 0), (1.085, 2.165, 2), (2.165, 3.25, 0))[i]
    return effect(ring(onset(take('received', start, end)), 0.45), tune - 1 if i == 1 else tune, decay=0.9, tail=0.08, trim=False)


def start(i):
    a, b, tune = ((0.0, 1.0, 0), (1.2, 2.4, 0), (2.9, 4.0, 0), (4.5, 5.6, 0))[i]
    return effect(onset(take('start', a, b))[:int(0.36 * SR)], tune, decay=0.2, tail=0.07, trim=False)


def done(i):
    if i == 0:
        return effect(take('done2'), decay=1.2, tail=0.25)
    return effect(take('done', 5.26, 7.4), tail=0.25)


def error(i):
    return effect(take('error2'), tail=0.06) if i == 0 else effect(take('error', 0.0, 1.9), tail=0.12)


def enter(i):
    if i == 0:
        return effect(take('enter2'), tail=0.4)
    return effect(ring(take('enter', 8.2, 9.95), 0.6), decay=2.0, tail=0.2)


def coin(i):
    """Two bright notes jumping up, the second one ringing."""
    x = onset(take('coin', 0.0, 0.33))
    return effect(ring(x, 0.42), (7, 5, 8)[i], top=7000, tail=0.08, trim=False)


def jump(i):
    return effect(take('jump'), (0, -3)[i], tail=0.09, decay=0.6)


def stomp(i):
    a, b = ((0.0, 1.3), (2.55, 3.25), (4.1, 5.25), (6.1, 7.2))[i]
    return effect(take('stomp', a, b), decay=0.45, tail=0.1)


def slime(i):
    a, b = ((5.0, 5.92), (5.98, 6.55))[i]
    return effect(take('slime', a, b), tail=0.12, decay=0.6)


def laugh(i):
    a, b = ((0.0, 0.93), (1.98, 2.91))[i]
    return effect(take('laugh', a, b), -2 * i, tail=0.07)


def chest(i):
    return effect(take('chest'), (0, 2)[i], tail=0.1)


def dizzy(i):
    return effect(take('dizzy'), (0, -3)[i], decay=1.0, tail=0.3)


def letter(i):
    a, b = ((0.0, 1.22), (0.95, 2.45))[i]
    return effect(take('letter', a, b), tail=0.12)


def dragon(i):
    """A friendly growl with two wing beats from the first take."""
    growl = take('dragon2')
    flap = fade(take('dragon', 0.70, 1.08), 0.003, 0.1)
    y = np.concatenate([growl * 0.8, np.zeros((int(0.4 * SR), 2))])
    for at in (0.0, 0.62):
        k = int(at * SR)
        y[k:k + len(flap)] += flap
    return effect(y, (0, 2)[i], top=5000, tail=0.2)


def crystal(i):
    a, b = ((0.0, 2.25), (2.2, 4.4))[i]
    x = onset(take('crystal', a, b))
    return effect(x, -2 * i, decay=1.1, tail=0.6, trim=False)


def splash(i):
    return effect(take('splash2'), (0, -3)[i], top=5500, tail=0.05)


def step(i):
    a = (0.0, 0.73, 1.48, 2.98)[i]
    return effect(take('step', a, a + 0.2), (0, 2, -2, 1)[i], top=3500, tail=0.02)


def fire(i):
    """A stretch of the small campfire: the take's crackle over a low breathing glow. The scene asks for the next one every
    4.5 s while the fire is in the picture, so each shot fades in under the fading end of the one before."""
    x = take('bed-fire', (0.6, 7.2, 13.8)[i], (6.3, 12.9, 19.5)[i])
    x = sosfilt(butter(2, [90, 4200], 'band', fs=SR, output='sos'), x, axis=0)
    x = np.tanh(x / 0.035) * 0.035                         # the loudest cracks stay friendly
    x = sosfilt(butter(3, 5000, 'low', fs=SR, output='sos'), x, axis=0)
    glow = loop_noise(len(x), lambda f: (f > 50) / (1 + (f / 240) ** 2), 14 + i)
    return fade(x + glow * np.sqrt((x ** 2).mean()) * 0.6, 0.6, 1.2)


def bird(i):
    a = (0.0, 2.15, 4.4)[i]
    return effect(take('bird', a, a + 0.72), (-2, 0, -4)[i], top=5000, tail=0.08)


def cricket(i):
    """A chip cricket, computed here: two or three short trills of clean, very short pulses of one high tone."""
    f, trills = ((4300, 2), (3900, 3), (4600, 2))[i]
    y = np.zeros(int(trills * 0.19 * SR))
    n = int(0.017 * SR)
    pulse = np.sin(2 * np.pi * f * np.arange(n) / SR) * np.sin(np.pi * np.arange(n) / n)
    for k in range(trills):
        for p in range(4):
            y[int((k * 0.19 + p * 0.026) * SR):][:n] += pulse * (0.6 + 0.4 * min(p, 2) / 2)
    return fade(np.stack([y, y], 1), tail=0.01)


# name: (builder, variations, file loudness, manifest gain, extra fields)
CHAT = {
    'enter': (enter, 2, -21, -11, {'wet': 0.18}),
    'sent': (sent, 4, -24, -10, {'rate': [0.98, 1.02], 'wet': 0.1}),
    'start': (start, 4, -26, -15, {'rate': [0.99, 1.01], 'wet': 0.12}),
    'received': (received, 3, -23, -12, {'rate': [0.995, 1.005], 'wet': 0.2}),
    'done': (done, 2, -25, -13, {'rate': [0.99, 1.01], 'wet': 0.18}),
    'error': (error, 2, -24, -13, {'wet': 0.12}),
}
SCENE = {   # asked for by the scene; the campfire and the crickets come again and again while their time lasts
    'coin': (coin, 3, -25, -14, {'minGapS': 0.12, 'priority': True}),
    'jump': (jump, 2, -25, -15, {'minGapS': 0.4}),
    'stomp': (stomp, 4, -24, -14, {'minGapS': 0.4, 'priority': True}),
    'slime': (slime, 2, -26, -16, {'minGapS': 1.2}),
    'laugh': (laugh, 2, -26, -16, {'minGapS': 4}),
    'chest': (chest, 2, -24, -13, {'minGapS': 1.5, 'priority': True}),
    'dizzy': (dizzy, 2, -26, -14, {'minGapS': 2}),
    'letter': (letter, 2, -26, -18, {'minGapS': 2}),     # the dove leaves with every message: kept under 'sent'
    'dragon': (dragon, 2, -25, -15, {'minGapS': 8}),
    'crystal': (crystal, 2, -26, -15, {'minGapS': 2}),
    'splash': (splash, 2, -26, -15, {'minGapS': 1.5}),
    'bird': (bird, 3, -28, -17, {'minGapS': 6, 'rate': [0.95, 1.05], 'lowpassHz': [3200, 4600], 'wet': 0.35}),
    'fire': (fire, 3, -30, -13, {'minGapS': 3.5, 'wet': 0.05, 'rate': [0.99, 1.01]}),
    'cricket': (cricket, 3, -31, [-24, -18], {'minGapS': 5, 'pan': [-0.8, 0.8], 'rate': [0.94, 1.04], 'wet': 0.3}),
    'step': (step, 4, -33, -20, {'minGapS': 0.16, 'rate': [0.94, 1.06], 'wet': 0.05}),
}


# ── The ambience ─────────────────────────────────────────────────────────
def loop_noise(n, shape, seed):
    """Noise with a given spectrum that repeats without a seam: random phases in the frequency domain."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfftfreq(n, 1 / SR)
    y = np.stack([np.fft.irfft(shape(f) * np.exp(2j * np.pi * rng.random(len(f))), n) for _ in (0, 1)], 1)
    return y / np.sqrt((y ** 2).mean())


def bed_meadow():
    """Wind in the grass and a waterfall far away; it suits day and night alike."""
    n = 32 * SR
    slow = lambda cycles, phase: np.sin(2 * np.pi * (cycles * np.arange(n) / n + phase))[:, None]
    bell = lambda f, centre, width: np.exp(-(np.log2(np.maximum(f, 1) / centre) / width) ** 2)
    wind = loop_noise(n, lambda f: bell(f, 320, 1.2), 11) * (1 + 0.22 * slow(2, 0.1) + 0.1 * slow(5, 0.6))
    grass = loop_noise(n, lambda f: bell(f, 2600, 0.8), 12) * (1 + 0.45 * slow(3, 0.45) + 0.2 * slow(7, 0.2))
    fall = loop_noise(n, lambda f: (f > 60) / (1 + (f / 650) ** 2), 13) * (1 + 0.06 * slow(11, 0.3))
    fall[:, 1] *= 0.55                                     # the water lies to the left
    return wind * 0.6 + grass * 0.09 + fall * 0.55


# ── The pack ───────────────────────────────────────────────────────────────────
LICENSE = """AuraGo 8-bit adventure soundscape pack

The files of this pack have two origins.

Codex sound tool generations. The effects of the chat and of the scene (enter, sent, start, received, done, error, coin,
jump, stomp, slime, laugh, chest, dizzy, letter, dragon, crystal, splash, step, bird, and the campfire: fire)
were generated with the sound tool of Codex for AuraGo, then cut, tuned, looped and levelled offline by
assets/chat-8bit/build_sounds.py. They contain no third-party recordings.

Own work. The music (music-1.ogg to music-4.ogg: Aufbruch, Dorf am See, Nachtwache, Drachenflug) consists of original
compositions rendered by assets/chat-8bit/build_music.py; the meadow (bed-meadow.ogg) and the crickets (cricket) are
computed by assets/chat-8bit/build_sounds.py. They belong to AuraGo and contain no third-party recordings.

manifest.json records the size, SHA-256, length and loudness of every shipped file. The masters are not part of the
repository.
"""


def write(out, name, x, quality, files):
    path = out / f'{name}.ogg'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1',
                    '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', str(quality), str(path)],
                   input=x.astype(np.float32).tobytes(), check=True)
    data, back = path.read_bytes(), decode(path)
    files[path.name] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                        'seconds': round(len(x) / SR, 3), 'lufs': round(float(lufs(back)), 1)}
    print(f"{path.name:18}{len(x) / SR:7.2f} s {len(data):8} B {files[path.name]['lufs']:6.1f} LUFS {true_peak(back):6.1f} dBTP", flush=True)
    return path.name


def main():
    global TAKES
    TAKES, masters, out = (Path(a) for a in sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.ogg'):
        old.unlink()
    files, events = {}, {}
    write(out, 'bed-meadow', level(bed_meadow(), -30), 3, files)
    tracks = []
    for i in range(1, 5):
        rate, x = wavfile.read(masters / f'music-{i}.wav')
        assert rate == SR
        name = write(out, f'music-{i}', level(x.astype(float), -18), 4, files)
        tracks.append({'src': name, 'seconds': round(len(x) / SR)})
    for prefix, table in (('', CHAT), ('scene:', SCENE)):
        for event, (build, count, loudness, gain, extra) in table.items():
            names = [write(out, f'{event}-{i + 1}', level(build(i), loudness), 4, files) for i in range(count)]
            events[prefix + event] = {'src': names, 'gainDb': gain, 'wet': 0.12, **extra}
    manifest = {
        'schema': 1, 'id': '8bit', 'gainDb': 8, 'sceneGapS': 0.15,
        'space': {'decayS': 1.2, 'lowpassHz': 4000, 'wet': 0.12},
        'beds': [{'id': 'meadow', 'src': 'bed-meadow.ogg', 'gainDb': -12, 'busyDb': -1, 'lfo': {'depthDb': 2.5, 'periodS': 61}}],
        'music': {'gainDb': -13, 'fadeS': 5, 'gapS': [15, 45], 'order': 'shuffle', 'tracks': tracks},
        'events': events,
        'busy': {'attackS': 1.5, 'releaseS': 5},
        'license': 'LICENSE.txt', 'files': files,
    }
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
    (out / 'LICENSE.txt').write_text(LICENSE, encoding='utf-8', newline='\n')
    print(f"total {sum(f['bytes'] for f in files.values())} bytes, {len(files)} files")


if __name__ == '__main__':
    main()
