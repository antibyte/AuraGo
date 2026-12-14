"""Rebuild checked-in WebView hosts. Never run this script during a user export."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
NATIVE = ROOT / "internal/wbapp/native"
SRC = NATIVE / "src"
OUT = NATIVE / "templates"
ZIG = os.getenv("ZIG", "zig")
ARCHES = {"amd64": "x86_64", "arm64": "aarch64"}
WEBVIEW_SHA = "1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4"
ZLIB_SHA = "fee3f59f4321dab0c78d828942e7aa09d0bd8ad6e78a501977e6bf3d02938045"


def run(*args, env=None):
    subprocess.run(args, cwd=work, env=env, check=True)


def checked(name, digest):
    path = Path(os.environ[name]).resolve()
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"{name} checksum mismatch")
    return path


def windows():
    # Build inputs: Microsoft.Web.WebView2 1.0.4370.26 and libz-sys 1.1.33 (zlib 1.4).
    with zipfile.ZipFile(checked("WEBVIEW2_NUPKG", WEBVIEW_SHA)) as sdk:
        sdk.extractall(work / "sdk")
    shutil.unpack_archive(checked("LIBZ_CRATE", ZLIB_SHA), work, "gztar")
    native = work / "sdk/build/native"
    z = work / "libz-sys-1.1.33/src/zlib"
    sources = [z / (name + ".c") for name in "adler32 crc32 inffast inflate inftrees uncompr zutil".split()]
    notices = []
    for source, name in [(work / "sdk/LICENSE.txt", "WebView2-LICENSE.txt"),
                         (work / "sdk/NOTICE.txt", "WebView2-NOTICE.txt"),
                         (z / "LICENSE", "wasbas-zlib-LICENSE.txt")]:
        notice = source.read_text(encoding="utf-8-sig")
        if (ROOT / "licences/texts" / name).read_text(encoding="utf-8") != notice:
            raise ValueError(f"{name} differs from upstream")
        notices.append(notice)
    literal = json.dumps("\n\n".join(notices))
    (work / "notices.h").write_text("#define WB_NOTICES L" + literal + "\n", encoding="utf-8")
    for cpu, platform in (("amd64", "x64"), ("arm64", "arm64")):
        setup = Path(os.environ["VCVARSALL"]).resolve()
        target = "amd64" if cpu == "amd64" else "amd64_arm64"
        output = subprocess.check_output(f'call "{setup}" {target} >nul && set', shell=True, text=True)
        env = dict(line.split("=", 1) for line in output.splitlines() if "=" in line and not line.startswith("="))
        compiler = shutil.which("cl.exe", path=next(v for k, v in env.items() if k.upper() == "PATH"))
        run(compiler, "/nologo", "/utf-8", "/MT", "/O1", "/Gy", "/Gw", "/D_CRT_SECURE_NO_WARNINGS",
            "/FI" + str(work / "notices.h"), "/I" + str(native / "include"), "/I" + str(z),
            SRC / "windows.cpp", *sources, "/link", "/SUBSYSTEM:WINDOWS", "/OPT:REF,ICF", "/Brepro",
            "/OUT:" + str(work / f"windows_{cpu}.host"), native / platform / "WebView2LoaderStatic.lib",
            "user32.lib", "gdi32.lib", "shell32.lib", "ole32.lib", "oleaut32.lib", "advapi32.lib",
            "shlwapi.lib", "version.lib", "uuid.lib", env=env)


def unix(platform):
    if subprocess.check_output([ZIG, "version"], text=True).strip() != "0.14.1":
        raise ValueError("use Zig 0.14.1")
    for cpu, arch in ARCHES.items():
        dest = work / f"{platform}_{cpu}.host"
        if platform == "linux":
            run(ZIG, "cc", "-target", arch + "-linux-gnu.2.28", "-fPIE", "-pie", "-Oz", "-s",
                "-Wl,-z,relro", "-Wl,-z,now", SRC / "linux.c", "-ldl", "-o", dest)
            continue
        # Text-based stubs contain only the imported symbols, no Apple SDK files.
        libs = {
            "AppKit": ("/System/Library/Frameworks/AppKit.framework/Versions/C/AppKit",
                       "_OBJC_CLASS_$_NSApplication _OBJC_CLASS_$_NSWindow"),
            "WebKit": ("/System/Library/Frameworks/WebKit.framework/Versions/A/WebKit",
                       "_OBJC_CLASS_$_WKWebView _OBJC_CLASS_$_WKWebViewConfiguration"),
            "Foundation": ("/System/Library/Frameworks/Foundation.framework/Versions/C/Foundation",
                           "_OBJC_CLASS_$_NSObject _OBJC_METACLASS_$_NSObject _OBJC_CLASS_$_NSString "
                           "_OBJC_CLASS_$_NSURL _OBJC_CLASS_$_NSBundle ___CFConstantStringClassReference"),
            "objc": ("/usr/lib/libobjc.A.dylib", "_objc_msgSend _objc_autoreleasePoolPush "
                     "_objc_autoreleasePoolPop __objc_empty_cache _objc_alloc _objc_alloc_init"),
            "z": ("/usr/lib/libz.1.dylib", "_uncompress"),
        }
        for lib, (path, symbols) in libs.items():
            (work / f"lib{lib}.tbd").write_text(
                "--- !tapi-tbd\ntbd-version: 4\ntargets: [ x86_64-macos, arm64-macos ]\n"
                f"install-name: '{path}'\nexports:\n  - targets: [ x86_64-macos, arm64-macos ]\n"
                f"    symbols: [ {', '.join(symbols.split())} ]\n...\n", encoding="utf-8")
        run(ZIG, "cc", "-target", arch + "-macos.13.0", "-Oz", "-s", "-L" + str(work),
            SRC / "macos.m", *["-l" + name for name in libs], "-o", dest)


def android():
    sdk = Path(os.environ["ANDROID_HOME"])
    tools = sdk / "build-tools/37.0.0"
    jar = sdk / "platforms/android-36/android.jar"
    jdk = Path(os.environ["JAVA_HOME"]) / "bin"
    classes = work / "classes"
    classes.mkdir()
    run(jdk / "javac", "-g:none", "-encoding", "UTF-8", "--release", "8", "-classpath", jar,
        "-d", classes, SRC / "Player.java")
    run(jdk / "java", "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8", "--release",
        "--min-api", "26", "--lib", jar, "--output", work, *sorted(classes.rglob("*.class")))
    (work / "classes.dex").rename(work / "android.host")
    for features in range(4):
        permissions = "".join(f'<uses-permission android:name="android.permission.{name}" />'
                              for bit, name in [(1, "INTERNET"), (2, "RECORD_AUDIO")] if features & bit)
        xml = (SRC / "AndroidManifest.xml").read_text(encoding="utf-8")
        xml = xml.replace("<!-- permissions -->", permissions).replace("WB_LABEL", "W" * 100)
        (work / "AndroidManifest.xml").write_text(xml, encoding="utf-8")
        run(tools / "aapt2", "link", "-I", jar, "--manifest", work / "AndroidManifest.xml", "-o", work / "app.apk")
        with zipfile.ZipFile(work / "app.apk") as apk:
            (work / f"manifest{features}.host").write_bytes(apk.read("AndroidManifest.xml"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=["windows", "linux", "darwin", "android", "all"])
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "disposable", prefix="_wbbuild_") as folder:
        work = Path(folder)
        for name in ("windows", "linux", "darwin", "android"):
            if options.platform in ("all", name):
                if name == "windows":
                    windows()
                elif name == "android":
                    android()
                else:
                    unix(name)
        for artifact in sorted(work.glob("*.host")):
            dest = OUT / artifact.name
            if options.check:
                if artifact.read_bytes() != dest.read_bytes():
                    raise ValueError(f"{dest} differs")
            else:
                shutil.copyfile(artifact, dest)
            print(dest.name, dest.stat().st_size, hashlib.sha256(dest.read_bytes()).hexdigest())
