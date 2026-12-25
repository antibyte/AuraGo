#!/usr/bin/env python3
"""Verify the bundled Sculta WASM for Forma Studio or import it from the pinned npm release."""

import argparse
import lzma
import hashlib
from pathlib import Path
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "internal" / "forma" / "sculta.wasm.xz"
NPM_SHA256 = "07fe23af72bcc8f5af3820520cb3b142917b3b7a678d0deaf8663b57b9b193f1"
WASM_SHA256 = "1392ba0f5ca80f8e6409fd5624d656767a8a93ff405be5dfcacc371529299416"
WASM_SIZE = 2990378


def verify(wasm):
    if len(wasm) != WASM_SIZE or hashlib.sha256(wasm).hexdigest() != WASM_SHA256:
        raise ValueError("the module does not match Sculta 0.5.1")


def import_release(path):
    if path.stat().st_size > 8 * 1024 * 1024:
        raise ValueError("the npm archive is too large")
    if hashlib.sha256(path.read_bytes()).hexdigest() != NPM_SHA256:
        raise ValueError("the npm archive does not match Sculta 0.5.1")
    with tarfile.open(path, "r:gz") as archive:
        entry = archive.getmember("package/wasm/sculta.wasm")
        if not entry.isfile() or entry.size != WASM_SIZE:
            raise ValueError("the npm archive has an invalid WASM entry")
        with archive.extractfile(entry) as stream:
            wasm = stream.read(WASM_SIZE + 1)
    verify(wasm)
    # A 4 MiB dictionary already spans the entire module. The default for
    # preset 9 would reserve 64 MiB in every decoder for the same payload.
    filters = [{"id": lzma.FILTER_LZMA2, "preset": 9 | lzma.PRESET_EXTREME, "dict_size": 4 << 20}]
    packed = lzma.compress(wasm, filters=filters)
    if len(packed) > 1_000_000 or lzma.decompress(packed, memlimit=5 << 20) != wasm:
        raise ValueError("invalid or oversized Sculta XZ payload")
    if OUTPUT.exists() and OUTPUT.read_bytes() == packed:
        return
    with tempfile.NamedTemporaryFile(dir=OUTPUT.parent, delete=False) as stage:
        temp = Path(stage.name)
        try:
            stage.write(packed)
            stage.close()
            temp.replace(OUTPUT)
        finally:
            temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--npm-archive", type=Path)
    args = parser.parse_args()
    if args.check:
        with lzma.open(OUTPUT, "rb") as stream:
            verify(stream.read(WASM_SIZE + 1))
    else:
        import_release(args.npm_archive)
    print("Sculta 0.5.1 WASM verified")


if __name__ == "__main__":
    main()
