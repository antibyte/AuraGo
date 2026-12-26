"""Computes the sounds of the Retro CRT theme that come from no recording: the room, the tube, the electronic voices of the
scene and the piece of chip music (three voices of a 1983 home computer with a tape echo).

usage: python build_sounds.py <output directory> [name ...]
Writes 48 kHz stereo WAV masters (32 bit float). Needs numpy and scipy only; the same arguments always give the same samples.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt

SR = 48000
NOTES = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


# ── Building blocks ────────────────────────────────────────────────────────────
def hz(name):
    """'A4' -> 440.0, also accepts flats such as 'Bb3'."""
    pitch, octave = name[:-1], int(name[-1])
    step = NOTES[pitch[0]] + pitch.count('#') - pitch.count('b')
    return 440.0 * 2 ** ((step - 9) / 12 + octave - 4)


def seconds(n):
    return int(round(n * SR))


def band(x, low=None, high=None, order=2):
    if low:
        x = sosfiltfilt(butter(order, low, 'high', fs=SR, output='sos'), x, axis=0)
    if high:
        x = sosfiltfilt(butter(order, high, 'low', fs=SR, output='sos'), x, axis=0)
    return x


def saw(freq, start=0.0):
    """Band-limited saw (polynomial correction at the edges); freq is a value per sample, start an offset or one per sample."""
    step = freq / SR
    phase = (start + np.cumsum(step)) % 1.0
    y = 2 * phase - 1
    near = phase < step
    t = phase[near] / step[near]
    y[near] -= t + t - t * t - 1
    near = phase > 1 - step
    t = (phase[near] - 1) / step[near]
    y[near] -= t * t + t + t + 1
    return y


def pulse(freq, width, start=0.0):
    """Pulse wave as the difference of two saws, free of any constant part; width may move."""
    return 0.5 * (saw(freq, start) - saw(freq, start + width))


def triangle(freq, start=0.0):
    phase = (start + np.cumsum(freq / SR)) % 1.0
    return 4 * np.abs(phase - 0.5) - 1


def envelope(n, attack, decay, sustain, release):
    """Classic four stage shape over n samples (release included)."""
    a, d, r = seconds(attack), seconds(decay), min(seconds(release), n)
    y = np.full(n, float(sustain))
    a = min(a, n)
    y[:a] = np.linspace(0, 1, a, endpoint=False)
    k = min(d, n - a)
    if k > 0:
        y[a:a + k] = sustain + (1 - sustain) * np.exp(-4.5 * np.arange(k) / max(d, 1))
    y[n - r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return y


def stereo(x, pan=0.0):
    angle = (pan + 1) * np.pi / 4
    return np.stack([x * np.cos(angle), x * np.sin(angle)], 1) * 2 ** 0.5


def add(y, x, at, gain=1.0, ring=False):
    """Lays x into y at a time in seconds; ring folds the end back to the start of the tape."""
    i = seconds(at)
    if ring:
        y[(i + np.arange(len(x))) % len(y)] += x * gain
        return
    x = x[:max(0, len(y) - i)]
    y[i:i + len(x)] += x * gain


def echo(x, time, feedback, mix, high=2600, low=220, ring=False):
    """Tape echo that wanders from side to side and gets darker with every turn."""
    n, wet, tap = seconds(time), np.zeros_like(x), band(x, low, high, 1)
    for i in range(1, 12):
        tap = band(tap, None, high, 1) * feedback if i > 1 else tap
        side = tap if i % 2 else tap[:, ::-1]
        part = np.stack([side[:, 0] * (1.0 if i % 2 else 0.35), side[:, 1] * (0.35 if i % 2 else 1.0)], 1)
        if ring:
            wet += np.roll(part, n * i, axis=0)
        elif n * i < len(x):
            wet[n * i:] += part[:len(x) - n * i]
        if feedback ** i < 0.01:
            break
    return x + wet * mix


def room(x, decay=1.6, mix=0.2, high=3200, seed=3):
    """Short diffuse tail from decaying noise."""
    rng = np.random.default_rng(seed)
    n = seconds(decay)
    tail = rng.standard_normal((n, 2)) * 10 ** (-3 * np.arange(n) / n)[:, None]
    tail = band(tail, 180, high, 1)
    tail /= np.sqrt((tail ** 2).sum(0))
    size = len(x) + n
    wet = np.fft.irfft(np.fft.rfft(x, size, axis=0) * np.fft.rfft(tail, size, axis=0), size, axis=0)
    return np.concatenate([x, np.zeros((n, 2))]) + wet * mix


def loop_noise(n, shape, seed):
    """Noise with a given spectrum that repeats without a seam: random phases in the frequency domain."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfftfreq(n, 1 / SR)
    y = np.stack([np.fft.irfft(shape(f) * np.exp(2j * np.pi * rng.random(len(f))), n) for _ in range(2)], 1)
    return y / np.sqrt((y ** 2).mean())


