#!/usr/bin/env python3
"""Verify the bundled Forma WASM or import it from the pinned npm release."""

import argparse
import gzip
import hashlib
from pathlib import Path
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "internal" / "forma" / "forma.wasm.gz"
NPM_SHA256 = "ed4466229ad3b916a27af27abfaf52c48d0d217cf4959fd93a38fc9470ff067f"
WASM_SHA256 = "be24ce6eff0829ffe6e117b5c9cb0cbf89008e5505f076a0a93886b4d23d397f"
WASM_SIZE = 1283932


def verify(wasm):
    if len(wasm) != WASM_SIZE or hashlib.sha256(wasm).hexdigest() != WASM_SHA256:
        raise ValueError("the module does not match Forma 0.4.6")


def import_release(path):
    if path.stat().st_size > 8 * 1024 * 1024:
        raise ValueError("the npm archive is too large")
    if hashlib.sha256(path.read_bytes()).hexdigest() != NPM_SHA256:
        raise ValueError("the npm archive does not match Forma 0.4.6")
    with tarfile.open(path, "r:gz") as archive:
        entry = archive.getmember("package/wasm/forma.wasm")
        if not entry.isfile() or entry.size != WASM_SIZE:
            raise ValueError("the npm archive has an invalid WASM entry")
        with archive.extractfile(entry) as stream:
            wasm = stream.read(WASM_SIZE + 1)
    verify(wasm)
    # The unmodified module exceeds the 500 KB embed budget with zlib.
    import zopfli.gzip
    packed = zopfli.gzip.compress(wasm, numiterations=40)
    if len(packed) > 500_000 or gzip.decompress(packed) != wasm:
        raise ValueError("invalid or oversized Forma gzip payload")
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
        with gzip.open(OUTPUT, "rb") as stream:
            verify(stream.read(WASM_SIZE + 1))
    else:
        import_release(args.npm_archive)
    print("Forma 0.4.6 WASM verified")


if __name__ == "__main__":
    main()
