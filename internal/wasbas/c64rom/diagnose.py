# SPDX-License-Identifier: MIT
"""Run the independent ROM, integrated WasBas and optional reference checks."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import build
from compare import compare
from diag_cpu import check_cpu
from functional import check_functional

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2] if len(HERE.parents) >= 3 else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rom-only", action="store_true", help="skip WasBas and Go tests")
    parser.add_argument("--reference", type=Path, nargs=2, metavar=("BASIC", "KERNAL"),
                        help="also compare against your own original 8 KiB images")
    parser.add_argument("--functional", type=Path, help="also run Klaus Dormann's 6502_functional_test.bin")
    opts = parser.parse_args()
    if opts.rom_only and opts.functional:
        parser.error("--functional needs the WasBas emulator")
    if not opts.rom_only and not (REPO and (REPO / "cmd/wasbas-dev/main.go").is_file()):
        parser.error("run in the AuraGo source checkout or use --rom-only in the standalone package")

    failures = []

    def check(name, run):
        print(f"\n--- {name} ---", flush=True)
        try:
            run()
        except (OSError, ValueError, AssertionError, subprocess.SubprocessError) as err:
            failures.append(name)
            print(f"FAIL {name}: {err}", file=sys.stderr)
        else:
            print(f"PASS {name}", flush=True)

    def rom():
        suite = unittest.defaultTestLoader.discover(str(HERE), pattern="test_*.py")
        result = unittest.TextTestRunner().run(suite)
        if not result.wasSuccessful() or result.testsRun == 0:
            raise AssertionError(f"{result.testsRun} ROM tests, see failures above")

    check("ROM and PRG on py65", rom)
    if not opts.rom_only:
        gallery = HERE.parent / "examples/c64"

        def sources():
            images, _ = build.build()
            if build.module(images) != (gallery / "openrom.bas").read_bytes():
                raise AssertionError("openrom.bas is stale, rebuild the module and gallery")

        check("ROM and diagnostic module", sources)
        with tempfile.TemporaryDirectory() as tmp:
            tool = Path(tmp) / ("wasbas-dev.exe" if os.name == "nt" else "wasbas-dev")
            check("WasBas compiler", lambda: subprocess.run(
                ["go", "build", "-o", str(tool), "./cmd/wasbas-dev"], cwd=REPO, check=True, timeout=300))

            def cpu():
                if check_cpu([str(tool)], gallery):
                    raise AssertionError("CPU trace differs")

            if tool.is_file():
                check("6510 single steps", cpu)
                if opts.functional:
                    check("6502 functional image", lambda: check_functional([str(tool)], gallery, opts.functional))
        check("WasBas board, ROM boot and F6", lambda: subprocess.run(
            ["go", "test", "-count=1", "-parallel=1", "-timeout=10m", "./internal/wasbas/examples",
             "-run", "TestC64|TestEmbeddedGalleryMatchesSources"], cwd=REPO, check=True, timeout=660))

    if opts.reference:
        def reference():
            basic, kernal = (p.read_bytes() for p in opts.reference)
            if compare(basic, kernal):
                raise AssertionError("reference mismatch")

        check("Original BASIC and KERNAL", reference)
    else:
        print("Original ROM comparison skipped. Supply --reference BASIC KERNAL.")
    if not opts.functional:
        print("External functional image skipped. Supply --functional FILE in the source checkout.")
    if failures:
        print("Failed: " + ", ".join(failures), file=sys.stderr)
        return 1
    print("Selected checks passed. This does not certify full compatibility.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
