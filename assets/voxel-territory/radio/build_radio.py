#!/usr/bin/env python3
"""Build the pre-rendered Voxel Territory radio voice pack."""

from __future__ import annotations

import argparse
import gc
import hashlib
import importlib.metadata
import json
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from urllib.request import Request, urlopen

from piper_tts import PiperVoice, SynthesisConfig


ROOT = Path(__file__).resolve().parents[3]
ASSET_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "disposable" / "_vt_legacy_audio" / "radio"

HF_REPO = "rhasspy/piper-voices"
HF_REVISION = "787e2bde51f316fdd6727dbe37b765f37c766413"
PIPER_VERSION = "1.9.1"

# These hashes pin the exact ONNX model, config, and model card at HF_REVISION.
VOICE_MODELS = {
    "de_DE-thorsten-medium": {
        "path": "de/de_DE/thorsten/medium",
        "license": "CC0 1.0",
        "dataset": "Thorsten Voice German corpus",
        "training": "Fine-tuned from rdh medium; both source recordings are CC0.",
        "files": {
            "model": ("de_DE-thorsten-medium.onnx", 63221984, "fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f"),
            "config": ("de_DE-thorsten-medium.onnx.json", 6455, "e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9"),
            "card": ("MODEL_CARD", 427, "c638118fb06eb07d59e60270097c250cf2de81a037320a8a6306fec652ad13b0"),
        },
    },
    "de_DE-kerstin-medium": {
        "path": "de/de_DE/kerstin/medium",
        "license": "CC0 1.0 for the voice dataset; CC BY 4.0 attribution for the Hi-Fi TTS training base.",
        "dataset": "OHF-Voice voice-datasets; fine-tuned from Hi-Fi TTS reader 92 (Cori Samuel).",
        "training": "Fine-tuned from en_US-hifi_tts_92 medium; credit Hi-Fi TTS per OpenSLR SLR109.",
        "files": {
            "model": ("de_DE-kerstin-medium.onnx", 63221984, "c56d70475fb99248a20e60dafbcd107475e60d7e01deec18ba65201d288d015d"),
            "config": ("de_DE-kerstin-medium.onnx.json", 6390, "cf620f4fa16400f7e49d16b08fda3979d50f12d245870c0657e3b2e7ebf05081"),
            "card": ("MODEL_CARD", 388, "839e83403012b52b1507510f28da2e782654b25d618aa99cabae5ae1a5e1a3b3"),
        },
    },
    "en_US-john-medium": {
        "path": "en/en_US/john/medium",
        "license": "Public domain (LibriVox recordings); fine-tuned from the public-domain Kristin voice.",
        "dataset": "LibriVox public-domain recordings assembled by Bryce Beattie.",
        "training": "Fine-tuned from en_US-kristin-medium; both datasets are public domain.",
        "files": {
            "model": ("en_US-john-medium.onnx", 63531379, "789c6c875726e627ddee93d51d8727859abe9c091c3d141591f4b83c2072e988"),
            "config": ("en_US-john-medium.onnx.json", 4965, "af60f177b6b550f3d7a302720c0fb89e7f94a82b5dca464775ef63b1c69ba09a"),
            "card": ("MODEL_CARD", 498, "a056da65cd70dcbda96fc3420fe8d3442dbf3c8b75f49cdf800a715b42e299d1"),
        },
    },
    "en_US-kristin-medium": {
        "path": "en/en_US/kristin/medium",
        "license": "Public domain (LibriVox recordings).",
        "dataset": "LibriVox public-domain recordings assembled by Bryce Beattie.",
        "training": "Trained from scratch; public-domain source recordings.",
        "files": {
            "model": ("en_US-kristin-medium.onnx", 63531379, "5849957f929cbf720c258f8458692d6103fff2f0e3d3b19c8259474bb06a18d4"),
            "config": ("en_US-kristin-medium.onnx.json", 4968, "5681426d4aead22195de70531eeeeddb46493cfaffc5764b2ea3db73428b651c"),
            "card": ("MODEL_CARD", 479, "8c181b1d5f7d8152b914faab941fcbe6b8f0495e63e5189d6f27b8c68c8393fc"),
        },
    },
}

