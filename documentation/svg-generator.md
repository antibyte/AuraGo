# SVG Generator and SVG Magic

SVG Magic converts PNG and JPEG images to editable vector drawings on the AuraGo
server. The integration uses Baidu's [Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG)
through the prepared [Q4 GGUF and vision projector](https://huggingface.co/Nairod785/Unlimited-SVG-GGUF).
The model download takes about 2.8 GB of disk space. The server GPU needs at least
6 GB of VRAM and enough memory available for both the vision encoder and the model.

## Prepare the runtime

Build the pinned llama.cpp package on Windows or Linux x86-64 with Python 3.11+,
CMake and a C++ compiler. The Vulkan build needs the Vulkan SDK and shader compiler.
The CUDA build needs a compatible NVIDIA driver, CUDA toolkit and its runtime
libraries. Use the same distribution as the Linux runtime environment so the
result links against compatible system libraries.

```sh
python scripts/build-llama-runtime.py --backend vulkan --data-dir /path/to/aurago/data
```

Set `--backend cuda` for NVIDIA CUDA. The builder downloads the pinned source,
checks its SHA-256, and writes the binary and receipt to the versioned shared
runtime directory.

## Docker

The optional Vulkan image builds the same source pin on Debian Bookworm and
adds the Mesa Vulkan ICD. Build from the repository root with an AuraGo
image containing this integration.

```sh
docker build --platform linux/amd64 --build-arg AURAGO_IMAGE=aurago:latest \
  -f deploy/docker/svg-magic-vulkan.Dockerfile -t aurago:svg-vulkan .
```

Select that image in Compose, pass the host's render node via `devices` and
grant the container user the corresponding host render group via `group_add`.

For CUDA, prepare the Linux runtime inside an environment compatible with your
AuraGo image and put the package in the directory mounted as `/app/data`.
Supply the CUDA runtime libraries and GPU through NVIDIA Container Toolkit.
Both paths run llama-server in the existing AuraGo container on loopback.

## Use SVG Magic

1. Enable the virtual desktop and **SVG Generator** in Config, then save.
2. Select **Install model** and wait for **Ready**. The settings show the
   selected GPU and the last reported VRAM from setup or conversion.
3. Open **SVG Magic** from the Creative category. Pick an image, drop it on the
   window, or use **Open with → SVG Magic** in File Manager.
4. Convert it and use **Download SVG** or **Save to desktop**. A new
   conversion starts after the current process stops. The output budget is
   14,000 tokens, or 30,000 with at least 8 GiB of free VRAM. Dense photographs
   can exceed that budget and return an output-limit error.

The 2048-pixel projector comes from a [llama.cpp change](https://github.com/ggml-org/llama.cpp/pull/33456).
The prepared build and the published llama.cpp packages share the Go
supervisor. Promoting this source revision to the published Embeddings and
Chibi Sensei build requires the complete native and image catalog plus the
matching Chibi converter pin. A published GGUF Embeddings build change uses
the existing controlled reindex and restart workflow.

## Verification

`go test ./internal/svggen ./internal/llamacpp ./internal/chibisensei/chatrt`
covers the backend and shared process API. `TestDesktopSVGMagicBrowser` uses a
fixture for the Desktop upload, export and cancellation paths. Set
`AURAGO_SVG_SMOKE_DATA` to an installed data directory and run
`go test ./internal/svggen -run '^TestRealSVGMagicGPU$' -v -count=1 -timeout 8m`
to test the actual model and local GPU.
