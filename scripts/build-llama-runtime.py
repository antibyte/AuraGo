#!/usr/bin/env python3
"""Build a local llama-server package from the reviewed Unlimited-SVG source pin."""

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

COMMIT = "d7fe2c6fa01ea39bb19787a8aa705cb8354b9ba2"
SOURCE_SHA256 = "50c5976944e8dad966d565d6558abce93b24a4dc5e7f3e80684a92101ea3dde1"
VULKAN_HEADERS_COMMIT = "8864cdc896bbc2a9b6eb36b3218fc9ef57908d77"  # vulkan-sdk-1.4.350.0
VULKAN_HEADERS_SHA256 = "35824117f649befc664a12622bc801eddbba036ac03d906db400ee1c1e7903e9"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def source_tree(work, repository, commit, sha256):
    archive = work / f"{commit}.tar.gz"
    if not archive.exists():
        part = archive.with_suffix(".part")
        url = f"https://codeload.github.com/{repository}/tar.gz/{commit}"
        with urllib.request.urlopen(url, timeout=60) as response, part.open("wb") as stream:
            shutil.copyfileobj(response, stream)
        if digest(part) != sha256:
            raise SystemExit(f"{repository} source checksum mismatch")
        part.replace(archive)
    if digest(archive) != sha256:
        raise SystemExit(f"{repository} source checksum mismatch")
    tree = work / f"{repository.rsplit('/', 1)[-1]}-{commit}"
    if not tree.is_dir():
        with tempfile.TemporaryDirectory(dir=work) as temporary:
            stage = Path(temporary)
            with tarfile.open(archive, "r:gz") as package:
                package.extractall(stage, filter="data")
            (stage / tree.name).replace(tree)
    return tree


def package(source, target, backend, executable):
    target.parent.mkdir(parents=True, exist_ok=True)
    metadata = {
        "Commit": COMMIT,
        "Target": f"{'windows' if os.name == 'nt' else 'linux'}-amd64",
        "Backend": backend,
        "Bytes": executable.stat().st_size,
        "SHA256": digest(executable),
    }
    if target.exists():
        old_binary = target / executable.name
        old_receipt = target / "runtime.json"
        if old_binary.is_file() and old_receipt.is_file() and (
            digest(old_binary) == metadata["SHA256"]
            and json.loads(old_receipt.read_text(encoding="utf-8")) == metadata
        ):
            return
        raise SystemExit(f"A different runtime already exists at {target}. Stop its processes and move it before replacing it.")
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        stage = Path(temp) / "runtime"
        stage.mkdir()
        shutil.copy2(executable, stage)
        shutil.copyfile(source / "LICENSE", stage / "LICENSE")
        (stage / "runtime.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
        stage.rename(target)


def archive_runtime(target, archive, executable_name, headers):
    archive.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=archive.parent) as temp:
        staged = Path(temp) / archive.name
        with zipfile.ZipFile(staged, "w", compression=zipfile.ZIP_DEFLATED) as package_file:
            for name in (executable_name, "runtime.json", "LICENSE"):
                package_file.write(target / name, name)
            if headers is not None:
                package_file.write(headers / "LICENSE.md", "Vulkan-Headers-LICENSE.md")
                for name in ("MIT.txt", "Apache-2.0.txt"):
                    package_file.write(headers / "LICENSES" / name, f"Vulkan-Headers-{name}")
        staged.replace(archive)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True, help="AuraGo's resolved data directory")
    parser.add_argument("--backend", choices=("vulkan", "cuda"), required=True)
    parser.add_argument("--work-dir", type=Path, default=Path("disposable/_llama_runtime"))
    parser.add_argument("--archive", type=Path, help="Write the completed package as a release ZIP")
    parser.add_argument("--jobs", type=int, default=min(6, os.cpu_count() or 1))
    args = parser.parse_args()
    system = platform.system().lower()
    if system not in {"windows", "linux"} or platform.machine().lower() not in {"amd64", "x86_64"}:
        parser.error("this runtime package targets Windows or Linux x86-64")
    if args.jobs < 1:
        parser.error("--jobs must be positive")

    work = args.work_dir.resolve()
    work.mkdir(parents=True, exist_ok=True)
    tree = source_tree(work, "NairoDorian/llama.cpp", COMMIT, SOURCE_SHA256)
    build = work / f"build-{system}-{args.backend}"
    flags = [
        "-DCMAKE_BUILD_TYPE=Release", "-DCMAKE_TRY_COMPILE_CONFIGURATION=Release",
        "-DBUILD_SHARED_LIBS=OFF", "-DGGML_BACKEND_DL=OFF", "-DGGML_NATIVE=OFF", "-DGGML_OPENMP=OFF",
        "-DLLAMA_CURL=OFF", "-DLLAMA_OPENSSL=OFF", "-DLLAMA_BUILD_UI=OFF", "-DLLAMA_USE_PREBUILT_UI=OFF",
        "-DLLAMA_BUILD_TESTS=OFF", "-DLLAMA_BUILD_EXAMPLES=OFF",
        f"-DLLAMA_BUILD_COMMIT={COMMIT}",
        f"-DGGML_VULKAN={'ON' if args.backend == 'vulkan' else 'OFF'}",
        f"-DGGML_CUDA={'ON' if args.backend == 'cuda' else 'OFF'}",
    ]
    if system == "windows":
        flags.append("-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded")
    headers = None
    if system == "linux" and args.backend == "vulkan":
        # Keep the Bookworm loader and glibc. Its headers predate VK_EXT_layer_settings.
        headers = source_tree(work, "KhronosGroup/Vulkan-Headers", VULKAN_HEADERS_COMMIT, VULKAN_HEADERS_SHA256)
        flags.append(f"-DVulkan_INCLUDE_DIR={headers / 'include'}")
    subprocess.run(["cmake", "-S", str(tree), "-B", str(build), *flags], check=True)
    subprocess.run(
        ["cmake", "--build", str(build), "--config", "Release", "--target", "llama-server", "--parallel", str(args.jobs)],
        check=True,
    )
    name = "llama-server.exe" if system == "windows" else "llama-server"
    binaries = [build / "bin" / "Release" / name, build / "bin" / name]
    exe = next((path for path in binaries if path.is_file()), None)
    if exe is None:
        raise SystemExit("The llama-server build did not produce its executable.")
    target = args.data_dir.resolve() / "runtime" / "llama.cpp" / COMMIT / f"{system}-amd64" / args.backend
    package(tree, target, args.backend, exe)
    if args.archive is not None:
        archive_runtime(target, args.archive, exe.name, headers)
    print(target)


if __name__ == "__main__":
    main()
