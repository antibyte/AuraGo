"""Rebuild the offline ECalc catalog from the versioned YAML sources."""

import io
import lzma
from pathlib import Path
import zipfile


def main():
    package = Path(__file__).resolve().parents[1] / "internal" / "ecalc"
    source = package / "catalog"
    paths = sorted(source.rglob("*.yaml"), key=lambda p: p.relative_to(source).as_posix())
    if not paths:
        raise SystemExit("No ECalc catalog files found")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for path in paths:
            entry = zipfile.ZipInfo(path.relative_to(source).as_posix())
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes())
    packed = lzma.compress(buffer.getvalue(), format=lzma.FORMAT_XZ)
    (package / "catalog.zip.xz").write_bytes(packed)
    print(f"ECalc catalog: {len(paths)} files, {len(packed)} compressed bytes")


if __name__ == "__main__":
    main()
