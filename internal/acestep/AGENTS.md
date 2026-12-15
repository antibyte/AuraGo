# Managed local music

## Purpose and ownership

This package owns local music setup, hardware qualification, the private worker,
model/cache volumes, Vault authentication and serial generation.

## Local contracts

- `aurago-acestep-local` is a music-only provider. All callers use the shared
  music path, quantity limit and media registry; local music has zero cloud cost.
- `music_generation.local.model` defaults to ACE-Step. Empty and `acestep`
  preserve the original configuration fingerprint. `ace-music-v1-flash-q4`
  selects only Vulkan on Linux/amd64. Both families share one protected worker.
  Bind qualification to the family, image and hardware and check the effective
  model on installation and resume. Never substitute one family for another.
- Flash uses the `release.json.flash` Q4_0 pin and the matching audio.cpp
  source in `Dockerfile.vulkan`. Preserve FP32 Vulkan arithmetic, memory saver
  and tiled decoding. Only fetch Flash on selection. Require vocals to supply
  lyrics, keep 10–120 s bounds and release weights on native process exit.
- A ready Flash adapter still needs GPU admission for every song. Respect SVG
  reservations and use server-owned speech parking under local AMD VRAM
  pressure. Pair the release with the entire operation, including setup,
  failure and cancellation. Hardware discovery alone must never park speech.
- Keep Docker resource and Python secret-export protections. Browser and agent
  responses never contain the runtime key. Cancel/timeout stops actual inference.
- Boot and configuration publish a standby worker. Generation and explicit Start
  load the qualified worker on demand. Stop an idle worker after 120 seconds or
  when SVG Magic requests memory on the same local adapter. Serialize parking with qualification and
  inference, keep the qualified container and model volumes, and block cold
  starts during the bounded GPU wait. Manual Stop is a separate intent.
- `release.json` pins images, models and effective Python model code; upstream
  replaces Hugging Face Python copies during loading. Downloads verify size/hash.
- Restore the previous qualified container after failed/interrupted replacement.
  No silent CPU/cloud fallback and no profile change during generation.
- Automatic hardware discovery probes CUDA when the Docker engine exposes NVIDIA
  support, and Vulkan on Linux. Probe the Docker host, never the AuraGo host's PCI
  inventory. ROCm/XPU images require an explicitly selected backend or concrete
  device; automatic discovery must not download them speculatively. Keep verified
  free-memory selection, Windows/WSL restrictions and explicit CPU opt-in.
- Vulkan is an additional Linux/amd64 backend, implemented by pinned
  `acestep.cpp`/GGML and separate GGUF model pins in `release.json.vulkan`.
  The standard-library adapter exposes only the existing authenticated private
  API; native port 8002 stays container-loopback. Select the real PCI/render node,
  verify GGML Vulkan matrix multiplication, and force that backend for inference.
  Probe and worker enforce `GGML_VK_DISABLE_F16=1`: FP16 math corrupts Qwen LM
  text/audio-code generation on tested Renoir hardware. Keep GPU execution and
  GGUF weight quantization; `compute_precision=fp32` participates in the profile
  fingerprint and status. Image/default changes require requalification.
  The build patch loads the selected models before native health and constrains
  LM audio-code generation to the requested duration at 5Hz. Qualification
  requires an actual ten-second MP3. Restart loads models but reuses the
  image/model/hardware-bound qualification. Never accept software Vulkan as a GPU.

## Verification

- `go test ./internal/acestep` and `runtime/test_runtime.py` cover the contracts.
- `python internal/acestep/runtime/test_vulkan_runtime.py` checks the native
  adapter without weights. Build it with `runtime/Dockerfile.vulkan` and validate
  real GPU audio separately; the CPU/PyTorch runtime is not a Vulkan substitute.
- Image builds and CPU tests do not establish GPU acceptance. Follow
  `documentation/ace-step-local.md` for hardware, UI and release checks.
- MP3 decoding, duration and volume only establish technical output. Verify LM
  text coherence and listen to instrumental/vocal samples before quality acceptance.
