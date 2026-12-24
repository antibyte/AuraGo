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
GRENADES = ("foley/hand-grenade", "foley/hand-grenade-2", "foley/hand-grenade-3", "foley/hand-grenade-4")
BOOTS = ("stone", "wood", "sand", "snow", "mud")
PERCUSSIVE = ("glass", "whip", "impact", "smash", "hit", "switch", "metal", "click",
              "helmet", "pressure", "trunk-snap", "pack-", "kit", "draw", "rung", "body",
              "brass", "chip", "deflect", "glass-chip", "plaster", "pin", "vent", "flyby",
              "pliers", "first-aid", "syringe", "winded", "map-fold", "latch", "grenade-soft", *BOOTS)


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


def valve_radio(x):
    # A small wooden cabinet and a single paper cone. Round loud peaks
    # before the output filter, keeping the instruments clear of the hiss.
    x = filter_band(x, (145, 4850), "bandpass", 3)
    x += 0.32 * filter_band(x, (640, 1340), "bandpass")
    x = np.tanh(x * (0.25 / np.sqrt(np.mean(x ** 2))))
    x += 0.003 * np.random.default_rng(1941).standard_normal(len(x))
    x = filter_band(x, (125, 4400), "bandpass", 3)
    # Preserve the recorded cadence and downbeat across the tuning gap.
    return signal.resample(sustain(x, 0.045), RATE * 30)


def field_receiver(x):
    # Blend the receiver noise through the splice, then restore the exact
    # period. Key a quiet callsign over it, with rounded edges like a valve set.
    x = signal.resample(sustain(filter_band(x, (225, 4900), "bandpass"), 0.095), RATE * 10)
    rms = np.sqrt(np.mean(x ** 2))
    t = np.arange(len(x)) / RATE
    for start, frequency, drift in ((0.95, 1370, -1170), (6.14, 920, 820)):
        u = t - start
        x += 0.47 * rms * np.exp(-((u - 0.23) / 0.132) ** 2) * np.sin(2 * np.pi * u * (frequency + drift * u / 2))
    unit = 0.071
    for start, code, hz in ((2.54, "...- -", 753), (7.39, "-.-", 794)):
        for symbol in code:
            if symbol == " ":
                start += 2 * unit
                continue
            length = unit if symbol == "." else 3 * unit
            i, n = round(start * RATE), round(length * RATE)
            x[i:i+n] += 1.17 * rms * signal.windows.tukey(n, 0.014 / length) * np.sin(2 * np.pi * hz * t[i:i+n])
            start += length + unit
    return x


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


def original_effect(take):
    # Reproduce the original short CC0 clips at 48 kHz, without the 44.1 kHz
    # speech and ambience mastering chain. Pin the encoded bytes as well.
    recipe_path = ("foley/blasts.json" if take["cc0_id"] in ("blast-heavy", "blast-dry")
                   else "foley/sources.json")
    recipe = json.loads((HERE / recipe_path).read_text(encoding="utf-8"))
    item = next(i for i in recipe["sounds"] if i["id"] == take["cc0_id"])
    source = HERE / "foley" / item["input"]
    if item["inputSha256"] != take["master_sha256"] or sha256(source.read_bytes()).hexdigest() != item["inputSha256"]:
        raise ValueError("CC0 source mismatch " + item["id"])
    fmt = recipe["encoding"]
    cut = (f"atrim=start={item['start']}:end={item['end']},asetpts=PTS-STARTPTS"
           if "start" in item else "anull")
    ff = ["ffmpeg", "-v", "error", "-nostdin"]
    mono = ["-ar", str(fmt["sampleRate"]), "-ac", "1"]
    if "layers" in item:
        import runpy
        renderer = runpy.run_path(str(HERE / "foley" / "render_blasts.py"))
        pcm = renderer["render"](HERE / "foley", recipe, item["id"], fmt["sampleRate"])
    else:
        pcm = subprocess.check_output(ff + ["-i", str(source), "-filter_complex", f"[0:a]{cut}[out]",
                                           "-map", "[out]", "-vn", *mono, "-f", "f32le", "-"])
    gain = item["targetPeakDbfs"] - 20 * np.log10(float(np.abs(np.frombuffer(pcm, "<f4")).max()))
    payload = subprocess.check_output(ff + [
        "-f", "f32le", *mono, "-i", "-", "-af", f"volume={gain:.8f}dB", "-c:a", "libvorbis",
        "-q:a", str(fmt["quality"]), "-map_metadata", "-1", "-fflags", "+bitexact",
        "-flags:a", "+bitexact", "-f", "ogg", "-"], input=pcm)
    if sha256(payload).hexdigest() != take["sha256"]:
        raise ValueError("Original mix mismatch " + item["id"])
    data, rate = sf.read(BytesIO(payload))
    peak = float(np.max(np.abs(signal.resample_poly(data, 4, 1))))
    return payload, dict(duration_seconds=round(len(data) / rate, 4), channels=1, peak_4x=round(peak, 5))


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


