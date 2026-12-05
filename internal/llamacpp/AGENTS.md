# Shared llama.cpp build

## Purpose

The pinned llama.cpp build (`Build`, b9994) that local embeddings and the Chibi Sensei test chat both run: the release asset table, the Docker image digests, `llama-server` discovery, the loopback port and API key helpers, the GPU evidence check, hardware detection and supervised child process primitives. SVG Generator uses a prepared source pin until native and container packages qualify for a shared release.

## Ownership

- `build.go` (`Build`, the Docker image constants, `DockerImage`), `manifest.go` (`AssetSpec`, `WindowsCUDARuntimeID`, the runtime manifest, `Runtimes`, `RuntimeAsset`, `SupplementalAssets`), `server.go` (`FindServer`, `GPUVerified`, `LoopbackPort`, `RandomAPIKey`), `hardware.go` (`HardwareInfo`, `DetectHardware`, `DetectHardwareWith`) and `vulkan_loader_{windows,other}.go`.
- Consumers: `internal/embeddings` (native and Docker llama.cpp; its wrappers, the Docker sidecar and `selectDockerModelMount` stay there) and `internal/chibisensei/chatrt` (the Chibi Sensei test chat runtime, its own install and process supervision).
- `process*.go` and `logbuf.go` own native child lifetime and bounded logs for Chibi Sensei and SVG Generator. The Windows implementation uses `x/sys/windows` job objects.
- `prepared.go` owns the receipt and cache path for a compatible 2048-pixel build. `svg_runtime*.go` reuses that build or installs a checksum-pinned native package through `onnxrt.AssetCache`. Windows and Linux x86-64 prefer their release-bound Vulkan archive and use the pinned runtime prerelease when the build has no release archive. Windows CUDA selects the published package from the GPU's compute capability and respects explicit driver device masks. The default x86-64 Docker image carries the compatible Vulkan build.
- SVG setup distinguishes unsupported platforms, missing release-bound
  packages, invalid receipts and failures preparing a named asset. The status
  adapter exposes fixed codes and pinned asset identifiers.
- Not here: the chat runtime's install, process and HTTP code (`internal/chibisensei/chatrt`), the embeddings sidecar, and the trainer's llama.cpp converter pin (`internal/chibisensei/trainer/requirements.lock`, checked against `Build` by a test).

## Local Contracts

- A pin change updates `Build`, every asset URL, size and SHA-256, the three Docker image digests, the trainer lock (`llama_cpp_tag`, `llama_cpp_url`, `llama_cpp_sha256`; `TestRuntimePinMatchesTrainerLock` in `internal/chibisensei`) and the llama.cpp licence rows in one change.
- Every asset passes `onnxrt.ValidateAssetSpec`, every URL carries the build tag (`/b9994/`), and `Runtimes()` returns a copy of the manifest.
- `DetectHardwareWith` puts the augment line (embeddings passes its Docker probe) before the `os=` and `arch=` lines. The hardware fingerprint is the SHA-256 of these evidence lines, and embeddings keys its cached selection on it: changing the evidence strings or their order invalidates every stored selection.
- `WindowsCUDARuntimeID` names the Windows CUDA runtime archive. `SupplementalAssets` returns it for windows/amd64/cuda only. Embeddings still looks the same ID up in its own manifest copy (`internal/embeddings/manager.go`), so renaming the ID breaks both paths.
- `GPUVerified(backend, logs)` needs the backend's name in the lower-cased log (for `metal`, the word `metal`) and positive GPU evidence (`offloaded` with a non-zero layer count — rejecting `offloaded 0/`, `using device` excluding `using device cpu`, or `gpu layers`). Changing these words changes which GPU starts count as verified.
- `FindServer` returns the first `llama-server` (`llama-server.exe` on Windows, matched case-insensitively) below a root.
- `RandomAPIKey` returns 32 random bytes, URL-safe and unpadded (43 characters). The package does not register the key; the caller does (`security.RegisterSensitive`, as `chatrt` does).
- `DockerImage` covers cpu, cuda and vulkan only; `metal` has no image.
- SVG Generator admits CUDA and Vulkan devices with at least 5000 MiB total and 4500 MiB free VRAM. Keep the 5 GB requirement in the SVG Generator settings, SVG Magic messages and operator guide aligned with these constants.
- Keep both SVG Vulkan prerelease archives available at their exact tag, size and digest while any build references them. Update the source pin, archive receipts and prerelease pins together when the compatible SVG runtime changes.

## Work Guidance

None yet.

## Verification

```
go test ./internal/llamacpp/... ./internal/embeddings/... ./internal/config/... -count=1
GOOS=linux GOARCH=amd64 go vet ./internal/llamacpp/ ./internal/embeddings/
GOOS=darwin GOARCH=arm64 go vet ./internal/llamacpp/ ./internal/embeddings/
go test ./internal/chibisensei -run '^TestRuntimePinMatchesTrainerLock$' -count=1
```

Tests: `TestRuntimeManifestPinsBuild`, `TestRuntimeAssetAndSupplements`, `TestDockerImageDigestPinned`, `TestServerHelpers`, `TestDetectHardwareWithAugment`.
`TestSVGSourceBuildSelectsPinnedVulkanPackage` and `TestSVGServerInstallsAndReusesPinnedPackage` cover standalone selection and release-bound precedence.

## Child DOX Index

None.
