#!/usr/bin/env python3
"""Render the original Voxel Territory score from its bundled recordings."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

sys.dont_write_bytecode = True

import numpy as np
import scipy
import scipy.signal
import soundfile as sf

from prepare_sources import (
    IR_PATH,
    MANIFEST_PATH,
    ROOT,
    SAMPLE_DIR,
    SFZ_DIR,
    collect_sample_uses,
    load_json,
    parse_map,
    select_region,
    sha256,
    verify_manifest,
)


SCORE_PATH = ROOT / "composition.json"
TITLE_PATH = ROOT / "title.json"
OUTPUT_DIR = ROOT.parents[2] / "disposable" / "_vt_legacy_audio" / "music"
SCRATCH_DIR = ROOT.parents[2] / "disposable" / "_vtmusic" / "rendered"
SAMPLE_RATE = 48_000
WET_GAIN = 0.18
LOUDNORM_HEADROOM_DB = -24.0
TRACK_PANS = {
    "solo_violin": -0.12,
    "cello": -0.22,
    "viola": 0.22,
    "horn": 0.10,
    "harp": 0.34,
    "timpani": 0.0,
}
TRACK_GAINS_DB = {
    "solo_violin": -4.5,
    "cello": -3.0,
    "viola": -5.0,
    "horn": -5.0,
    "harp": -8.0,
    "timpani": -8.0,
}
TRACK_RELEASE_SECONDS = {
    "solo_violin": 0.42,
    "cello": 0.55,
    "viola": 0.60,
    "horn": 0.45,
    "harp": 0.18,
    "timpani": 0.03,
}
PERCUSSIVE_TRACKS = {"harp", "timpani"}


def db_to_gain(db: float) -> float:
    return 10.0 ** (db / 20.0)


class SampleRenderer:
    def __init__(self) -> None:
        self._maps: dict[str, tuple[str, list[dict]]] = {}
        self._raw: dict[Path, tuple[np.ndarray, int]] = {}
        self._pitched: dict[tuple[Path, int, int], np.ndarray] = {}

    def region(self, map_name: str, pitch: int, velocity: int) -> tuple[str, dict]:
        if map_name not in self._maps:
            self._maps[map_name] = parse_map(SFZ_DIR / map_name)
        default_path, regions = self._maps[map_name]
        selected = select_region(regions, pitch, velocity)
        sample_path = SAMPLE_DIR / default_path / selected["sample"]
        return str(sample_path.relative_to(ROOT)), selected

    def sample(self, relative_path: str, pitch: int, pitch_center: int) -> np.ndarray:
        path = ROOT / relative_path
        key = (path, pitch, pitch_center)
        if key in self._pitched:
            return self._pitched[key]
        if path not in self._raw:
            source, sample_rate = sf.read(path, dtype="float32", always_2d=True)
            mono = np.mean(source, axis=1, dtype=np.float32)
            self._raw[path] = (mono, sample_rate)
        source, sample_rate = self._raw[path]
        pitch_ratio = 2.0 ** ((pitch - pitch_center) / 12.0)
        ratio = Fraction(SAMPLE_RATE / (sample_rate * pitch_ratio)).limit_denominator(16_384)
        rendered = scipy.signal.resample_poly(
            source, ratio.numerator, ratio.denominator
        ).astype(np.float32, copy=False)
        self._pitched[key] = rendered
        return rendered

    @staticmethod
    def _natural_end(samples: np.ndarray, sample_rate: int, threshold: float = 0.0015) -> int:
        block = max(1, int(sample_rate * 0.08))
        peak = float(np.max(np.abs(samples)))
        if peak == 0:
            return len(samples)
        active_end = 0
        for start in range(0, len(samples), block):
            segment = samples[start : start + block]
            rms = float(np.sqrt(np.mean(np.square(segment, dtype=np.float64))))
            if rms > peak * threshold:
                active_end = start + len(segment)
        if not active_end:
            return len(samples)
        return min(len(samples), active_end + int(sample_rate * 0.12))

    def note(
        self,
        map_name: str,
        instrument: str,
        pitch: int,
        velocity: int,
        duration_seconds: float,
        gain_db: float,
        intensity: float,
    ) -> np.ndarray:
        relative, region = self.region(map_name, pitch, velocity)
        source = self.sample(relative, pitch, region["pitch_keycenter"])
        hold = max(1, int(round(duration_seconds * SAMPLE_RATE)))
        release_seconds = TRACK_RELEASE_SECONDS[instrument]
        release = max(1, int(round(release_seconds * SAMPLE_RATE)))

        if instrument in PERCUSSIVE_TRACKS:
            end = self._natural_end(source, SAMPLE_RATE)
            rendered = source[:end].copy()
            if len(rendered) > 1:
                fade = min(int(SAMPLE_RATE * 0.025), len(rendered) // 2)
                if fade:
                    rendered[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
        else:
            end = min(len(source), hold + release)
            rendered = source[:end].copy()
            if len(rendered) < hold:
                rendered = np.pad(rendered, (0, hold - len(rendered)))
            fade_in = min(int(SAMPLE_RATE * 0.018), len(rendered) // 3)
            if fade_in:
                rendered[:fade_in] *= np.sin(
                    np.linspace(0.0, math.pi / 2.0, fade_in, dtype=np.float32)
                )
            fade_start = min(hold, len(rendered))
            fade_end = min(len(rendered), hold + release)
            if fade_end > fade_start:
                fade = 0.5 + 0.5 * np.cos(
                    np.linspace(0.0, math.pi, fade_end - fade_start, dtype=np.float32)
                )
                rendered[fade_start:fade_end] *= fade
            if len(rendered) > 1:
                edge = min(64, len(rendered) // 3)
                if edge:
                    rendered[-edge:] *= np.linspace(1.0, 0.0, edge, dtype=np.float32)

        velocity_gain = max(0.0, min(1.2, velocity / 90.0))
        sample_gain = db_to_gain(float(region["volume"]))
        part_gain = db_to_gain(gain_db)
        return rendered * (velocity_gain * sample_gain * part_gain * intensity)


def theme_intensity(bar: int, beat: float) -> float:
    points = (
        (0.0, -0.8),
        (4.0, 0.2),
        (8.0, -0.4),
        (12.0, 0.6),
        (16.0, 2.2),
        (20.0, 0.5),
        (24.0, -0.8),
    )
    position = bar + beat / 4.0
    for (left_pos, left_db), (right_pos, right_db) in zip(points, points[1:]):
        if left_pos <= position <= right_pos:
            amount = (position - left_pos) / (right_pos - left_pos)
            return db_to_gain(left_db + (right_db - left_db) * amount)
    return db_to_gain(points[-1][1])


def theme_notes(score: dict) -> list[dict]:
    notes: list[dict] = []
    parts = score["parts"]
    for instrument in ("solo_violin", "horn"):
        for bar, beat, duration, pitch, velocity in parts[instrument]["notes"]:
            notes.append(
                {
                    "instrument": instrument,
                    "map": parts[instrument]["map"],
                    "bar": int(bar),
                    "beat": float(beat),
                    "duration": float(duration),
                    "pitch": int(pitch),
                    "velocity": int(velocity),
                    "gain_db": float(parts[instrument].get("gain_db", TRACK_GAINS_DB[instrument])),
                }
            )
    for harmony in score["harmony"]:
        bar = int(harmony["bar"])
        for instrument, pitches, velocity, beats in (
            ("cello", harmony["cello"], 0, (0.0, 4.0)),
            ("viola", harmony["viola"], 0, (0.0,)),
        ):
            part = parts[instrument]
            if instrument == "cello":
                velocity = 40 if bar < 4 else 46 if bar < 8 else 50 if bar < 16 else 65 if bar < 20 else 42
                for offset, pitch in zip(beats, pitches):
                    notes.append(
                        {
                            "instrument": instrument,
                            "map": part["map"],
                            "bar": bar,
                            "beat": offset,
                            "duration": 4.0,
                            "pitch": int(pitch),
                            "velocity": velocity,
                            "gain_db": float(part.get("root_gain_db", TRACK_GAINS_DB[instrument])),
                        }
                    )
            else:
                velocity = 40 if bar < 4 else 48 if bar < 8 else 52 if bar < 12 else 57 if bar < 16 else 68 if bar < 20 else 44
                for pitch in pitches:
                    notes.append(
                        {
                            "instrument": instrument,
                            "map": part["map"],
                            "bar": bar,
                            "beat": 0.0,
                            "duration": 8.0,
                            "pitch": int(pitch),
                            "velocity": velocity,
                            "gain_db": float(part.get("root_gain_db", TRACK_GAINS_DB[instrument])),
                        }
                    )
        part = parts["harp"]
        velocity = 30 if bar < 4 else 34 if bar < 8 else 36 if bar < 12 else 38 if bar < 16 else 46 if bar < 20 else 30
        for note_index, beat in enumerate((0.0, 1.5, 4.0, 5.5)):
            notes.append(
                {
                    "instrument": "harp",
                    "map": part["map"],
                    "bar": bar,
                    "beat": beat,
                    "duration": 0.72,
                    "pitch": int(harmony["harp"][note_index]),
                    "velocity": velocity,
                    "gain_db": float(part.get("root_gain_db", TRACK_GAINS_DB["harp"])),
                }
            )
    return notes


def stinger_notes(name: str, stinger: dict) -> list[dict]:
    notes: list[dict] = []
    for instrument, part in stinger["parts"].items():
        for bar, beat, duration, pitch, velocity in part.get("notes", []):
            notes.append(
                {
                    "instrument": instrument,
                    "map": part["map"],
                    "bar": int(bar),
                    "beat": float(beat),
                    "duration": float(duration),
                    "pitch": int(pitch),
                    "velocity": int(velocity),
                    "gain_db": float(part.get("gain_db", TRACK_GAINS_DB[instrument])),
                }
            )
    return notes


def make_ir() -> tuple[np.ndarray, np.ndarray]:
    source, source_rate = sf.read(IR_PATH, dtype="float32", always_2d=True)
    if source.shape[1] >= 4:
        # OpenAIR's FuMa B-format: W is pressure, Y carries the lateral component.
        w = source[:, 0]
        y = source[:, 2]
        left = w + 0.70710678 * y
        right = w - 0.70710678 * y
    elif source.shape[1] == 2:
        left, right = source[:, 0], source[:, 1]
    else:
        left = right = source[:, 0]
    if source_rate != SAMPLE_RATE:
        ratio = Fraction(SAMPLE_RATE, source_rate)
        left = scipy.signal.resample_poly(left, ratio.numerator, ratio.denominator)
        right = scipy.signal.resample_poly(right, ratio.numerator, ratio.denominator)
    ir = np.column_stack((left, right)).astype(np.float32, copy=False)
    direct_index = int(np.argmax(np.max(np.abs(ir), axis=1)))
    start = max(0, direct_index - int(SAMPLE_RATE * 0.006))
    ir = ir[start:]
    peak = float(np.max(np.abs(ir)))
    if peak == 0:
        raise ValueError("OpenAIR impulse response is silent")
    ir /= peak
    threshold = peak * 0.0007
    active = np.flatnonzero(np.max(np.abs(ir), axis=1) > threshold)
    if len(active):
        end = min(len(ir), int(active[-1]) + int(SAMPLE_RATE * 0.16))
        ir = ir[:end]
    fade = min(int(SAMPLE_RATE * 0.045), max(1, len(ir) // 6))
    ir[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
    return ir[:, 0], ir[:, 1]


def pan_mono(track: np.ndarray, mono: np.ndarray, start: int, pan: float) -> None:
    end = min(len(track), start + len(mono))
    if start >= len(track) or end <= start:
        return
    angle = (max(-1.0, min(1.0, pan)) + 1.0) * math.pi / 4.0
    left_gain = math.cos(angle)
    right_gain = math.sin(angle)
    segment = mono[: end - start]
    track[start:end, 0] += segment * left_gain
    track[start:end, 1] += segment * right_gain


def mix_notes(
    notes: list[dict],
    tempo: float,
    bars: int,
    renderer: SampleRenderer,
    tail_seconds: float,
    use_theme_dynamics: bool = True,
) -> np.ndarray:
    timeline_seconds = bars * 4.0 * 60.0 / tempo
    buffer_samples = int(math.ceil((timeline_seconds + tail_seconds) * SAMPLE_RATE))
    mix = np.zeros((buffer_samples, 2), dtype=np.float32)
    for note in notes:
        start_beats = note["bar"] * 4.0 + note["beat"]
        start_seconds = start_beats * 60.0 / tempo
        start = int(round(start_seconds * SAMPLE_RATE))
        duration_seconds = note["duration"] * 60.0 / tempo
        intensity = (
            theme_intensity(note["bar"], note["beat"])
            if use_theme_dynamics
            else (0.74 if note["instrument"] != "timpani" else 1.0)
        )
        rendered = renderer.note(
            note["map"],
            note["instrument"],
            note["pitch"],
            note["velocity"],
            duration_seconds,
            note["gain_db"],
            intensity,
        )
        pan_mono(mix, rendered, start, TRACK_PANS[note["instrument"]])
    dry_mono = np.mean(mix, axis=1, dtype=np.float32)
    ir_left, ir_right = make_ir()
    wet_left = scipy.signal.oaconvolve(dry_mono, ir_left, mode="full").astype(np.float32)
    wet_right = scipy.signal.oaconvolve(dry_mono, ir_right, mode="full").astype(np.float32)
    output = np.zeros((max(len(mix), len(wet_left)), 2), dtype=np.float32)
    output[: len(mix)] += mix
    output[: len(wet_left), 0] += wet_left * WET_GAIN
    output[: len(wet_right), 1] += wet_right * WET_GAIN
    return output


def loop_crossfade(audio: np.ndarray, duration_seconds: float, crossfade_seconds: float) -> np.ndarray:
    loop_samples = int(round(duration_seconds * SAMPLE_RATE))
    if loop_samples > len(audio):
        audio = np.pad(audio, ((0, loop_samples - len(audio)), (0, 0)))
    source = audio[:loop_samples]
    overlap = max(1, int(round(crossfade_seconds * SAMPLE_RATE)))
    overlap = min(overlap, loop_samples // 4)
    fade_in = np.sin(np.linspace(0.0, math.pi / 2.0, overlap, dtype=np.float32))
    fade_out = np.cos(np.linspace(0.0, math.pi / 2.0, overlap, dtype=np.float32))
    transition = source[-overlap:] * fade_out[:, None] + source[:overlap] * fade_in[:, None]
    return np.concatenate((transition, source[overlap:-overlap]), axis=0)


def write_float_wav(path: Path, audio: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, audio, SAMPLE_RATE, subtype="FLOAT", format="WAV")


def run_ffmpeg(args: list[str]) -> subprocess.CompletedProcess:
    result = subprocess.run(args, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or f"ffmpeg failed with exit {result.returncode}")
    return result


def normalize_and_encode(
    source_wav: Path, output_ogg: Path, scratch: Path, target_lufs: float, title: str
) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg was not found on PATH")
    analysis = run_ffmpeg(
        [
            ffmpeg,
            "-hide_banner",
            "-nostats",
            "-i",
            str(source_wav),
            "-af",
            f"volume={LOUDNORM_HEADROOM_DB}dB,loudnorm=I={target_lufs}:LRA=13:TP=-1.5:print_format=json",
            "-f",
            "null",
            "-",
        ]
    )
    blocks = re.findall(r"\{[^{}]*\}", analysis.stderr, flags=re.DOTALL)
    stats = json.loads(blocks[-1]) if blocks else {}
    measured_keys = ("input_i", "input_lra", "input_tp", "input_thresh", "target_offset")
    norm_wav = scratch / f"{output_ogg.stem}-normalized.wav"
    if stats and all(key in stats and stats[key] not in ("-inf", "inf", "nan") for key in measured_keys):
        filter_text = (
            f"volume={LOUDNORM_HEADROOM_DB}dB,loudnorm=I={target_lufs}:LRA=13:TP=-1.5:"
            f"measured_I={stats['input_i']}:measured_LRA={stats['input_lra']}:"
            f"measured_TP={stats['input_tp']}:measured_thresh={stats['input_thresh']}:"
            f"offset={stats['target_offset']}:linear=true:print_format=summary"
        )
    else:
        filter_text = f"volume={LOUDNORM_HEADROOM_DB}dB,loudnorm=I={target_lufs}:LRA=13:TP=-1.5:print_format=summary"
    run_ffmpeg(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(source_wav),
            "-af",
            filter_text,
            "-c:a",
            "pcm_f32le",
            str(norm_wav),
        ]
    )
    output_ogg.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(norm_wav),
            "-c:a",
            "libvorbis",
            "-q:a",
            "7.0",
            "-metadata",
            f"TITLE={title}",
            "-metadata",
            "ARTIST=AuraGo",
            "-metadata",
            "ALBUM=Voxel Territory Original Score",
            "-metadata",
            "COMMENT=Original composition; see LICENSE.md for recorded-source credits",
            str(output_ogg),
        ]
    )


LICENSE_TEXT = """# Voxel Territory music credits