def looped(n, cycles, phase=0.0):
    """Slow sine that fits the loop a whole number of times."""
    return np.sin(2 * np.pi * (cycles * np.arange(n) / n + phase))


def fit(freq, n):
    """Nearest frequency with whole periods in the loop."""
    return round(freq * n / SR) * SR / n


# ── The room and the tube ──────────────────────────────────────────────────────
def bed_room():
    """A fan, the air of the room and the transformer of the terminal."""
    n = seconds(40)
    fan = loop_noise(n, lambda f: np.where(f > 25, 1, 0) / (1 + (f / 170) ** 1.5) * (1 + 1.4 * np.exp(-((f - 236) / 22) ** 2) + 0.7 * np.exp(-((f - 472) / 30) ** 2)), 1)
    air = loop_noise(n, lambda f: np.exp(-((np.log2(np.maximum(f, 1) / 900)) / 1.3) ** 2), 2)
    fan *= (1 + 0.10 * looped(n, 7) + 0.07 * looped(n, 17, 0.3))[:, None]
    air *= (1 + 0.22 * looped(n, 3, 0.2))[:, None]
    t = np.arange(n) / SR
    hum = sum(a * np.sin(2 * np.pi * fit(50 * k, n) * t + p) for k, a, p in ((1, 1, 0), (2, 0.85, 1.1), (3, 0.30, 0.4), (4, 0.34, 2.2), (6, 0.16, 0.9), (8, 0.07, 1.9), (12, 0.03, 0.2)))
    hum *= 1 + 0.05 * looped(n, 23)
    return fan * 0.10 + air * 0.022 + stereo(hum, 0.06) * 0.030


def bed_tube():
    """The tube sings: one slow chord of soft analogue voices that drift against each other."""
    n = seconds(48)
    t = np.arange(n) / SR
    y = np.zeros((n, 2))
    for i, (name, level) in enumerate((('D2', 1.0), ('A2', 0.7), ('D3', 0.6), ('F3', 0.42), ('C4', 0.30), ('E4', 0.22))):
        for k, side in enumerate((-0.7, 0.7)):
            f = fit(hz(name) * (1 + (0.0018 if k else -0.0016)), n)
            voice = sum(np.sin(2 * np.pi * fit(f * h, n) * t + h * i) / h ** 1.7 for h in range(1, 9))
            move = 0.55 + 0.45 * looped(n, 2 + (i * 3 + k) % 5, i * 0.17 + k * 0.31)
            y += stereo(voice * move * level, side * (0.3 + 0.1 * i))
    return y * 0.05


# ── Voices of the scene ────────────────────────────────────────────────────────
def chip(freq, length, width=0.5, attack=0.004, decay=0.12, sustain=0.0, release=0.03, high=4200):
    n = seconds(length)
    f = np.broadcast_to(np.asarray(freq, float), (n,)) if np.ndim(freq) == 0 else freq
    return band(pulse(f, np.full(n, width)) * envelope(n, attack, decay, sustain, release), 90, high, 1)


def tone(freq, length, decay, bright=0.25, attack=0.003):
    """Round bell of a terminal: a sine with a few quick partials."""
    n = seconds(length)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * freq * t) * np.exp(-t / decay) + bright * np.sin(2 * np.pi * freq * 2.004 * t) * np.exp(-t / (decay * 0.5)) + bright * 0.5 * np.sin(2 * np.pi * freq * 3.01 * t) * np.exp(-t / (decay * 0.22))
    k = seconds(attack)
    y[:k] *= np.linspace(0, 1, k)
    y[-seconds(0.02):] *= np.linspace(1, 0, seconds(0.02))
    return y