LINES = {
    "start": {"de": "Los, vorwärts!", "en": "Move out!"},
    "medic": {"de": "Sanitäter, hier!", "en": "Medic, over here!"},
    "supply": {"de": "Ich brauche Nachschub!", "en": "Need supplies!"},
    "here": {"de": "Sammelt euch hier!", "en": "Rally here!"},
    "help": {"de": "Hilfe am Ziel!", "en": "Help at the objective!"},
    "yes": {"de": "Bin unterwegs!", "en": "On my way!"},
    "no": {"de": "Jetzt gerade nicht!", "en": "Can't right now!"},
    "done": {"de": "Ziel gesichert!", "en": "Objective secured!"},
    "lost": {"de": "Stellung verloren!", "en": "Position lost!"},
    "revived": {"de": "Wieder auf den Beinen!", "en": "You're back on your feet!"},
    "thanks": {"de": "Danke!", "en": "Thanks!"},
    "win": {"de": "Wir haben gewonnen!", "en": "We won!"},
    "defeat": {"de": "Wir haben verloren.", "en": "We lost this round."},
    "last": {"de": "Noch eine Minute!", "en": "One minute left!"},
    "contact": {"de": "Kontakt, voraus!", "en": "Contact ahead!"},
}

# Stable alternation gives each language faction two distinct speakers.
GERMAN_VOICE_BY_CODE = {
    "start": "de_DE-thorsten-medium",
    "medic": "de_DE-kerstin-medium",
    "supply": "de_DE-thorsten-medium",
    "here": "de_DE-kerstin-medium",
    "help": "de_DE-thorsten-medium",
    "yes": "de_DE-kerstin-medium",
    "no": "de_DE-thorsten-medium",
    "done": "de_DE-kerstin-medium",
    "lost": "de_DE-thorsten-medium",
    "revived": "de_DE-kerstin-medium",
    "thanks": "de_DE-thorsten-medium",
    "win": "de_DE-kerstin-medium",
    "defeat": "de_DE-thorsten-medium",
    "last": "de_DE-kerstin-medium",
    "contact": "de_DE-thorsten-medium",
}
ENGLISH_VOICE_BY_CODE = {
    code: ("en_US-john-medium" if voice == "de_DE-thorsten-medium" else "en_US-kristin-medium")
    for code, voice in GERMAN_VOICE_BY_CODE.items()
}

RADIO_FILTER = (
    "highpass=f=280:poles=2,"
    "lowpass=f=3300:poles=2,"
    "equalizer=f=1800:t=q:w=1:g=1.2,"
    "acompressor=threshold=0.15:ratio=2.2:attack=8:release=100:makeup=1.0,"
    "adelay=40,apad=pad_dur=0.06,"
    "loudnorm=I=-18:TP=-3:LRA=5:linear=true"
)

OGG_SERIAL = 0x56545244


def ogg_crc_table() -> tuple[int, ...]:
    values = []
    for entry in range(256):
        value = entry << 24
        for _ in range(8):
            value = (
                ((value << 1) ^ 0x04C11DB7) & 0xFFFFFFFF
                if value & 0x80000000
                else (value << 1) & 0xFFFFFFFF
            )
        values.append(value)
    return tuple(values)


OGG_CRC_TABLE = ogg_crc_table()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def canonicalize_ogg(path: Path) -> None:
    """Set stable Ogg serials and recalculate page checksums for byte-identical builds."""
    data = bytearray(path.read_bytes())
    offset = 0
    while offset < len(data):
        if data[offset : offset + 4] != b"OggS" or data[offset + 4] != 0:
            raise ValueError(f"Invalid Ogg page at byte {offset}: {path}")
        segment_count = data[offset + 26]
        segment_start = offset + 27
        body_start = segment_start + segment_count
        page_end = body_start + sum(data[segment_start:body_start])
        if page_end > len(data):
            raise ValueError(f"Truncated Ogg page at byte {offset}: {path}")

        data[offset + 14 : offset + 18] = OGG_SERIAL.to_bytes(4, "little")
        data[offset + 22 : offset + 26] = b"\x00\x00\x00\x00"
        crc = 0
        for byte in data[offset:page_end]:
            crc = ((crc << 8) & 0xFFFFFFFF) ^ OGG_CRC_TABLE[((crc >> 24) & 0xFF) ^ byte]
        data[offset + 22 : offset + 26] = crc.to_bytes(4, "little")
        offset = page_end

    if offset != len(data):
        raise ValueError(f"Trailing bytes after Ogg pages: {path}")
    path.write_bytes(data)


def run_checked(command: list[str], *, capture: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        command,
        check=False,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )
    if result.returncode:
        detail = (result.stderr or result.stdout or "").strip()
        raise RuntimeError(f"Command failed ({result.returncode}): {command[0]}\n{detail}")
    return result


def pinned_model_file(repo_dir: Path, voice_key: str, role: str) -> Path:
    filename = VOICE_MODELS[voice_key]["files"][role][0]
    return repo_dir / voice_key / filename