def read_master(path, clips, supplied=None):
    data = (supplied or {}).get(path, HERE / "masters" / (path + ".mp3"))
    if sha256(data.read_bytes()).hexdigest() != clips[path]["master_sha256"]:
        raise ValueError("Master mismatch " + path)
    x, rate = sf.read(data, always_2d=True)
    if rate != RATE:
        x = signal.resample_poly(x, RATE, rate, axis=0)
    return x


def sound_master(path, clips):
    source = HERE / "masters" / (path + ".wav")
    if sha256(source.read_bytes()).hexdigest() != clips[path]["master_sha256"]:
        raise ValueError("Master mismatch " + path)
    x, rate = sf.read(source)
    if rate != 48000:
        raise ValueError("Expected a 48 kHz WAV " + path)
    return x, rate


def collapse_mix(x, rumble, take, rate):
    # Open on the fracture. Slow the close sounds to give beams and
    # tiles weight, retaining their individual impacts and release.
    x = x[round(rate * take["start_ms"] / 1000):]
    x = signal.resample_poly(x, 100, take["speed_percent"])
    x = signal.sosfilt(signal.butter(2, (36, 8800), "bandpass", fs=rate, output="sos"), x)
    meter = pyln.Meter(rate)
    x *= 10 ** ((-18 - meter.integrated_loudness(x)) / 20)
    if "rumble_ms" in take:
        # Use a different piece of the stone recording beneath each
        # lighter take. Leave the first crack and last chips exposed.
        start = round(rate * take["rumble_ms"] / 1000)
        n = round(rate * 1.65)
        bed = signal.sosfilt(signal.butter(2, (42, 640), "bandpass", fs=rate, output="sos"),
                            rumble[start:start + n])
        bed *= 10 ** ((-26 - meter.integrated_loudness(bed)) / 20)
        x[:n] += bed * signal.windows.tukey(n, 0.26) * np.linspace(1, 0.2, n)
    else:
        # The stone recording ends in motion. Recede before the last thump.
        n = round(rate * 1.54)
        x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 4
    scatter_stones(x, take["stones_ms"], rate)
    x = x[:round(3.35 * rate)]
    x[:48] *= np.linspace(0, 1, 48)
    x[-4800:] *= np.linspace(1, 0, 4800)
    x *= 10 ** ((-17.5 - meter.integrated_loudness(x)) / 20)
    return 0.84 * np.tanh(x / 0.84)


def scatter_stones(x, strikes, rate):
    # A few real stone strikes give the settling debris a different rhythm
    # per recording. Retain the CC0 hash check used by the blast recipes.
    rock = next(s for s in json.loads((HERE / "foley/blasts.json").read_text(encoding="utf-8"))["sources"]
                if s["id"] == "1022")
    path = HERE / "foley/source" / rock["file"]
    if sha256(path.read_bytes()).hexdigest() != rock["sha256"]:
        raise ValueError("Stone master mismatch")
    stones, sr = sf.read(path)
    for i, (start_ms, at) in enumerate(zip(strikes, (0.055, 0.29, 0.52, 0.91, 1.53), strict=True)):
        start = round(sr * start_ms / 1000)
        piece = stones[start:start + round(sr * 0.75)]
        piece = signal.resample(piece, round(rate * (1.24 - 0.12 * i)))
        piece *= signal.windows.tukey(len(piece), 0.04)
        offset = round(rate * at)
        x[offset:offset + len(piece)] += piece * ((0.29 - 0.046 * i) / np.max(np.abs(piece)))


