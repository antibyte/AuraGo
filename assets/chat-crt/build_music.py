"""Render Retro CRT's three scores to 48 kHz stereo WAV masters.

python build_music.py DIR [music-1 music-2 music-3]
Requires numpy, scipy and FFmpeg (to decode the four bars in opening.ogg).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import oaconvolve

from build_sounds import SR, add, band, envelope, hz, pulse, seconds, stereo, triangle
from scores import AFTERGLOW, NIGHT_BUS, PALE_ORBIT, VOICINGS

TAU = 2 * np.pi


def bass(freq, length, phase, plucked):
    """Round, nearly mono bass with a little of the octave for small speakers."""
    n = seconds(length + .25)
    t = np.arange(n) / SR
    wave = TAU * freq * t + .10 * np.sin(TAU * .42 * t + phase)
    y = np.sin(wave) + .36 * np.sin(2 * wave) + .10 * np.sin(3 * wave) * np.exp(-2 * t)
    if plucked:
        y += .23 * np.sin(wave * 3) * np.exp(-3.2 * t)
        return y * envelope(n, .042, 3.5, .47, .60)
    return y * envelope(n, .14, 2.8, .68, .47)


def strings(freq, length, phase):
    """Two gently drifting oscillators, with the upper harmonics opening on the swell."""
    n = seconds(length + .85)
    t = np.arange(n) / SR
    wave = TAU * freq * t
    breath = np.sin(TAU * .21 * t + phase)
    left = wave * .9981 + .26 * breath + phase
    right = wave * 1.0023 + .24 * np.cos(TAU * .32 * t + phase)
    y = .68 * np.sin(left) + .46 * np.sin(right)
    y += (.22 + .12 * breath) * np.sin(left * 2) + .10 * np.sin(right * 3)
    return y * envelope(n, .65 + .22 * np.cos(phase), 3.2, .78, 1.25)


def voice(kind, freq, length, phase):
    """Chip pulse, reed, muted electric piano or soft analogue lead."""
    n = seconds(length + .24)
    t = np.arange(n) / SR
    drift = np.sin(TAU * .62 * t + phase)
    if kind == 'chip':
        vibrato = np.clip((t - .25) * 2, 0, 1) * np.sin(TAU * 5.1 * t)
        f = freq * (1 + .0022 * vibrato + .0007 * drift)
        y = .76 * pulse(f, .42 + .08 * drift) + 1.10 * triangle(f)
        y = band(y, high=1850, order=1)
        return y * envelope(n, .048, .82, .62, .32)
    wave = TAU * freq * t + .28 * drift
    if kind == 'keys':
        tine = .57 * np.exp(-3.9 * t) * np.sin(wave * 2.005)
        y = np.sin(wave + tine) * np.exp(-.6 * t) + .20 * np.sin(wave * 2.002) * np.exp(-1.6 * t)
        return y * envelope(n, .026, .56, .86, .36)
    if kind == 'reed':
        y = np.sin(wave) + .23 * np.sin(3 * wave) + .08 * np.sin(5 * wave)
        return y * envelope(n, .17, 1.4, .72, .39)
    y = .82 * np.sin(wave) + .23 * np.sin(wave * 1.003) + .25 * np.sin(wave * 2) * np.exp(-1.5 * t)
    return y * envelope(n, .09, 1.8, .61, .38)


def notes(line, meter):
    at = 0
    for token in line.split():
        pitch, _, count = token.partition(':')
        length = int(count or 1)
        if length < 1 or at + length > meter:
            raise ValueError(f'Invalid rhythm for {meter}/8: {line}')
        if pitch != '.':
            yield at, hz(pitch), length
        at += length


def backing(mix, start, bar, chord, style, rng):
    """Move from sustained strings to staggered keys or a few short chip accents."""
    root, *pitches = VOICINGS[chord].split()
    add(mix, stereo(bass(hz(root), bar, rng.uniform(0, TAU), style == 'pluck')), start, .095)
    for j, pitch in enumerate(pitches):
        freq = hz(pitch)
        pan = (-.41, .32, -.18, .52)[j]
        phase = rng.uniform(0, TAU)
        when = start + .055 * j
        level = .106 / np.sqrt(len(pitches))
        if style == 'piano' and j > 0:
            when += (.0, .0, .49, .65)[j] * bar
            part = voice('keys', freq, start + bar - when, phase)
        elif style == 'pluck' and j % 2:
            when += (.0 if j == 1 else .36) * bar
            part = voice('chip', freq, .77, phase) * .70
        else:
            part = strings(freq, bar, phase)
        add(mix, stereo(part, pan), when, level)


def opening(mix, bar):
    """Let the new score take over during the final bar of the original opening."""
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(Path(__file__).with_name('opening.ogg')),
        '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-',
    ])
    n = seconds(4 * bar)
    intro = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]
    cross = np.linspace(0, np.pi / 2, seconds(bar))[:, None]
    mix[n - len(cross):n] *= np.sin(cross)
    mix[:n - len(cross)] = intro[:-len(cross)]
    mix[n - len(cross):n] += intro[-len(cross):] * np.cos(cross)


def space(mix, lead, eighth, rng):
    """Two dark tape reflections and a diffuse stereo return, without a long repeating echo."""
    mix += lead
    tap = band(lead, 190, 1600, 1)
    add(mix, tap[:, ::-1], eighth * 1.5, .19)
    add(mix, tap, eighth * 3.02, .08)
    t = np.arange(seconds(3.2)) / SR
    tail = rng.standard_normal((len(t), 2)) * (np.exp(-2.3 * t) * (1 - np.exp(-24 * t)))[:, None]
    tail = band(tail, 150, 2800, 1)
    tail /= np.sqrt((tail ** 2).sum(axis=0))
    send = band(mix, low=155)
    mix += .22 * oaconvolve(send, tail, axes=0)[:len(mix)]


# Seconds per eighth, eighths per bar, score, then changes of lead, answer and accompaniment.
TRACKS = {
    'music-1': (60 / 72 / 2, 8, AFTERGLOW, {
        0: ('soft', 'keys', 'strings'), 12: ('keys', 'soft', 'strings'),
        20: ('reed', 'keys', 'piano'), 28: ('soft', 'keys', 'strings'), 40: ('keys', 'soft', 'strings'),
    }),
    'music-2': (60 / 76 / 2, 8, NIGHT_BUS, {
        0: ('chip', 'keys', 'pluck'), 8: ('chip', 'soft', 'strings'), 16: ('chip', 'soft', 'pluck'),
        20: ('keys', 'chip', 'strings'), 28: ('reed', 'chip', 'pluck'),
        36: ('chip', 'keys', 'strings'), 44: ('soft', 'chip', 'strings'),
    }),
    'music-3': (60 / 51 / 3, 6, PALE_ORBIT, {
        0: ('keys', 'reed', 'piano'), 8: ('keys', 'reed', 'strings'), 16: ('soft', 'reed', 'piano'),
        24: ('keys', 'soft', 'strings'), 32: ('reed', 'keys', 'strings'), 40: ('keys', 'reed', 'piano'),
        48: ('keys', 'reed', 'strings'), 56: ('soft', 'keys', 'strings'),
    }),
}


def render(name):
    eighth, meter, score, changes = TRACKS[name]
    bar = eighth * meter
    mix = np.zeros((seconds(len(score) * bar + 2), 2))
    lead = np.zeros_like(mix)
    rng = np.random.default_rng(1983)
    for i, (chord, melody, *answer) in enumerate(score):
        if i in changes:
            instruments = changes[i]
        start = i * bar
        backing(mix, start, bar, chord, instruments[2], rng)
        for j, line in enumerate([melody, *answer]):
            for offset, freq, length in notes(line, meter):
                sound = voice(instruments[j], freq, length * eighth, rng.uniform(0, TAU))
                velocity = (.105 if j == 0 else .070) * rng.uniform(.87, 1.06)
                when = start + offset * eighth + rng.uniform(.0, .027)
                add(lead, stereo(sound, -.09 if j == 0 else .36), when, velocity)
    space(mix, lead, eighth, rng)
    if name == 'music-1':
        opening(mix, bar)
    mix = band(np.tanh(mix * 1.5) / 1.5, 35, 4300)
    mix[-seconds(1.7):] *= np.linspace(1, 0, seconds(1.7))[:, None] ** 2
    return mix


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for track in sys.argv[2:] or TRACKS:
        audio = render(track)
        wavfile.write(out / f'{track}.wav', SR, audio.astype(np.float32))
        print(f'{track}: {len(audio) / SR:.3f} s', flush=True)