def verify_or_download_models(model_dir: Path, download: bool) -> None:
    for voice_key, voice in VOICE_MODELS.items():
        voice_dir = model_dir / voice_key
        voice_dir.mkdir(parents=True, exist_ok=True)
        for role, (filename, size_bytes, expected_hash) in voice["files"].items():
            destination = voice_dir / filename
            if destination.exists():
                actual_hash = sha256(destination)
                if destination.stat().st_size != size_bytes or actual_hash != expected_hash:
                    raise ValueError(f"Pinned file mismatch; preserving existing file: {destination}")
                continue
            if not download:
                raise FileNotFoundError(
                    f"Missing pinned voice file: {destination}\nRun again with --download to fetch from Hugging Face."
                )

            source_path = f"{voice['path']}/{filename}"
            url = f"https://huggingface.co/{HF_REPO}/resolve/{HF_REVISION}/{source_path}"
            temporary = destination.with_name(destination.name + ".download")
            request = Request(url, headers={"User-Agent": "AuraGo-VoxelTerritory-radio-authoring/1.0"})
            try:
                with urlopen(request, timeout=120) as response, temporary.open("wb") as target:
                    shutil.copyfileobj(response, target)
                actual_hash = sha256(temporary)
                if temporary.stat().st_size != size_bytes or actual_hash != expected_hash:
                    raise ValueError(f"Downloaded pinned file failed size/SHA-256 check: {source_path}")
                temporary.replace(destination)
            finally:
                temporary.unlink(missing_ok=True)


def probe_duration(ffprobe: str, path: Path) -> float:
    result = run_checked(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ]
    )
    return round(float(json.loads(result.stdout)["format"]["duration"]), 6)


def manifest_path(path: Path) -> str:
    try:
        return path.relative_to(ROOT).as_posix()
    except ValueError:
        return path.as_posix()