def pulse_sound(i):
    """Sent: a front of light runs over the plain to the horizon."""
    n = seconds(1.7)
    t = np.linspace(0, 1, n)
    base = hz(['D3', 'F3', 'A2'][i])
    f = base * 2 ** (2.6 * t ** 0.55)
    body = pulse(f, 0.5 - 0.35 * t) * 0.6 + triangle(f * 0.5) * 0.7
    rng = np.random.default_rng(20 + i)
    wind = band(rng.standard_normal(n), 700, 3800, 1) * 0.5
    y = (band(body, 70, 1800, 1) * (1 - t) ** 1.7 + wind * np.sin(np.pi * t ** 0.6) ** 2 * 0.35) * np.minimum(1, t * 40)
    pan = np.sin(t * np.pi * 1.5) * 0.35
    y = np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1)
    return room(echo(np.concatenate([y, np.zeros((seconds(0.9), 2))]), 0.19, 0.45, 0.5), 1.2, 0.18)


def object_sound(i):
    """A wire model is built line by line."""
    scale = [['D4', 'F4', 'A4', 'C5', 'D5', 'F5', 'A5', 'D6'], ['F4', 'A4', 'C5', 'E5', 'F5', 'A5', 'C6', 'F6'], ['A3', 'D4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6']][i]
    y = np.zeros((seconds(1.5), 2))
    at = 0.0
    for k, name in enumerate(scale):
        add(y, stereo(chip(hz(name), 0.16, 0.25 + 0.03 * k, decay=0.07, high=3400), (k % 2 - 0.5) * 0.7), at, 0.55 - 0.03 * k)
        at += 0.062 - 0.002 * k
    n = seconds(0.9)
    hold = band(pulse(np.full(n, hz(scale[4]) / 2) * (1 + 0.004 * np.sin(np.arange(n) / SR * 34)), 0.5 + 0.3 * np.sin(np.arange(n) / SR * 5)), 100, 1300, 1) * envelope(n, 0.12, 0.5, 0.25, 0.4)
    add(y, stereo(hold), 0.28, 0.35)
    return room(echo(y, 0.23, 0.42, 0.45), 1.3, 0.2)


def spark_sound(i):
    """Done: the model dissolves into sparks."""
    rng = np.random.default_rng(40 + i)
    y = np.zeros((seconds(1.3), 2))
    names = ['D6', 'F6', 'A6', 'C7', 'D7', 'A5', 'F5', 'E6']
    for k in range(26):
        when = 0.9 * (k / 26) ** 1.4 + rng.uniform(0, 0.03)
        add(y, stereo(tone(hz(names[rng.integers(len(names))]) * rng.choice([0.5, 1, 1]), 0.16, 0.045, 0.2), rng.uniform(-0.9, 0.9)), when, 0.42 * (1 - 0.75 * k / 26))
    n = seconds(0.25)
    puff = band(rng.standard_normal(n), 900, 5200, 1) * np.exp(-np.arange(n) / SR / 0.05)
    add(y, stereo(puff), 0.0, 0.25)
    return room(echo(y, 0.17, 0.4, 0.4, 4200), 1.5, 0.25, 5200)


def saucer_sound(i):
    """Somebody flies by and looks in."""
    n = seconds(5.2)
    t = np.arange(n) / SR
    u = t / t[-1]
    f = hz(['E5', 'C5'][i]) * 2 ** ((0.22 * np.sin(2 * np.pi * 5.6 * t) + 0.5 * np.sin(2 * np.pi * 0.42 * t) - 0.5 * u))
    y = band(np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.25 * triangle(f * 2.0), 150, 3000, 1) * np.sin(np.pi * u) ** 1.5
    pan = np.cos(np.pi * u) * -0.8
    y = np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1)
    return room(echo(y, 0.27, 0.4, 0.4), 1.8, 0.3)


# ── Voices of the chat ─────────────────────────────────────────────────────────
def received_sound(i):
    """The bell of the terminal: two round tones."""
    pair = [('A5', 'D6'), ('F5', 'C6'), ('G5', 'D6')][i]
    y = np.zeros((seconds(1.1), 2))
    for name, pan, at, length, decay in ((pair[0], -0.15, 0.0, 0.7, 0.16), (pair[1], 0.15, 0.115, 0.95, 0.26)):
        add(y, stereo(tone(hz(name), length, decay, 0.16), pan), at, 0.6)
        add(y, stereo(chip(hz(name) / 2, 0.13, 0.5, decay=0.055, high=1800), pan), at, 0.15)
    return room(y, 1.4, 0.22, 4200)


