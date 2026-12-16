"""Offline mastering for Voxel Territory. No network, credentials or model runtime."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from time import sleep

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy import signal

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "ui/3d/voxel-territory"
CATALOG = HERE / "soundtrack.json"
RATE = 44100
BOOTS = ("stone", "wood", "sand", "snow")
PERCUSSIVE = ("shot", "crack", "glass", "whip", "burst", "inferno", "blast", "impact",
              "scope", "pistol", "demolition", "thunder", "tank", "mine", "dirt", "smash", "hit", "switch",
              "metal", "click", "launch", "lob", *BOOTS)
# End the late room tail well before it can build up on a sustained run.
# Times are measured from the first audible transient, in milliseconds.
RELEASE = {
    "lob": (60, 300), "tank": (55, 188), "burst": (92, 580), "mine": (100, 550),
    "crack": (18, 83),
}
# Mix independent attacks offline. Both takes in a family share a little
# texture from the same raw file, so a burst keeps a consistent timbre.
# Each row sets the secondary source, blend, upper cutoff in Hz and length in ms.
REPORTS = {
    "shot1": ("shot3", 0.52, 7900, 198),
    "shot2": ("shot1", 0.28, 8200, 168),
    "shot3": ("pistol", 0.42, 6800, 214),
    "scope": ("shot3", 0.71, 5900, 254),
    "pistol": ("crack", 0.22, 8900, 148),
}


def filter_band(x, frequency, mode, order=2):
    sections = signal.butter(order, frequency, mode, fs=RATE, output="sos")
    return signal.sosfilt(sections, x, axis=0)


def sustain(x, seconds):
    # Wrap the last segment into the first with complementary constant-power gains.
    n = min(len(x) // 5, round(seconds * RATE))
    phase = np.linspace(0, np.pi / 2, n)
    if x.ndim > 1:
        phase = phase[:, None]
    seam = x[-n:] * np.cos(phase) + x[:n] * np.sin(phase)
    return np.concatenate([x[n:-n], seam])


def trim(x, speech):
    # Find energy in short blocks to retain the leading consonant or first impact.
    step = RATE // 500
    blocks = x[:len(x) // step * step].reshape(-1, step)
    power = np.mean(blocks ** 2, axis=1)
    nonzero = np.flatnonzero(power > power.max() * (0.00005 if speech else 0.0015))
    if not len(nonzero):
        raise ValueError("Silent take")
    start = max(0, (nonzero[0] - (24 if speech else 3)) * step)
    end = (nonzero[-1] + 85) * step if speech else len(x)
    return x[start:end].copy()


def attack(x, length):
    x = filter_band(x, 68, "highpass")
    onset = max(0, np.argmax(np.abs(x) > np.max(np.abs(x)) * 0.14) - 100)
    x = x[onset:onset + round(RATE * length / 1000)]
    return x / np.max(np.abs(x))


def direct_sound(x, name, clips):
    key = name.removesuffix("b")
    if key in REPORTS:
        layer, blend, cutoff, length = REPORTS[key]
        body = attack(read_master("foley/" + layer, clips).mean(axis=1), length)
        body = filter_band(body, 6800, "lowpass")
        if key == "pistol":
            body = filter_band(body, 2300, "highpass")
        x = filter_band(attack(x, length), cutoff, "lowpass") + blend * body
        ms = np.arange(len(x)) * 1000 / RATE
        x *= np.exp(-np.maximum(ms - 40, 0) / (length * 0.48))
    elif name in RELEASE:
        hold, end = RELEASE[name]
        x = x[:round(RATE * end / 1000)]
        ms = np.arange(len(x)) * (1000 / RATE)
        x = x * np.cos(np.pi / 2 * np.clip((ms - hold) / (end - hold), 0, 1)) ** 2
    elif name == "launch":
        # Bring the air rush up to the ignition transient instead of a late swell.
        onset = max(0, np.argmax(np.abs(x) > np.max(np.abs(x)) * 0.33) - 1800)
        x = x[onset:onset + round(RATE * 0.58)]
        x *= 0.47 / np.max(np.abs(x))
        front = attack(read_master("foley/tank", clips).mean(axis=1), 104)
        x[:len(front)] += front * np.linspace(1, 0, len(front)) ** 2
    elif name == "dirt":
        # Only the scattered soil remains. The game already played the impact.
        x = x[round(0.315 * RATE):]
        x[:1800] *= np.linspace(0, 1, 1800)
    elif name == "thunder":
        x = filter_band(x, 1400, "lowpass")
    return x


def voice(x):
    # A narrow handset with a resonant midrange and a compressed microphone.
    # Limit the band again after saturation to remove the new harmonics.
    x = filter_band(x, 435, "highpass", 4)
    x = filter_band(x, 2680, "lowpass", 4)
    body = filter_band(x, (860, 1340), "bandpass", 1)
    presence = filter_band(x, (1730, 2350), "bandpass", 2)
    x = x + 0.52 * body + 0.34 * presence
    x = np.tanh(x * (1.65 / np.percentile(np.abs(x), 99)))
    x = filter_band(x, 435, "highpass", 2)
    return filter_band(x, 2680, "lowpass", 6)


def read_master(path, clips):
    data = HERE / "masters" / (path + ".mp3")
    if sha256(data.read_bytes()).hexdigest() != clips[path]["master_sha256"]:
        raise ValueError("Master mismatch " + path)
    x, rate = sf.read(data, always_2d=True)
    if rate != RATE:
        x = signal.resample_poly(x, RATE, rate, axis=0)
    return x


def master(path, clips):
    area, name = path.split("/")
    take = clips[path]
    x = read_master(path, clips)
    music, speech = area == "music", area in ("radio", "pain")
    stereo = music or (take.get("loop") and name not in ("static", "fire", "motor", "prop"))
    if not stereo:
        x = x.mean(axis=1)
    elif x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    x = filter_band(x, 72 if speech else 25, "highpass")
    if not take.get("loop") and not music:
        if speech or (name.startswith(PERCUSSIVE) and name.removesuffix("b") not in REPORTS):
            x = trim(x, speech)
        if area == "radio":
            if path == "radio/de-medic-4":
                # Restore the missing initial S of "Sanitäter" from the same
                # actor's first reading. Crossfade just before the first vowel.
                first = read_master("radio/de-medic", clips).mean(axis=1)
                onset = trim(filter_band(first, 72, "highpass"), True)[:round(0.209 * RATE)]
                x = x[round(0.217 * RATE):]
                fade = np.linspace(0, 1, round(0.016 * RATE))
                n = len(fade)
                x[:n] = onset[-n:] * (1 - fade) + x[:n] * fade
                x = np.concatenate([onset[:-n], x])
            x = voice(x)
        elif area == "foley":
            x = direct_sound(x, name, clips)
    if take.get("loop"):
        x = sustain(x, 0.65 if stereo else 0.31)
    else:
        tail = (1.3 if name == "theme" else 0.75) if music else 0.038
        # The menu keeps the complete performance followed by a short rest.
        head = min(len(x) // 4, round(RATE * (0.035 if music else 0.001)))
        end = min(len(x) // 3, round(RATE * tail))
        x[:head] *= np.linspace(0, 1, head).reshape(x[:head].shape[:1] + (1,) * (x.ndim - 1))
        x[-end:] *= np.linspace(1, 0, end).reshape(x[-end:].shape[:1] + (1,) * (x.ndim - 1)) ** 2
    # Gate by BS.1770 loudness. Short clicks use a padded measurement window.
    pad = max(0, RATE // 2 - len(x))
    measured = np.pad(x, [(0, pad)] + [(0, 0)] * (x.ndim - 1))
    level = pyln.Meter(RATE).integrated_loudness(measured)
    target = {"music": -17, "pain": -21, "radio": -17}.get(area, -21 if take.get("loop") else -18)
    if name in ("blast", "inferno", "burst", "mine", "demolition", "impact"):
        target = -15.5
    # Retain short high-crest attacks instead of driving them into saturation.
    gunshot = name.removesuffix("b") in REPORTS
    if gunshot:
        x *= 0.79 / np.max(np.abs(x))
    else:
        x *= min(10 ** ((target - level) / 20), 1.65 / np.max(np.abs(x)))
        # Smooth just the upper excursions, leaving quiet ambience intact.
        hot = np.abs(x) > 0.49
        x[hot] = np.sign(x[hot]) * (0.49 + 0.305 * np.tanh((np.abs(x[hot]) - 0.49) / 0.305))
    if not np.all(np.isfinite(x)) or np.max(np.abs(x)) < 0.02:
        raise ValueError("Invalid level " + path)
    codec = (["libopus", "-b:a", "40k", "-vbr", "on"] if area == "pain" else
             ["libvorbis", "-q:a", "6" if music or gunshot else "4"])
    args = ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac",
            "2" if stereo else "1", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact",
            "-flags:a", "+bitexact", "-c:a", *codec, "-f", "ogg", "-"]
    # Lossy coding can overshoot even when all input samples are below full
    # scale. Check the decoded signal at 4x in bounded blocks, then trim and
    # re-encode only the takes that actually need extra headroom.
    for _ in range(4):
        payload = subprocess.run(args, input=x.astype("<f4").tobytes(), stdout=subprocess.PIPE, check=True).stdout
        with sf.SoundFile(BytesIO(payload)) as stream:
            peak = max(float(np.max(np.abs(signal.resample_poly(block, 4, 1, axis=0))))
                       for block in stream.blocks(blocksize=65536, overlap=32, dtype="float32"))
        if peak <= 0.9:
            break
        x *= 0.81 / peak
    else:
        raise ValueError("Encoded peak too high " + path)
    info = sf.info(BytesIO(payload))
    return payload, dict(sha256=sha256(payload).hexdigest(), duration_seconds=round(info.duration, 4),
                         channels=info.channels, peak_4x=round(peak, 5))


def publish(path, payload):
    if path.exists() and path.read_bytes() == payload:
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        staged = Path(handle.name)
        handle.write(payload)
    try:
        for attempt in range(6):
            try:
                staged.replace(path)
                return
            except PermissionError:
                if attempt == 5:
                    raise
                sleep(0.1 * (attempt + 1))
    finally:
        staged.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    clips = json.loads(CATALOG.read_text(encoding="utf-8"))
    for name, take in clips.items():
        path = DEST / (name + ".ogg")
        payload, info = master(name, clips)
        if args.check:
            if payload != path.read_bytes() or any(take.get(k) != v for k, v in info.items()):
                raise ValueError("Stale mix " + name)
        else:
            publish(path, payload)
            take.update(info)
    if not args.check:
        publish(CATALOG, (json.dumps(clips, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    print("Verified" if args.check else "Mastered", len(clips), "clips")


if __name__ == "__main__":
    main()