def source_manifest() -> dict[str, dict[str, object]]:
    sources: dict[str, dict[str, object]] = {}
    for voice_key, voice in VOICE_MODELS.items():
        files: dict[str, dict[str, object]] = {}
        for role, (filename, size_bytes, expected_hash) in voice["files"].items():
            files[role] = {
                "filename": filename,
                "size_bytes": size_bytes,
                "sha256": expected_hash,
                "source_url": f"https://huggingface.co/{HF_REPO}/resolve/{HF_REVISION}/{voice['path']}/{filename}",
            }
        sources[voice_key] = {
            "model_card_url": f"https://huggingface.co/{HF_REPO}/blob/{HF_REVISION}/{voice['path']}/MODEL_CARD",
            "dataset_license_chain": voice["license"],
            "dataset": voice["dataset"],
            "training": voice["training"],
            "files": files,
        }
    return sources


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default="ffmpeg", help="FFmpeg executable")
    parser.add_argument("--ffprobe", default="ffprobe", help="FFprobe executable")
    parser.add_argument("--model-dir", type=Path, default=ROOT / "disposable" / "_vtradio" / "models")
    parser.add_argument("--work-dir", type=Path, default=ROOT / "disposable" / "_vtradio" / "work")
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DIR)
    parser.add_argument("--download", action="store_true", help="Fetch and hash-check the pinned models")
    parser.add_argument("--overwrite", action="store_true", help="Replace existing generated Ogg files")
    args = parser.parse_args()

    piper_version = importlib.metadata.version("piper-tts")
    if piper_version != PIPER_VERSION:
        raise RuntimeError(f"Expected Piper {PIPER_VERSION}, found {piper_version!r}")
    ffmpeg = shutil.which(args.ffmpeg)
    ffprobe = shutil.which(args.ffprobe)
    if not ffmpeg:
        raise FileNotFoundError(f"Executable not found: {args.ffmpeg}")
    if not ffprobe:
        raise FileNotFoundError(f"Executable not found: {args.ffprobe}")
    ffmpeg_version = run_checked([ffmpeg, "-version"]).stdout.splitlines()[0]
    encoders = run_checked([ffmpeg, "-hide_banner", "-encoders"]).stdout
    if "libvorbis" not in encoders:
        raise RuntimeError("This FFmpeg build does not provide the libvorbis encoder.")

    model_dir = args.model_dir.resolve()
    work_dir = args.work_dir.resolve()
    output_dir = args.output_dir.resolve()
    manifest_file_path = output_dir / "manifest.json"
    verify_or_download_models(model_dir, args.download)
    work_dir.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    clips: list[dict[str, object]] = []
    planned: list[tuple[str, str, str, str]] = []
    for language, voice_map in (("de", GERMAN_VOICE_BY_CODE), ("en", ENGLISH_VOICE_BY_CODE)):
        for code in LINES:
            planned.append((language, code, LINES[code][language], voice_map[code]))

    conflicts = [output_dir / f"{language}-{code}.ogg" for language, code, _, _ in planned]
    conflicts = [path for path in conflicts if path.exists()]
    if conflicts and not args.overwrite:
        preview = "\n".join(f"  {path}" for path in conflicts[:5])
        raise FileExistsError(f"Generated files already exist; pass --overwrite to replace them:\n{preview}")

    synthesis = SynthesisConfig(noise_scale=0, noise_w_scale=0, length_scale=0.96)
    by_voice: dict[str, list[tuple[str, str, str, str]]] = {}
    for clip in planned:
        by_voice.setdefault(clip[3], []).append(clip)

    with tempfile.TemporaryDirectory(prefix="voxel-territory-radio-pack-", dir=work_dir) as stage_root:
        stage_dir = Path(stage_root)
        for voice_key in VOICE_MODELS:
            voice = PiperVoice.load(
                pinned_model_file(model_dir, voice_key, "model"),
                pinned_model_file(model_dir, voice_key, "config"),
                use_cuda=False,
                download_dir=work_dir,
            )
            for language, code, text, _ in by_voice.get(voice_key, []):
                staged_path = stage_dir / f"{language}-{code}.ogg"
                with tempfile.TemporaryDirectory(prefix=f"{language}-{code}-", dir=work_dir) as temporary_dir:
                    temp = Path(temporary_dir)
                    wav_path = temp / "line.wav"
                    rendered_path = temp / "line.ogg"
                    with wave.open(str(wav_path), "wb") as wav_file:
                        voice.synthesize_wav(text, wav_file, synthesis)
                    run_checked(
                        [
                            ffmpeg,
                            "-hide_banner",
                            "-loglevel",
                            "error",
                            "-nostdin",
                            "-y",
                            "-i",
                            str(wav_path),
                            "-map_metadata",
                            "-1",
                            "-af",
                            RADIO_FILTER,
                            "-ar",
                            "48000",
                            "-ac",
                            "1",
                            "-c:a",
                            "libvorbis",
                            "-q:a",
                            "5",
                            "-serial_offset",
                            "0",
                            "-f",
                            "ogg",
                            str(rendered_path),
                        ]
                    )
                    canonicalize_ogg(rendered_path)
                    rendered_path.replace(staged_path)

                clips.append(
                    {
                        "code": code,
                        "language": language,
                        "text": text,
                        "voice_model": voice_key,
                        "file": manifest_path(output_dir / staged_path.name),
                        "duration_seconds": probe_duration(ffprobe, staged_path),
                        "size_bytes": staged_path.stat().st_size,
                        "sha256": sha256(staged_path),
                        "codec": "Vorbis",
                        "sample_rate_hz": 48000,
                        "channels": 1,
                    }
                )
            del voice
            gc.collect()

        # Stage a complete pack before replacing any shipped file.
        for staged_path in stage_dir.glob("*.ogg"):
            staged_path.replace(output_dir / staged_path.name)

    code_order = {code: index for index, code in enumerate(LINES)}
    clips.sort(key=lambda clip: (clip["language"], code_order[clip["code"]]))

    manifest = {
        "schema_version": 1,
        "game": "Voxel Territory",
        "payload_root": manifest_path(output_dir),
        "source": {
            "repository": f"https://huggingface.co/{HF_REPO}",
            "revision": HF_REVISION,
            "voice_models": source_manifest(),
            "license_policy": "CC0, public-domain, or CC BY sources only; attribution for the Hi-Fi TTS base is in ATTRIBUTION.md.",
            "piper_voice_licensing": "https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md",
        },
        "authoring": {
            "engine": "Piper TTS",
            "engine_version": piper_version,
            "engine_license": "GPL-3.0-or-later (authoring dependency; not shipped)",
            "python": sys.version.split()[0],
            "onnxruntime": __import__("onnxruntime").__version__,
            "ffmpeg": ffmpeg_version,
            "synthesis": {"noise_scale": 0, "noise_w_scale": 0, "length_scale": 0.96},
            "processing": {
                "filter": RADIO_FILTER,
                "target_lufs": -18,
                "true_peak_ceiling_dbtp": -3,
                "sample_rate_hz": 48000,
                "channels": 1,
                "codec": "Ogg Vorbis, libvorbis quality 5",
                "lead_silence_ms": 40,
                "tail_silence_ms": 60,
            },
            "offline_render": True,
            "voice_imitation": False,
        },
        "clips": clips,
    }
    with manifest_file_path.open("w", encoding="utf-8", newline="\n") as manifest_file:
        manifest_file.write(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
    print(f"Rendered {len(clips)} clips to {output_dir}")
    print(f"Manifest: {manifest_file_path}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # Fail once with context and preserve existing artifacts.
        print(f"build_radio: {error}", file=sys.stderr)
        raise SystemExit(1)
