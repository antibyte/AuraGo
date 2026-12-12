#!/usr/bin/env python3
"""Fetch and verify only the recorded VSCO regions used by this score."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
SCORE_PATH = ROOT / "composition.json"
VSCO = ROOT / "sources" / "vsco"
SFZ_DIR = VSCO / "sfz"
SAMPLE_DIR = VSCO / "samples"
MANIFEST_PATH = ROOT / "source_manifest.json"
VSCO_COMMIT = "28092772094b2d9f1148d84cea97f4545b8c687d"
VSCO_RAW = f"https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{VSCO_COMMIT}"
IR_PATH = ROOT / "sources" / "openair" / "central_hall_ir.wav"
IR_URL = (
    "https://webfiles.york.ac.uk/OPENAIR/IRs/central-hall-university-york/"
    "examples/ir_row_1l_sl_centre.wav"
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def parse_map(path: Path) -> tuple[str, list[dict]]:
    text = path.read_text(encoding="utf-8")
    default_match = re.search(r"(?m)^\s*default_path\s*=\s*(.+?)\s*$", text)
    if not default_match:
        raise ValueError(f"No default_path in {path.name}")
    default_path = default_match.group(1).replace("\\", "/").strip("/")
    regions: list[dict] = []
    for block in re.split(r"(?im)^\s*<region>\s*$", text)[1:]:
        values: dict[str, str] = {}
        for line in block.splitlines():
            line = line.split("//", 1)[0].strip()
            if "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
        if "sample" not in values:
            continue
        region = {
            "sample": values["sample"].replace("\\", "/"),
            "lokey": int(values.get("lokey", "0")),
            "hikey": int(values.get("hikey", values.get("lokey", "127"))),
            "pitch_keycenter": int(
                values.get("pitch_keycenter", values.get("lokey", "60"))
            ),
            "lovel": int(values.get("lovel", "0")),
            "hivel": int(values.get("hivel", "127")),
            "volume": float(values.get("volume", "0")),
            "index": len(regions),
        }
        regions.append(region)
    if not regions:
        raise ValueError(f"No sample regions in {path.name}")
    return default_path, regions


def select_region(regions: list[dict], pitch: int, velocity: int) -> dict:
    key_matches = [
        region
        for region in regions
        if region["lokey"] <= pitch <= region["hikey"]
    ]
    if not key_matches:
        raise ValueError(f"No SFZ key zone for MIDI note {pitch}")
    velocity_matches = [
        region
        for region in key_matches
        if region["lovel"] <= velocity <= region["hivel"]
    ]
    choices = velocity_matches or key_matches
    return min(
        choices,
        key=lambda region: (
            abs(region["pitch_keycenter"] - pitch),
            0 if region["lovel"] <= velocity <= region["hivel"] else 1,
            region["index"],
        ),
    )


def theme_velocity(bar: int) -> tuple[int, int, int]:
    if bar < 4:
        return 40, 40, 30
    if bar < 8:
        return 46, 48, 34
    if bar < 12:
        return 49, 52, 36
    if bar < 16:
        return 53, 56, 38
    if bar < 20:
        return 66, 68, 46
    return 42, 44, 30


def collect_score_notes(score: dict) -> list[dict]:
    found: list[dict] = []

    def add_part(name: str, part: dict, events: list[list[float]], title: str) -> None:
        for bar, beat, duration, pitch, velocity in events:
            found.append(
                {
                    "title": title,
                    "instrument": name,
                    "map": part["map"],
                    "bar": int(bar),
                    "beat": float(beat),
                    "duration": float(duration),
                    "pitch": int(pitch),
                    "velocity": int(velocity),
                }
            )

    theme = score["parts"]
    add_part("solo_violin", theme["solo_violin"], theme["solo_violin"]["notes"], "theme")
    add_part("horn", theme["horn"], theme["horn"]["notes"], "theme")

    for harmony in score["harmony"]:
        start = int(harmony["bar"])
        cello_velocity, viola_velocity, harp_velocity = theme_velocity(start)
        cello = theme["cello"]
        for offset, pitch in zip((0, 4), harmony["cello"]):
            add_part(
                "cello",
                cello,
                [[start, offset, 4, pitch, cello_velocity]],
                "theme",
            )
        viola = theme["viola"]
        add_part(
            "viola",
            viola,
            [[start, 0, 8, pitch, viola_velocity] for pitch in harmony["viola"]],
            "theme",
        )
        harp = theme["harp"]
        add_part(
            "harp",
            harp,
            [
                [start, beat, 0.72, harmony["harp"][index], harp_velocity]
                for index, beat in enumerate((0, 1.5, 4, 5.5))
            ],
            "theme",
        )

    for title, stinger in score["stingers"].items():
        for name, part in stinger["parts"].items():
            add_part(name, part, part.get("notes", []), title)

    return found


def collect_sample_uses(score: dict) -> dict[str, dict]:
    maps: dict[str, tuple[str, list[dict]]] = {}
    uses: dict[str, dict] = {}
    for note in collect_score_notes(score):
        map_name = note["map"]
        if map_name not in maps:
            maps[map_name] = parse_map(SFZ_DIR / map_name)
        default_path, regions = maps[map_name]
        region = select_region(regions, note["pitch"], note["velocity"])
        relative = f"{default_path}/{region['sample']}"
        if relative not in uses:
            uses[relative] = {
                "source_path": relative,
                "map": map_name,
                "regions": [],
                "uses": [],
            }
        entry = uses[relative]
        key = (
            region["lokey"],
            region["hikey"],
            region["pitch_keycenter"],
            region["lovel"],
            region["hivel"],
            region["volume"],
        )
        if key not in [tuple(item.values()) for item in entry["regions"]]:
            entry["regions"].append(
                {
                    "lokey": region["lokey"],
                    "hikey": region["hikey"],
                    "pitch_keycenter": region["pitch_keycenter"],
                    "lovel": region["lovel"],
                    "hivel": region["hivel"],
                    "volume": region["volume"],
                }
            )
        entry["uses"].append(
            {
                "title": note["title"],
                "instrument": note["instrument"],
                "midi_note": note["pitch"],
                "velocity": note["velocity"],
            }
        )
    return uses


def download(url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = Request(url, headers={"User-Agent": "AuraGo-VoxelTerritory-Music/1.0"})
    with urlopen(request, timeout=60) as response, destination.open("wb") as target:
        while chunk := response.read(1024 * 1024):
            target.write(chunk)


def source_record(path: Path, url: str, license_name: str, title: str) -> dict:
    return {
        "path": path.relative_to(ROOT).as_posix(),
        "url": url,
        "title": title,
        "license": license_name,
        "bytes": path.stat().st_size,
        "sha256": sha256(path),
    }


def build_manifest(score: dict, uses: dict[str, dict], download_missing: bool) -> dict:
    samples: list[dict] = []
    for source_path, entry in sorted(uses.items()):
        path = SAMPLE_DIR / Path(source_path)
        url_path = quote(source_path, safe="/")
        url = f"{VSCO_RAW}/{url_path}"
        if not path.is_file() and download_missing:
            print(f"fetch {source_path}", flush=True)
            download(url, path)
        if not path.is_file():
            raise FileNotFoundError(f"Missing sample: {path}; rerun with --download")
        samples.append(
            {
                **entry,
                "file": path.relative_to(ROOT).as_posix(),
                "url": url,
                "title": f"VSCO 2 CE sample {source_path}",
                "license": "CC0-1.0",
                "bytes": path.stat().st_size,
                "sha256": sha256(path),
            }
        )

    maps = []
    for map_path in sorted(SFZ_DIR.glob("*.sfz")):
        maps.append(
            source_record(
                map_path,
                f"{VSCO_RAW}/{quote(map_path.name)}",
                "CC0-1.0",
                f"VSCO 2 CE SFZ map {map_path.name}",
            )
        )
    notices = [
        source_record(
            VSCO / "LICENSE",
            f"{VSCO_RAW}/LICENSE",
            "CC0-1.0",
            "VSCO 2 CE license text",
        ),
        source_record(
            VSCO / "README.md",
            f"{VSCO_RAW}/README.md",
            "CC0-1.0",
            "VSCO 2 CE source README",
        ),
        source_record(
            IR_PATH,
            IR_URL,
            "CC-BY-4.0",
            "Central Hall, University of York room impulse response",
        ),
    ]
    return {
        "schema_version": 1,
        "score": "composition.json",
        "vsco_2_ce": {
            "repository": "https://github.com/sgossner/VSCO-2-CE",
            "release": "1.1.0",
            "commit": VSCO_COMMIT,
            "recordings": "Sam Gossner and Simon Dalzell",
            "sample_cutting": "Elan Hickler / Soundemote",
            "license": "CC0-1.0",
            "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
            "license_file": "sources/vsco/LICENSE",
            "maps": maps,
            "samples": samples,
        },
        "openair_ir": {
            "title": "Central Hall, University of York",
            "source_record": "https://www.openairlib.net/?page_id=435",
            "download_url": IR_URL,
            "authors": [
                "Alexander Vilkaitis",
                "Ilias Antonopoulos",
                "Joska De Langen",
                "Xuan Liu",
            ],
            "year": 2015,
            "license": "CC-BY-4.0",
            "license_url": "https://creativecommons.org/licenses/by/4.0/",
            "file": "sources/openair/central_hall_ir.wav",
            "sha256": sha256(IR_PATH),
            "bytes": IR_PATH.stat().st_size,
            "notices": notices,
        },
    }


def verify_manifest(manifest: dict) -> list[str]:
    issues: list[str] = []
    for record in manifest["vsco_2_ce"]["maps"] + manifest["openair_ir"]["notices"][:2]:
        path = ROOT / record["path"]
        if not path.is_file():
            issues.append(f"missing: {record['path']}")
        elif path.stat().st_size != record["bytes"] or sha256(path) != record["sha256"]:
            issues.append(f"hash mismatch: {record['path']}")
    for record in manifest["vsco_2_ce"]["samples"]:
        path = ROOT / record["file"]
        if not path.is_file():
            issues.append(f"missing: {record['file']}")
        elif path.stat().st_size != record["bytes"] or sha256(path) != record["sha256"]:
            issues.append(f"hash mismatch: {record['file']}")
    ir = manifest["openair_ir"]
    path = ROOT / ir["file"]
    if not path.is_file():
        issues.append(f"missing: {ir['file']}")
    elif path.stat().st_size != ir["bytes"] or sha256(path) != ir["sha256"]:
        issues.append(f"hash mismatch: {ir['file']}")
    return issues


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--download",
        action="store_true",
        help="download missing source recordings from the pinned public sources",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="verify every bundled map, source recording, and manifest hash",
    )
    args = parser.parse_args()
    score = load_json(SCORE_PATH)
    uses = collect_sample_uses(score)
    existing = load_json(MANIFEST_PATH) if MANIFEST_PATH.is_file() else None
    if args.download:
        manifest = build_manifest(score, uses, download_missing=True)
        if existing:
            old_hashes = {item["file"]: item["sha256"] for item in existing["vsco_2_ce"]["samples"]}
            for item in manifest["vsco_2_ce"]["samples"]:
                if item["file"] in old_hashes and item["sha256"] != old_hashes[item["file"]]:
                    raise ValueError(f"Pinned source changed: {item['file']}")
        MANIFEST_PATH.write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
        )
        print(f"Wrote {MANIFEST_PATH.relative_to(ROOT)} with {len(uses)} sample files")
        return 0
    if not existing:
        print("source_manifest.json is missing; rerun with --download", file=sys.stderr)
        return 2
    expected = {item["file"]: item["sha256"] for item in existing["vsco_2_ce"]["samples"]}
    if set(expected) != {item["file"] for item in build_manifest(score, uses, download_missing=False)["vsco_2_ce"]["samples"]}:
        print("source sample set differs from composition.json; rerun with --download", file=sys.stderr)
        return 1
    issues = verify_manifest(existing)
    if issues:
        print("\n".join(issues), file=sys.stderr)
        return 1
    print(f"Verified {len(uses)} CC0 sample files and source hashes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
