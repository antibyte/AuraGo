# SVG Generator and SVG Magic

SVG Magic converts PNG and JPEG images to editable vector drawings on the AuraGo
server. The integration uses Baidu's [Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG)
through the prepared [Q4 GGUF and vision projector](https://huggingface.co/Nairod785/Unlimited-SVG-GGUF).
The model download takes about 2.8 GB of disk space. The server GPU needs at least
5 GB of VRAM with at least 4500 MiB free for the vision encoder and the model.
On Linux, AuraGo can use reserved VRAM on an integrated AMD GPU when it can match
the RADV device to a single AMD render node. Setup displays the available VRAM
and checks again over 30 seconds if a compatible GPU is temporarily busy.
SVG Magic also waits for memory at the start of a conversion. If memory stays
occupied, Config and SVG Magic show the shortage and setup retries automatically.

Only a conversion can reclaim GPU memory. Once the files are verified, a
temporarily busy GPU still permits a conversion request. AuraGo holds new GPU
starts and parks idle [Nano](local-asr.md), managed Speech Lab ASR, TTS and LLM
workers, then the [local music worker](ace-step-local.md) as needed. It checks
memory after each stop. ACE Music V1 Flash releases its GPU allocation after
each song. A new song waits for the SVG reservation even if the music service
is already running.
Active jobs and calls are protected. Other machines and unrelated adapters
are skipped. The GPU stays reserved until the SVG process exits. SVG inference
requires a GPU throughout.

## Use SVG Magic

1. Enable the virtual desktop and **SVG Generator** in Config, then save.
2. AuraGo prepares the local runtime and downloads the model in the background.
   Config and SVG Magic show the current step, selected backend and the transferred
   bytes for each download. A failed step shows its reason and the next retry
   when another attempt can help. AuraGo reuses verified files after a restart.
3. Open **SVG Magic** from the Creative category. Drop a PNG or JPEG on the
   window, click the source plate, use **Open image** or **From desktop**, or pick
   **Open with → SVG Magic** in File Manager.
4. Convert it and use **Download SVG** or **Save to desktop**. After reading
   the image, the server allows up to one hour for conversion. Press `Esc` to
   cancel sooner. A new conversion starts after the current process stops.
   With at least 4500, 5500 or 8192 MiB of free VRAM, the output budget is
   14,000, 22,000 or 30,000 tokens respectively. If the larger context fails
   to allocate before generation starts, SVG Magic retries once with the
   smallest context.

The window keeps the runtime state in the status capsule at the top, the source
and the result on two plates, and the conversion in the action bar at the
bottom. The first drawable shapes replace the progress display on the right.
The preview updates as more shapes arrive. For drawings with unsupported
filters or patterns it shows the base shapes and gradients. If a detailed
image exceeds the output limit, the last preview stays visible with an error above it. Only
the finished, validated SVG can be copied, downloaded or saved. Narrow
windows stack the plates and collapse secondary buttons to icons with
tooltips.

- **Compare** overlays both plates. Drag the divider, move it with the arrow
  keys, or jump to an edge with `Home` and `End`.
- **Zoom** (`−`, `%`, `+`) scales both plates up to 400 % and keeps their
  scroll positions in sync; the percentage fits them back into the window.
- **Background** switches both plates between transparency grid, light and dark.
- **Copy SVG** puts the SVG on the clipboard.
- Shortcuts: `Ctrl+Enter` converts, `Ctrl+S` saves, `Ctrl+O` opens an image and
  `Esc` cancels a running conversion.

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
setup diagnostics in Config and SVG Magic as well as upload, export and
cancellation, and covers the compare divider, zoom, background, clipboard and
drag veil at 960 and 430 pixels. Set
`AURAGO_SVG_SMOKE_DATA` to an installed data directory and run
`go test ./internal/svggen -run '^TestRealSVGMagicGPU$' -v -count=1 -timeout 8m`
to test the actual model and local GPU.