## Title music

`theme.ogg` is “Die letzte Wache”, an original 64-bar instrumental score for
Voxel Territory, performed locally with YuE2 Studio 5.5.0 (YuE2-3B-Q8_0 and
the Instrumental adapter). The ABC score, request and full lossless take are
in `assets/voxel-territory/music/`. The menu master preserves the final cadence.

## Result cues

`win.ogg` and `defeat.ogg` are variations on the opening motif of “Lanterns on
the Map”. The following recording and room credits apply to these two cues.

## Instrument recordings

The sampled instruments are from **VSCO 2 Community Edition 1.1.0**, recorded by Sam Gossner and Simon Dalzell;
sample cutting by Elan Hickler / Soundemote. The original source is pinned to commit
[`28092772094b2d9f1148d84cea97f4545b8c687d`](https://github.com/sgossner/VSCO-2-CE/tree/28092772094b2d9f1148d84cea97f4545b8c687d)
and released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The full upstream license and the
exact source sample hashes are kept with the authoring files in `assets/voxel-territory/music/`.

## Room impulse response

The room reverb uses **Central Hall, University of York**, © 2015 Alexander Vilkaitis, Ilias Antonopoulos,
Joska De Langen and Xuan Liu, from the [OpenAIR Library](https://www.openairlib.net/?page_id=435), under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source recording:
[`ir_row_1l_sl_centre.wav`](https://webfiles.york.ac.uk/OPENAIR/IRs/central-hall-university-york/examples/ir_row_1l_sl_centre.wav).
The four-channel B-format recording was downmixed to stereo, resampled to 48 kHz, aligned to its direct impulse,
trimmed with a short tail fade, and convolved with the sampled performances. The attribution and this change notice
apply to the included renders.

The composition, orchestration, score data and final mix are original AuraGo work and follow the repository's
project license. The separate source recordings retain their licenses above. `manifest.json` records the generated
file hashes and audio properties.
"""


def title_audio(title: dict) -> np.ndarray:
    """Keep the entire performance and leave a breath before the menu repeats."""
    source = title["master"]
    path = ROOT / source["file"]
    if sha256(path) != source["sha256"]:
        raise RuntimeError("Unexpected YuE2 master")
    audio, rate = sf.read(path, dtype="float32", always_2d=True)
    if rate != SAMPLE_RATE or audio.shape != (source["frames"], 2):
        raise RuntimeError("Unexpected title duration or format")
    bars = title["score"]["bars"]
    if len(audio) < rate * bars * 240 / title["score"]["tempo_bpm"]:
        raise RuntimeError("The take ends before the written coda")
    edge = title["menu"]["edge_fade_frames"]
    ramp = np.sin(np.linspace(0, np.pi / 2, edge)) ** 2
    audio[:edge] *= ramp[:, None]
    audio[-edge:] *= ramp[::-1, None]
    return np.pad(audio, ((0, title["menu"]["silence_after_frames"]), (0, 0)))


def render(score: dict, output_dir: Path, scratch: Path) -> dict:
    source_manifest = load_json(MANIFEST_PATH)
    issues = verify_manifest(source_manifest)
    if issues:
        raise RuntimeError("Source verification failed:\n" + "\n".join(issues))
    expected_samples = {item["file"] for item in source_manifest["vsco_2_ce"]["samples"]}
    required_samples = {
        f"sources/vsco/samples/{path}"
        for path in collect_sample_uses(score)
    }
    if expected_samples != required_samples:
        raise RuntimeError("source_manifest.json does not match composition.json; run prepare_sources.py --download")

    renderer = SampleRenderer()
    outputs: list[tuple[str, np.ndarray, float, str]] = []
    tempo = float(score["theme_tempo_bpm"])
    bars = int(score["theme_bars"])
    theme_mix = mix_notes(theme_notes(score), tempo, bars, renderer, 3.2)
    duration = bars * 4.0 * 60.0 / tempo
    looped = loop_crossfade(
        theme_mix,
        duration,
        float(score["loop_crossfade_seconds"]),
    )
    # Keep the original demonstration of the cue motif available to composers.
    write_float_wav(scratch / "lanterns-reference.wav", looped)
    title_score = load_json(TITLE_PATH)
    outputs.append(("theme", title_audio(title_score), title_score["menu"]["target_lufs"], title_score["request"]["title"]))

    for name in ("win", "defeat"):
        stinger = score["stingers"][name]
        stinger_duration = float(stinger["bars"]) * 4.0 * 60.0 / float(stinger["tempo_bpm"])
        stinger_mix = mix_notes(
            stinger_notes(name, stinger),
            float(stinger["tempo_bpm"]),
            int(stinger["bars"]),
            renderer,
            2.4,
            use_theme_dynamics=False,
        )
        stinger_mix = stinger_mix[: int(round((stinger_duration + 2.35) * SAMPLE_RATE))]
        target = -16.5 if name == "win" else -20.0
        title = "Voxel Territory — Victory Stinger" if name == "win" else "Voxel Territory — Defeat Stinger"
        outputs.append((name, stinger_mix, target, title))

    scratch.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)
    output_records = {}
    for name, audio, target, title in outputs:
        raw_wav = scratch / f"{name}-raw.wav"
        output_ogg = output_dir / f"{name}.ogg"
        write_float_wav(raw_wav, audio)
        normalize_and_encode(raw_wav, output_ogg, scratch, target, title)
        probe = subprocess.run(
            [
                shutil.which("ffprobe") or "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration,size,bit_rate",
                "-show_entries",
                "stream=codec_name,sample_rate,channels",
                "-of",
                "json",
                str(output_ogg),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        probe_json = json.loads(probe.stdout)
        stream = probe_json["streams"][0]
        file_stats = probe_json["format"]
        output_records[f"{name}.ogg"] = {
            "title": title,
            "duration_seconds": round(float(file_stats["duration"]), 6),
            "sample_rate_hz": int(stream["sample_rate"]),
            "channels": int(stream["channels"]),
            "codec": stream["codec_name"],
            "bytes": int(file_stats["size"]),
            "sha256": sha256(output_ogg),
        }

    (output_dir / "LICENSE.md").write_text(LICENSE_TEXT, encoding="utf-8", newline="\n")
    ffmpeg_version = subprocess.run(
        [shutil.which("ffmpeg") or "ffmpeg", "-version"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()[0]
    report = {
        "schema_version": 2,
        "score": {
            "title": title_score["request"]["title"],
            "studio": title_score["studio"],
            **title_score["score"],
            **title_score["menu"],
        },
        "cue_reference": {
            "title": score["title"],
            "key": score["key"],
            "tempo_bpm": tempo,
            "time_signature": score["time_signature"],
            "theme_bars": bars,
            "loop_crossfade_seconds": score["loop_crossfade_seconds"],
        },
        "sources": {
            "title_sha256": sha256(TITLE_PATH),
            "master_sha256": title_score["master"]["sha256"],
            "composition_sha256": sha256(SCORE_PATH),
            "source_manifest_sha256": sha256(MANIFEST_PATH),
            "vsco_commit": source_manifest["vsco_2_ce"]["commit"],
            "openair_ir_sha256": source_manifest["openair_ir"]["sha256"],
        },
        "toolchain": {
            "python": sys.version.split()[0],
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "soundfile": sf.__version__,
            "ffmpeg": ffmpeg_version,
            "vorbis_quality": 7.0,
        },
        "outputs": output_records,
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
    )
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DIR)
    parser.add_argument("--scratch-dir", type=Path, default=SCRATCH_DIR)
    args = parser.parse_args()
    score = load_json(SCORE_PATH)
    report = render(score, args.output_dir.resolve(), args.scratch_dir.resolve())
    for name, item in report["outputs"].items():
        print(
            f"{name}: {item['duration_seconds']:.2f}s, {item['sample_rate_hz']} Hz, "
            f"{item['codec']}, {item['bytes']} bytes, sha256 {item['sha256']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