def start_sound(i):
    """The machine begins to think: a run of small tones."""
    rng = np.random.default_rng(60 + i)
    names = ['D5', 'F5', 'A4', 'C5', 'D5', 'E5', 'A5', 'F5']
    y = np.zeros((seconds(0.9), 2))
    at = 0.02
    for k in range(7):
        add(y, stereo(chip(hz(names[(k * 3 + i) % 8]), 0.05, 0.5, decay=0.03, release=0.012, high=2600), rng.uniform(-0.5, 0.5)), at, 0.5)
        at += rng.choice([0.058, 0.058, 0.116])
    return room(y, 0.7, 0.15)


def error_sound(i):
    """Two low tones with a rough edge."""
    y = np.zeros((seconds(0.8), 2))
    for k, name in enumerate([('D3', 'Bb2'), ('F3', 'D3')][i]):
        n = seconds(0.24)
        f = np.full(n, hz(name)) * (1 + 0.01 * np.sign(np.sin(np.arange(n) / SR * 2 * np.pi * 27)))
        add(y, stereo(band(pulse(f, np.full(n, 0.5)) + 0.6 * triangle(f / 2), 70, 1300, 1) * envelope(n, 0.006, 0.3, 0.6, 0.06)), k * 0.26, 0.5)
    return room(y, 0.8, 0.15, 2000)


def tick_sound(i):
    """Glass and metal of the warm tube settle: one or two tiny ticks."""
    rng = np.random.default_rng(80 + i)
    y = np.zeros((seconds(0.6), 2))
    for k in range(1 + i % 3):
        n = seconds(0.09)
        t = np.arange(n) / SR
        partials = sum(a * np.sin(2 * np.pi * f * rng.uniform(0.93, 1.07) * t) * np.exp(-t / d) for f, a, d in ((1830, 1, 0.010), (2960, 0.6, 0.007), (4410, 0.35, 0.004), (620, 0.6, 0.014)))
        add(y, stereo(partials * np.minimum(1, t / 0.0006), rng.uniform(-0.5, 0.5)), 0.02 + k * rng.uniform(0.07, 0.19), 0.5 / (1 + 0.6 * k))
    return room(y, 0.6, 0.12, 5000)


# ── Chip music ─────────────────────────────────────────────────────────────────
BPM = 76
BEAT = 60 / BPM
CHORDS = {  # bass note, tones of the arpeggio from low to high
    'Dm': ('D2', ['D3', 'A3', 'C4', 'E4', 'F4', 'A4']), 'Bb': ('Bb1', ['D3', 'F3', 'A3', 'C4', 'D4', 'F4']), 'F': ('F2', ['C3', 'F3', 'A3', 'C4', 'E4', 'G4']),
    'C': ('C2', ['C3', 'G3', 'Bb3', 'D4', 'E4', 'G4']), 'Gm': ('G1', ['D3', 'G3', 'Bb3', 'D4', 'F4', 'A4']), 'DmA': ('A1', ['D3', 'F3', 'A3', 'D4', 'E4', 'F4']),
    'As': ('A1', ['D3', 'E3', 'A3', 'B3', 'D4', 'E4']), 'A': ('A1', ['C#3', 'E3', 'A3', 'B3', 'C#4', 'E4']), 'Am': ('A1', ['C3', 'E3', 'G3', 'B3', 'C4', 'E4'])}
VERSE = ['Dm', 'Bb', 'F', 'C', 'Gm', 'DmA', 'Bb', 'As/A']
BRIDGE = ['Bb', 'C', 'Am', 'Dm', 'Gm', 'C', 'F', 'As/A']
R = None
TUNE_A = [[('D5', 1.5), ('E5', .5), ('F5', 1), ('E5', 1)], [('D5', 3), ('C5', .5), ('D5', .5)], [('C5', 1.5), ('A4', .5), ('C5', 1), ('F5', 1)], [('E5', 3), (R, 1)],
          [('D5', 1.5), ('Bb4', .5), ('D5', 1), ('G5', 1)], [('F5', 2), ('E5', 1), ('D5', 1)], [('F5', 1.5), ('E5', .5), ('D5', 1), ('C5', 1)], [('E5', 2), ('D5', 1), ('C#5', 1)]]