def machine_gun(x, rate):
    # Keep a short crack, then darken the noisy tail before the next round.
    # The complementary split preserves the shot's phase and onset.
    body = signal.sosfiltfilt(signal.butter(2, 3050, fs=rate, output="sos"), x)
    treble = 0.115 + 0.245 * np.exp(-np.arange(len(x)) / (0.012 * rate))
    return 1.21 * (body + treble * (x - body))


def master(path, clips, supplied=None):
    area, name = path.split("/")
    take = clips[path]
    if "cc0_id" in take:
        return original_effect(take)
    if take.get("source") == "OpenAI Sound":
        x, rate = sound_master(path, clips)
        if "stones_ms" in take:
            bed = sound_master("foley/fall-3", clips)[0].mean(axis=1) if "rumble_ms" in take else None
            x = collapse_mix(x.mean(axis=1), bed, take, rate)
            return encode(path, x, rate, ["libvorbis", "-q:a", "5"])
        if x.ndim != 1 or not 0 < len(x) < rate:
            raise ValueError("Expected a short mono 48 kHz report " + path)
        if name == "shot-mg42":
            x = machine_gun(x, rate)
        return encode(path, x, rate, ["libvorbis", "-q:a", "6"])
    # The class film uses both variations of the same march.
    x = read_master("music/briefing" if path == "music/training" else path, clips, supplied)
    music, speech = area == "music", area in ("radio", "pain", "tunnel", "briefing", "warning", "medic")
    mono_loops = ("static", "fire", "flame-jet", "motor", "prop", "ratchet", "handsaw", "hammer", "tracks", "wheels", "projector", "post-radio")
    if path == "music/briefing":
        # Enter on the downbeat of the second variation, retaining the complete
        # brass cadence and the acoustic decay of the last chord.
        x = x[round(18.5 * RATE):]
    broadcast = path.startswith("music/valve-")
    stereo = not broadcast and (music or (take.get("loop") and name not in mono_loops))
    if not stereo:
        x = x.mean(axis=1)
    elif x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    x = filter_band(x, 72 if speech else 25, "highpass")
    # The raw performances include multiple efforts. Keep a single breath
    # per recovery and a single sustained cry per fall.
    if area == "pain" and name.startswith("rise-"):
        end = (0.66, 0.96, 1.0, 1.2, 1.05, 1.38, 0.95, 1.16, 0.94, 0.67)[int(name[5:]) - 1]
        x = x[:round(RATE * end)]
    if path == "pain/fall-1":
        x = x[round(RATE * 1.19):]
    if path == "pain/fall-3":
        x = x[:round(RATE * 1.48)]
    if name == "mine-pressure":
        # Follow the mechanical snap with a short, band-limited air release.
        x = trim(x, False)[:round(0.35 * RATE)]
        air = np.random.default_rng(814).standard_normal(round(0.54 * RATE))
        air = filter_band(filter_band(air, 2600, "highpass"), 7800, "lowpass")
        air *= 0.18 * np.max(np.abs(x)) / np.max(np.abs(air))
        t = np.linspace(0, 1, len(air))
        air *= np.minimum(1, t * 18) * (1 - t) ** 1.5
        offset = round(0.072 * RATE)
        x = np.pad(x, (0, offset + len(air) - len(x)))
        x[offset:] += air
    # Only the old Pixabay blast has a silent tail. Preserve the full grenade decay.
    if name == "mortar-impact":
        x = x[:round(RATE * 1.94)]
    elif name == "rocket-impact":
        # The first pressure transient of take 5 begins at 53 ms.
        x = x[round(RATE * 0.048):]
    elif name == "rocket-launch":
        # The shoulder launch starts at 0.647 s. Leave its attack intact
        # and end after the echo recedes into the recording's noise floor.
        x = x[round(RATE * 0.635):round(RATE * 4.65)]
    elif name == "grenade-soft":
        # Soft ground absorbs the bright snap. Retain the low thud and dirt scuff.
        x = filter_band(x, 1550, "lowpass")
    elif name == "grenade-impact":
        # Cue the first clink on contact. Keep the rattle and last tap, then
        # leave out the recording's long bed of background noise.
        x = x[round(RATE * 0.192):round(RATE * 2.89)]
    elif name == "gas-grenade":
        x = filter_band(x, 10900, "lowpass")
    if area == "briefing" or path in ("music/briefing", "music/training"):
        # Optical print transfer. Preserve the low register of the narrator.
        x = filter_band(x, 5650 if speech else 6700, "lowpass", 4)
        if speech:
            x = np.tanh(x * 1.65)
    distant = name.startswith("far-")
    aircraft = name in ("far-flight", "far-formation")
    if distant:
        cutoff = 900 if name in ("far-booms", "far-rumble") else 1850 if aircraft else 2350
        x = filter_band(x, cutoff, "lowpass")
    if not take.get("loop") and not music:
        if area == "pain" and name.startswith("burn-"):
            # Use one sustained effort from each double take, including its release.
            onset = 0.06 if name == "burn-1" else 1.34
            x = x[round(RATE * onset):round(RATE * onset) + 2 * RATE]
        elif area == "pain" and name.startswith("hit-"):
            # Isolate a single reflex, before the next breath or second sound.
            start, end = take["cut_ms"]
            x = x[round(RATE * start / 1000):round(RATE * end / 1000)]
        elif name.startswith("bulb-"):
            x = trim(filter_band(x, 245, "highpass"), False)
            if name in ("bulb-1", "bulb-2"):
                # Give the two fine fragment showers a short vacuum pop.
                pop = read_master("foley/bulb-5", clips).mean(axis=1)
                pop = trim(filter_band(pop, 330, "highpass"), False)[:round(0.083 * RATE)]
                pop = signal.resample(pop, round(len(pop) * (0.82 if name == "bulb-1" else 0.94)))
                pop *= np.linspace(1, 0, len(pop)) ** 1.4
                x[:len(pop)] += pop * (1.3 * np.max(np.abs(x)) / np.max(np.abs(pop)))
        elif name.startswith("body-hit-"):
            # Cut each delivery just before the first tight cloth snap. The
            # fourth take has a long scrape before the jacket finally tears.
            onset = (0.102, 0.044, 0, 0.248, 0.071)[int(name[9:]) - 1]
            x = x[round(RATE * onset):round(RATE * (onset + 0.18))]
            x = filter_band(x, 8500, "lowpass")
            x[:44] *= np.linspace(0, 1, 44)
            # Let the air peak just ahead of contact, within the same cue.
            # A real near miss still plays its own longer, directional pass.
            air = read_master("foley/bullet-pass", clips).mean(axis=1)
            air = air[round(RATE * 0.183):round(RATE * 0.247)]
            air = filter_band(air, (1350, 8100), "bandpass")
            air *= np.sin(np.linspace(0, np.pi, len(air))) ** 2
            air *= 0.115 * np.max(np.abs(x)) / np.max(np.abs(air))
            x = np.pad(x, (round(RATE * 0.032), 0))
            x[:len(air)] += air
        elif speech or path in GRENADES or name.startswith(PERCUSSIVE):
            x = trim(x, speech)
        if name == "dry-fire":
            # Keep the sear and hammer together, excluding the later release.
            x = trim(x, False)[:round(RATE * 0.18)]
        if name == "helmet":
            x = x[:round(RATE * 0.19)]
        if name == "bullet-pass":
            x = trim(filter_band(x, 7900, "lowpass"), False)[:round(RATE * 0.175)]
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
    if broadcast:
        x = valve_radio(x)
    elif name == "post-radio":
        x = field_receiver(x)
    elif take.get("loop"):
        x = sustain(x, 0.65 if stereo else 0.31)
    else:
        tail = (1.3 if name == "theme" else 0.75) if music else 0.038
        # The menu keeps the complete performance followed by a short rest.
        head = min(len(x) // 4, round(RATE * (0.035 if music else 0.001)))
        end = min(len(x) // 3, round(RATE * tail))
        if distant:
            head = round(RATE * (1.65 if aircraft else 0.065))
            end = round(RATE * (2.1 if aircraft else 0.8))
        x[:head] *= np.linspace(0, 1, head).reshape(x[:head].shape[:1] + (1,) * (x.ndim - 1))
        x[-end:] *= np.linspace(1, 0, end).reshape(x[-end:].shape[:1] + (1,) * (x.ndim - 1)) ** 2
    # Gate by BS.1770 loudness. Short clicks use a padded measurement window.
    pad = max(0, RATE // 2 - len(x))
    measured = np.pad(x, [(0, pad)] + [(0, 0)] * (x.ndim - 1))
    level = pyln.Meter(RATE).integrated_loudness(measured)
    target = {"music": -17, "pain": -21, "medic": -22, "radio": -17, "warning": -15}.get(area, -21 if distant or take.get("loop") else -18)
    if broadcast:
        target = -20
    if path in GRENADES or name in ("mortar-impact", "rocket-launch", "rocket-impact"):
        target = -16
    if name == "gas-grenade":
        target = -21
    if name.startswith("bulb-"):
        target = -19
    if name == "impact":
        target = -15.5
    if name.startswith("body-hit-") or name == "bullet-pass":
        target = -21 if name != "bullet-pass" else -25
    x *= min(10 ** ((target - level) / 20), 1.65 / np.max(np.abs(x)))
    # Smooth just the upper excursions, leaving quiet ambience intact.
    hot = np.abs(x) > 0.49
    x[hot] = np.sign(x[hot]) * (0.49 + 0.305 * np.tanh((np.abs(x[hot]) - 0.49) / 0.305))
    if not np.all(np.isfinite(x)) or np.max(np.abs(x)) < 0.02:
        raise ValueError("Invalid level " + path)
    codec = (["libopus", "-b:a", "40k", "-vbr", "on"] if area == "pain" else
             ["libvorbis", "-q:a", "6" if music else "4"])
    return encode(path, x, RATE, codec)


def encode(path, x, rate, codec):
    channels = 1 if x.ndim == 1 else x.shape[1]
    args = ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(rate), "-ac",
            str(channels), "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact",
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
    parser.add_argument("--pixabay-dir", type=Path, help="Source MP3 directory for mortar and smoke")
    parser.add_argument("--hand-grenade", type=Path, nargs=len(GRENADES), metavar="MP3",
                        help="Four supplied hand grenade MP3s in take order (1 through 4)")
    parser.add_argument("--rocket-launch", type=Path, help="Supplied shoulder launcher MP3")
    parser.add_argument("--grenade-impact", type=Path, help="Supplied grenade landing MP3")
    args = parser.parse_args()
    supplied = {
        **dict(zip(GRENADES, args.hand_grenade or [None] * len(GRENADES), strict=True)),
        "foley/grenade-impact": args.grenade_impact,
        "foley/rocket-launch": args.rocket_launch,
        "foley/mortar-impact": args.pixabay_dir and args.pixabay_dir / "freesound_community-explosion-6055.mp3",
        "foley/gas-grenade": args.pixabay_dir and args.pixabay_dir / "freesound_community-gas-grenade-95255.mp3",
    }
    clips = json.loads(CATALOG.read_text(encoding="utf-8"))
    for name, take in clips.items():
        path = DEST / (name + ".ogg")
        # The supplied originals stay outside the repository. Normal offline
        # checks still verify the shipped game effects against their pins.
        if name in supplied and supplied[name] is None:
            if sha256(path.read_bytes()).hexdigest() != take["sha256"]:
                raise ValueError("Stale supplied effect " + name)
            continue
        payload, info = master(name, clips, supplied)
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
