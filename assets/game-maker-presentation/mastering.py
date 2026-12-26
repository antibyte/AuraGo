"""Offline mastering for recorded layers. All audio arithmetic uses 48 kHz float PCM."""
from dataclasses import asdict
import io
import subprocess
import wave
import zipfile

import numpy as np

from acquire import digest
from sound_design import LOOP_DB, LOOP_MIXES, SHOTS, Layer

RATE = 48000


def decode(layer, inputs, period):
    key, _, stem = layer.source.partition(':')
    path, meta = inputs[key]
    origin = {k: v for k, v in meta.items() if k not in ('shared', 'file')}
    origin['source_id'] = key
    if stem:
        member = 'Audio/' + stem + '.ogg'
        with zipfile.ZipFile(path) as archive:
            raw = archive.read(member)
        origin.update(member=member, member_sha256=digest(raw))
    else:
        raw = path.read_bytes()
    # Resample with the decoder's band-limited filter before mixing. Time
    # selections refer to source seconds, including for pitched layers.
    length = (period + 1.02) * layer.rate if period else layer.length
    filters = (f'atrim=start={layer.start}:duration={length},asetpts=PTS-STARTPTS,'
               f'aresample={RATE},asetrate={round(RATE * layer.rate)},aresample={RATE},'
               f'highpass=f={layer.hp},lowpass=f={layer.lp}')
    data = subprocess.run([
        'ffmpeg', '-v', 'error', '-i', 'pipe:0', '-af', filters,
        '-ac', '2' if period else '1',
        '-f', 'f32le', 'pipe:1'
    ], input=raw, stdout=subprocess.PIPE, check=True).stdout
    x = np.frombuffer(data, dtype='<f4').reshape(-1, 2 if period else 1).astype(np.float64)
    if not len(x) or not np.isfinite(x).all() or np.max(np.abs(x)) < 1e-6:
        raise ValueError('Silent or invalid source: ' + layer.source)
    # A few field recordings have isolated impulses tens of dB above the
    # useful material. Soften only the very tips before balancing the layers.
    crest = {'0988': 2, 'foley-rain': 8, 'foley-shot1': 11, 'foley-shot3': 11,
             '0952': 9, 'cards:card-shuffle': 10}.get(layer.source)
    if crest:
        knee = crest * np.sqrt(np.mean(x * x))
        x = knee * np.tanh(x / knee)
        origin['soft_peak_rms_ratio'] = crest
    defaults = asdict(Layer(layer.source))
    origin['mix'] = {k: v for k, v in asdict(layer).items() if defaults[k] != v}
    return x, origin


def loop(x, period):
    # Join two different stretches of the same take at equal power. Both
    # channels use the same ramp. At the file wrap the samples are consecutive.
    n = period * RATE
    if len(x) < n + RATE:
        raise ValueError(f'Need {period + 1}s of loop material, got {len(x) / RATE:.3f}s')
    phase = np.linspace(0, np.pi / 2, RATE)[:, None]
    x[:RATE] = x[n:n + RATE] * np.cos(phase) + x[:RATE] * np.sin(phase)
    return x[:n]


def trim(x):
    # Preserve the onset and quiet decay. A take sliced out of a longer
    # recording receives a longer release than a short dry switch contact.
    active = np.flatnonzero(np.abs(x[:, 0]) > np.max(np.abs(x)) * .006)
    x = x[max(0, active[0] - 192):active[-1] + 1201]
    attack = min(72, len(x) // 6)
    release = min(7200, len(x) // 6)
    x[:attack] *= np.linspace(0, 1, attack)[:, None]
    x[-release:] *= np.linspace(1, 0, release)[:, None]
    return x


def level(x, continuous):
    if continuous:
        return np.sqrt(np.mean(x * x))
    # The loudest 50 ms matters more than the length of a tail. Weight the
    # presence band so high chimes don't dominate over physical contacts.
    y = x[:, 0]
    energy = y * y
    energy[1:] += 1.8 * np.diff(y) ** 2
    window = min(RATE // 20, len(y))
    sums = np.cumsum(np.r_[0, energy])
    return np.sqrt(np.max(sums[window:] - sums[:-window]) / window)


def master(sound, category, inputs):
    period = 0
    if sound in LOOP_MIXES:
        period, *layers = LOOP_MIXES[sound]
    else:
        layers = SHOTS[sound]
    mix = []
    origins = []
    for layer in layers:
        x, origin = decode(layer, inputs, period)
        origins.append(origin)
        x = loop(x, period) if period else trim(x)
        x *= 10 ** (layer.db / 20) / level(x, period)
        if period:
            x *= np.sqrt([1 - layer.pan, 1 + layer.pan])
        mix.append((round(layer.delay * RATE / 1000), x))

    size = max(start + len(x) for start, x in mix)
    y = np.zeros((size, 2 if period else 1))
    for start, x in mix:
        y[start:start + len(x)] += x
    if period:
        y -= y.mean(axis=0)
        # Narrow the brook's wide microphone pair for mono phone speakers.
        if sound == 'stream':
            y = .75 * y + .25 * y.mean(axis=1, keepdims=True)
        target = LOOP_DB[sound]
    elif sound in ('ui-hover', 'ui-slider', 'ui-type'):
        target = -24
    else:
        target = {'ui': -21, 'movement': -18, 'magic': -18, 'feedback': -18}.get(category, -16)
    y *= min(10 ** (target / 20) / level(y, period), .62 / np.max(np.abs(y)))
    pcm = np.rint(y * 32767).astype('<i2')
    out = io.BytesIO()
    with wave.open(out, 'wb') as w:
        w.setnchannels(y.shape[1])
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())
    origin = dict(license='CC0-1.0', layers=origins,
                  processing='Filtered layers at 48 kHz, ' +
                  ('equal-power loop overlap' if period else 'contact trim and fades') +
                  ', level matched with -4.15 dBFS peak ceiling, PCM16')
    return out.getvalue(), size / RATE, origin