TUNE_B = [[('A5', 1.5), ('G5', .5), ('F5', 1), ('E5', 1)], [('F5', 2.5), ('D5', .5), ('Bb4', 1)], [('C5', 1), ('F5', 1), ('A5', 1.5), ('G5', .5)], [('G5', 2), ('E5', 1), ('C5', 1)],
          [('Bb5', 1.5), ('A5', .5), ('G5', 1), ('F5', 1)], [('A5', 2), ('F5', 1), ('D5', 1)], [('D5', 1), ('F5', 1), ('E5', 1), ('C5', 1)], [('D5', 3), (R, 1)]]
TUNE_C = [[('F5', 3), ('D5', 1)], [('E5', 3), ('G5', 1)], [('E5', 2), ('C5', 2)], [('D5', 3), ('F5', 1)], [('G5', 2), ('Bb5', 2)], [('A5', 1), ('G5', 3)], [('A5', 2), ('F5', 2)], [('E5', 2), ('C#5', 2)]]


def lead(freq, length, before=None, high=2700):
    """Singing voice: a pulse that slides in from the note before and starts to vibrate after a while."""
    n = seconds(length)
    t = np.arange(n) / SR
    f = np.full(n, freq)
    if before:
        k = min(n, seconds(0.07))
        f[:k] = before * (freq / before) ** np.linspace(0, 1, k)
    f = f * 2 ** (np.clip((t - 0.32) / 0.5, 0, 1) * 0.0125 * np.sin(2 * np.pi * 5.1 * t))
    y = pulse(f, 0.42 + 0.10 * np.sin(2 * np.pi * 0.31 * t)) * 0.55 + triangle(f) * 0.6
    return band(y * envelope(n, 0.022, 0.5, 0.62, min(0.16, length * 0.3)), 160, high, 1)


