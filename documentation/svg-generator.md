# SVG Generator and SVG Magic

SVG Magic converts PNG and JPEG images to editable vector drawings on the AuraGo
server. The integration uses Baidu's [Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG)
through the prepared [Q4 GGUF and vision projector](https://huggingface.co/Nairod785/Unlimited-SVG-GGUF).
The model download takes about 2.8 GB of disk space. The server GPU needs at least
5 GB of VRAM with at least 4500 MiB free for the vision encoder and the model.
On Linux, AuraGo can use reserved VRAM on an integrated AMD GPU when it can match
the RADV device to a single AMD render node. Setup displays the available VRAM
and retries automatically when the current allocation leaves too little free.
If free VRAM drops before a conversion, Config and SVG Magic show the shortage
and SVG Magic waits for the GPU check to pass again.

## Use SVG Magic

1. Enable the virtual desktop and **SVG Generator** in Config, then save.
2. AuraGo prepares the local runtime and downloads the model in the background.
   Config and SVG Magic show the current step, selected backend and the transferred
   bytes for each download. A failed step shows its reason and the next retry
   when another attempt can help. AuraGo reuses verified files after a restart.
3. Open **SVG Magic** from the Creative category. Pick an image, drop it on the
   window, or use **Open with → SVG Magic** in File Manager.
4. Convert it and use **Download SVG** or **Save to desktop**. A new
   conversion starts after the current process stops. The output budget is
   14,000 tokens, or 30,000 with at least 8 GiB of free VRAM. Dense photographs
   can exceed that budget and return an output-limit error.

## Runtime delivery

AuraGo reuses a compatible prepared runtime when it is present. Native Windows
and Linux x86-64 builds download their Vulkan package automatically. Release
builds prefer the archive bound to their executable. Source builds use the
pinned SVG runtime prerelease. AuraGo verifies the package's size and SHA-256
before use. On eligible NVIDIA Windows hosts AuraGo can use the published CUDA
12.9 build for the detected GPU family and fall back to Vulkan. The default
Linux x86-64 Docker image includes Vulkan.
The host GPU driver and, in Docker, access to the GPU from the container
provide the hardware. Downloaded packages and model files are retained in the
data directory.

The 2048-pixel projector comes from a [llama.cpp change](https://github.com/ggml-org/llama.cpp/pull/33456).
The prepared build and the published llama.cpp packages share the Go
supervisor. Promoting this source revision to the published Embeddings and
Chibi Sensei build requires the complete native and image catalog plus the
matching Chibi converter pin. A published GGUF Embeddings build change uses
the existing controlled reindex and restart workflow.

The native release workflow runs `scripts/build-llama-runtime.py` to build the
Vulkan packages from the reviewed source pin. A keyed local release uses the two
zips from those build steps under `disposable/_svg-runtime-release/`. The
Linux package uses the same Debian Bookworm build with pinned Khronos headers
as the default image. Publish the exact Windows and Linux archives at the tag
pinned in `internal/llamacpp/svg_runtime.go` as a runtime-only prerelease. Keep
the referenced tag and asset bytes available for older AuraGo builds.

## Verification

`go test ./internal/svggen ./internal/llamacpp ./internal/chibisensei/chatrt`
covers the backend and shared process API. `TestDesktopSVGMagicBrowser` checks
setup diagnostics in Config and SVG Magic as well as upload, export and cancellation. Set
`AURAGO_SVG_SMOKE_DATA` to an installed data directory and run
`go test ./internal/svggen -run '^TestRealSVGMagicGPU$' -v -count=1 -timeout 8m`
to test the actual model and local GPU.
