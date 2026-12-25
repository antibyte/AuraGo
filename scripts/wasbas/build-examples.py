"""Pack the offline WasBas gallery with fixed paths, timestamps and permissions."""

import io
from pathlib import Path
import zipfile


def main():
    root = Path(__file__).resolve().parents[2] / "internal" / "wasbas" / "examples"
    paths = sorted(
        path.relative_to(root).as_posix()
        for pattern in ("*/*.bas", "*/meta.json", "*/assets/*")
        for path in root.glob(pattern)
        if path.is_file()
    )
    if not paths:
        raise SystemExit("No WasBas examples found")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in paths:
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            content = (root / name).read_bytes()
            # Older Windows checkouts can predate the LF rules in .gitattributes.
            if name.count("/") == 1 and name.endswith((".bas", "/meta.json")):
                content = content.replace(b"\r\n", b"\n")
            archive.writestr(entry, content, zipfile.ZIP_DEFLATED, 9)
    data = buffer.getvalue()
    (root / "gallery.zip").write_bytes(data)
    print(f"WasBas gallery: {len(paths)} files, {len(data)} compressed bytes")


if __name__ == "__main__":
    main()