def music():
    bars = [('intro', VERSE, None)] + [('verse', VERSE, TUNE_A), ('verse', VERSE, TUNE_B), ('bridge', BRIDGE, TUNE_C), ('verse2', VERSE, TUNE_A), ('verse2', VERSE, TUNE_B), ('outro', VERSE, None)]
    total = sum(len(c) for _, c, _ in bars) * 4 * BEAT + 6
    n = seconds(total)
    arp, chords, bass, voice, second, hat = (np.zeros((n, 2)) for _ in range(6))
    rng = np.random.default_rng(7)
    at, count, last = 0.0, 0, None
    order = [0, 2, 3, 4, 5, 4, 3, 1, 0, 2, 4, 5, 3, 4, 2, 3]
    for part, sequence, tune in bars:
        for index, name in enumerate(sequence):
            halves = name.replace('As/A', 'As,A').split(',')
            for h in range(2):
                low, tones = CHORDS[halves[h * (len(halves) - 1)]]
                # Sixteenth notes with a pulse that opens and closes slowly
                for s in range(8):
                    k = count * 16 + h * 8 + s
                    swell = 0.62 + 0.38 * np.sin(k * 0.049 + 0.6)
                    accent = 1.0 if s % 4 == 0 else 0.72 if s % 2 == 0 else 0.55
                    note = chip(hz(tones[order[(h * 8 + s) % 16]]), BEAT * 0.25 + 0.10, 0.5 - 0.36 * swell, attack=0.004, decay=0.16, sustain=0.10, release=0.07, high=1500 + 1700 * swell)
                    add(arp, stereo(note, -0.45 + 0.12 * (s % 3)), at + (h * 2 + s * 0.25) * BEAT, accent * (0.9 if part != 'intro' else 0.9 * min(1, 0.35 + index / 6)))
                # The chord: three notes that one voice plays in turn, fifty times a second
                m = seconds(2 * BEAT + 0.05)
                turn = (np.arange(m) // (SR // 50)) % 3
                f = np.array([hz(tones[i]) for i in (1, 3, 4)])[turn]
                pad = band(pulse(f, np.full(m, 0.5)), 200, 1150, 1) * envelope(m, 0.25, 0.6, 0.7, 0.35)
                add(chords, stereo(pad, 0.5), at + h * 2 * BEAT, 0.0 if part == 'intro' and index < 4 else 0.8 if part != 'bridge' else 1.0)
                # Bass
                steps = ((0, 1.4), (1.5, 0.45)) if part in ('intro', 'outro') else ((0, 0.9), (1.0, 0.4), (1.5, 0.45))
                for j, (when, length) in enumerate(steps):
                    b = seconds(length * BEAT + 0.06)
                    fb = np.full(b, hz(low) * (2 if j == 1 and part.startswith('verse') else 1))
                    tone_ = band(triangle(fb) + 0.35 * pulse(fb, np.full(b, 0.5)), 32, 620, 1) * envelope(b, 0.008, 0.4, 0.55, 0.07)
                    add(bass, stereo(tone_), at + (h * 2 + when) * BEAT, 1.0 if j == 0 else 0.7)
            if part in ('verse2', 'bridge') or (part == 'verse' and count >= 16):
                for s in range(8):          # a brush of noise on the off-beats
                    k = seconds(0.05)
                    tick = band(rng.standard_normal(k), 3200, 9000, 1) * np.exp(-np.arange(k) / SR / 0.012)
                    add(hat, stereo(tick, 0.25), at + (s * 0.5) * BEAT, 0.8 if s % 2 else 0.25)
            if tune:
                when = 0.0
                for note, beats in tune[index]:
                    if note:
                        f = hz(note)
                        add(voice, stereo(lead(f, beats * BEAT * 0.97, last), 0.08), at + when * BEAT, 0.9)
                        if part == 'verse2' or part == 'bridge':      # a second voice a third or fourth below, from the chord
                            low, tones = CHORDS[halves[-1 if when >= 2 else 0]]
                            under = max([x for x in (hz(q) * m for q in tones for m in (1, 2)) if x < f * 0.93], default=f / 2)
                            add(second, stereo(lead(under, beats * BEAT * 0.97, None, 1700), -0.3), at + when * BEAT, 0.42)
                        last = f
                    else:
                        last = None
                    when += beats
            at += 4 * BEAT
            count += 1
    m = seconds(5.5)
    for name, g in (('D2', 1), ('A3', 0.4), ('D4', 0.35), ('F4', 0.3), ('E5', 0.16)):
        end = band(pulse(np.full(m, hz(name)), 0.4 + 0.15 * looped(m, 2)), 40, 1500, 1) * envelope(m, 0.03, 3.0, 0.2, 3.5)
        add(arp, stereo(end, 0.0), at, g * 0.8)
    arp = echo(arp, BEAT * 0.75, 0.46, 0.62, 2200)
    voice = echo(voice + second, BEAT * 0.75, 0.42, 0.5, 2400)
    mix = arp * 0.34 + chords * 0.10 + bass * 0.42 + voice * 0.27 + hat * 0.045
    # A little of the tape: speed that wanders, soft saturation, the room.
    t = np.arange(n) / SR
    wander = 0.0011 * np.sin(2 * np.pi * 0.53 * t) + 0.0004 * np.sin(2 * np.pi * 5.7 * t)
    at_ = np.clip(np.arange(n) + np.cumsum(wander), 0, n - 1)
    mix = np.stack([np.interp(at_, np.arange(n), mix[:, c]) for c in (0, 1)], 1)
    mix = np.tanh(mix * 1.15) / 1.15
    mix = room(mix, 2.2, 0.16, 3800)
    return band(mix, 34, 9500, 1)


SOUNDS = {'bed-room': bed_room, 'bed-tube': bed_tube, 'music-2': music}
for base, make, takes in (('pulse', pulse_sound, 3), ('object', object_sound, 3), ('spark', spark_sound, 3), ('saucer', saucer_sound, 2), ('received', received_sound, 3), ('start', start_sound, 3), ('error', error_sound, 2), ('tick', tick_sound, 4)):
    for take in range(takes):
        SOUNDS[f'{base}-{take + 1}'] = lambda make=make, take=take: make(take)


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or SOUNDS:
        y = SOUNDS[name]()
        wavfile.write(out / f'{name}.wav', SR, y.astype(np.float32))
        print(f'{name:12}{len(y) / SR:8.2f} s  peak {np.abs(y).max():.3f}  rms {20 * np.log10(np.sqrt((y ** 2).mean()) + 1e-9):.1f} dB', flush=True)


if __name__ == '__main__':
    main()
