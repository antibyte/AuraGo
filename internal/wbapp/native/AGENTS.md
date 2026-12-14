# WasBas native application exports

## Purpose

Assemble small, local WebView applications for all supported targets from any AuraGo host.

## Ownership

- `package.go` owns the target allowlist, filenames, ZIP modes, plist and desktop payload. `apk.go` owns manifest slots, permission selection and APK v2 signing.
- `src/` contains the host sources. `templates/*.host` are binary build products embedded into the Go server. Rebuild them with `scripts/wasbas/build-native.py`. The IDE and server own the page and HTTP gates respectively.

## Local Contracts

- Accept only a bounded standalone client through `wbapp.NativeImports`. Treat the entire document as untrusted. Never execute it while packaging, choose a host by path, provide a native scripting bridge, launch a listener, bundle browser engines or extract the client tree at startup.
- Windows and Linux append the client to a fixed PE or ELF. macOS keeps the Mach-O intact and places the client in `Contents/Resources/app.wb`. The zlib stream ends with a 28-byte footer containing a random 16-byte ID, little-endian compressed and raw uint32 sizes, and `WBN1`. Keep `src/payload.h` aligned. ZIP transport preserves executable modes.
- Android streams the HTML asset directly from an APK. Keep the fully qualified activity independent of the unique package ID. Patch only the fixed UTF-16 slots in the aapt2 output. The low two manifest bits select network and microphone permissions from client imports. Keep the per-run player grants. Each APK gets a new in-memory key and is a separate installation. Never sign user apps with a release key or retain private keys.
- System WebViews require WasmGC. Profiles and saves may persist. Keep each export isolated. Retain the Windows SDK and zlib notices in the executable's system menu.

## Work Guidance

Use Python 3.12+ from the repository root with `python scripts/wasbas/build-native.py all`. Select `windows`, `linux`, `darwin` or `android` for one family. The tool uses temporary directories under `disposable/`. End users need none of the following build tools.

- Windows hosting uses Visual Studio 2026 x64 and ARM64 C++ tools (MSVC 14.52.37025, Windows SDK 10.0.26100.0). Set `VCVARSALL` to the absolute path of vcvarsall.bat, `WEBVIEW2_NUPKG` to [the WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26) and `LIBZ_CRATE` to [libz-sys 1.1.33](https://crates.io/crates/libz-sys/1.1.33) for zlib 1.4. The builder checks both archive digests before extraction.
- Linux and macOS use Zig 0.14.1 as a cross compiler. Set `ZIG` to the absolute executable path if needed. The macOS text stubs describe only imported system symbols. Keep Apple silicon ad-hoc signing intact.
- Android uses `JAVA_HOME` (JDK 21) and `ANDROID_HOME` (Android 36 platform and build-tools 37.0.0). The player imports only platform classes.

## Verification

Run the builder again with `--check`, then `go test ./internal/wbapp/...` and `TestWasBasNativeExport` in `./internal/server` with browser smoke enabled. Validate APKs with Android SDK `apksigner verify --verbose` and `zipalign -c 4`. Check first launch and saves after relaunch on target systems, including a narrow Android display. Binary format tests do not establish device acceptance.

## Child DOX Index

No child guides.
