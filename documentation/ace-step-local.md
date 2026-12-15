# Local music generation with ACE-Step and ACE Music

Select **Local music** under Music Generation, keep Docker enabled with
write access, and save. The first music request or explicit **Start** loads
the worker. First-time setup pulls the pinned runtime and model files, verifies
the GPU and generates a short qualification clip. AuraGo parks the worker after
120 seconds without a job. A later request reuses the qualified container and
cached files. A manual **Stop** pauses demand starts until **Start** is selected.
**Recheck** qualifies the hardware profile again. Connection Test checks
authentication and worker readiness without waking a parked worker.

## Choosing a local model

ACE-Step 1.5 is the default for new and existing installations. Select
[ACE Music](https://acemusic.ai) **V1 Flash · Q4_0** for a smaller peak GPU
allocation than ACE-Step Turbo Q8 with a language model on the tested Radeon.
Flash can take considerably longer. Try a 10 to 30 second instrumental first.
The [model terms and acceptable use policy](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE)
apply to Flash. Review them before enabling access for other users.

- Set `music_generation.local.model` to `ace-music-v1-flash-q4` or leave it
  empty for ACE-Step. The cloud model override is independent.
- Flash uses **Auto** or **Vulkan** on a Linux/amd64 Docker engine. Auto
  probes only Vulkan for Flash. The private worker downloads the single
  [4.89 GB Q4_0 file](https://huggingface.co/audio-cpp/ACE-Music-V1-Flash-GGUF)
  into the model volume's `flash` directory. Switching retains both caches.
- Flash accepts 10–120 seconds. Provide lyrics for vocals or choose instrumental.
  BPM is a prompt hint. The native process exits after every track, releasing
  the model immediately. The HTTP adapter remains available for 120 seconds.
- Flash needs at least 5 GiB of free Vulkan memory beyond the configured
  reserve. On a single local AMD render device with matching PCI identity,
  AuraGo also checks for 4.5 GiB of free physical VRAM plus the reserve.
  Shared system memory can inflate the driver's reported budget.
- Under physical memory pressure, AuraGo asks idle [Nano](local-asr.md) and
  managed Speech Lab stages on the same GPU to park, checking after each
  release. Active calls, inference, external services and remote Docker
  engines are protected. If memory stays busy for 30 seconds, retry later.
  [SVG Magic](svg-generator.md) holds new Flash jobs even while the HTTP
  adapter is warm. It never interrupts a running song.

## ACE-Step hardware

Linux/amd64 Docker engines support CUDA, ROCm, Intel XPU and Vulkan when the actual
container probe can execute on the device. Windows Docker Desktop/WSL2 supports
NVIDIA CUDA. Apple GPU acceleration, AMD/Intel on Windows, audio editing and
training are outside this integration. CPU requires explicit selection; there is
no automatic CPU or cloud fallback. Drivers and Docker device support must
already be installed on the Docker host.

Automatic selection probes CUDA on NVIDIA-capable Docker engines and Vulkan on
Linux, then prefers the verified device with the largest free memory budget.
It does not download the large ROCm or Intel XPU images just to test compatibility.
Select one of those runtimes explicitly when needed; choosing a concrete device
also limits discovery to that device's backend. Probes run on the Docker host,
including when it is remote. The default VRAM reserve is 1 GiB and can be changed,
including to zero.
The balanced profile uses 2B Turbo, considering XL Turbo at 20 GiB usable VRAM.
The pinned ACE-Step adaptive profile controls language-model size, offloading,
quantization and duration limits for the PyTorch runtimes. ROCm and Intel XPU
use the PyTorch LM backend.
A failed memory qualification permits one smaller profile attempt. SVG Magic
can park the idle local music worker when it needs GPU memory. In-flight music
jobs retain the worker until completion.

**Vulkan** is an additional choice in the Runtime dropdown, also considered by
Automatic. It uses `acestep.cpp`/GGML with its own verified GGUF downloads and
the host's render device, without ROCm or the gfx architecture override. This
can support older AMD integrated GPUs where the ROCm wheel has no working
kernels; a working Vulkan compute driver and adequate memory are still required.
Software Vulkan devices are rejected. Windows Docker GPU restrictions remain.

The Vulkan runtime enforces FP32 arithmetic (`GGML_VK_DISABLE_F16=1`) for both
hardware probing and inference. FP16 arithmetic produced incoherent LM text and
audio codes on tested Ryzen/Renoir hardware; the same GPU and models produced
coherent text with FP32. Model weights remain Q8/Q4 as selected and inference
stays GPU-accelerated. Status exposes `compute_precision`; it is included in the
profile fingerprint so older qualification results cannot certify this setting.

Vulkan synthesis requests the same DCW sampler correction (`double`, 0.05/0.02)
that ACE-Step 1.5 enables by default for turbo models. acestep.cpp leaves it
off, which produced dull, band-limited output (most energy below ~700 Hz) for
soft prompts.

Vulkan starts with Q8 2B Turbo (Q4 below 6 GiB usable memory), selecting XL Turbo
at 20 GiB. The local LM is omitted below 8 GiB, uses 0.6B from 8 GiB and 1.7B
from 12 GiB. The conservative retry uses Q4 2B without LM. Duration limits are
120/240/600 seconds at usable budgets below 12/from 12/from 20 GiB; conservative
mode is capped at 120. The actual native compute and installation audio tests
must pass. Saved profiles show the effective backend and selected GGUF models.

## Generation

Agent `generate_music`, Noisemaker and Game Maker share the provider path, media
registry and daily quantity limit. Local music has zero provider cost and is
exempt from the cloud music budget. Noisemaker's optional cover generation
continues to use the separately configured image provider.

Noisemaker starts new Flash songs at 30 seconds. Set the duration in Simple
or Custom mode. On slower integrated GPUs, try 10 seconds first. ACE-Step
and API requests without a duration default to 120 seconds. The active profile
limits duration to at most 600 seconds. BPM is 30–300. Vocal language accepts codes such as `de`, `en`
and `ja`. An omitted seed is random; zero is a valid deterministic seed. Without
a local language model, provide lyrics or select instrumental. Local mode never
silently invokes the chat/cloud LLM to write lyrics; Noisemaker's AI helper
buttons use the chat LLM only when you click them. On the Vulkan runtime,
trailing silence of at least 1.5 seconds is trimmed without re-encoding (keeping
0.5 seconds), so a track can be shorter than the requested duration, never longer.

One request owns the worker at a time; others receive `acestep_busy`. The native
API is polled every two seconds. Noisemaker shows the requested song length
and the inference time limit (30 minutes by default). Setup, GPU admission,
stopping the worker and optional cover generation can add time. Use **Cancel**
to interrupt the current local request. Cancellation or an inference timeout
stops the dedicated container during generation. After a timeout, shorten
the song before trying again. Noisemaker sends one ID per click. The server
prevents duplicate work while the job runs and for one hour after it ends,
until a server restart. If a browser or proxy repeats the same request after
success, the same session receives the existing song. If a connection drops,
refresh the library before clicking Create again. Changing the profile waits for a running generation;
disabling or explicitly stopping cancels it.

## Storage and access

- Runtime: `aurago-acestep`, with temporary owned probe/rollback containers.
- Volumes: `aurago_acestep_models`, `aurago_acestep_cache`.
- Runtime API: loopback port 18083 for native AuraGo, otherwise private
  `aurago-app` Docker networking on port 8001. The container has no Docker socket.
- The independent `acestep_runtime_key` lives in the encrypted Vault. It is never
  returned to browsers or agents. Generic agent Docker access to these resources
  and Python secret export are blocked.
- Successful MP3 files move atomically into `data/audio` and enter the existing
  media registry once. Audio redirects and foreign file/download paths fail closed.
- Model files use pinned revisions, sizes and SHA-256 hashes. Incomplete files
  remain `.part`; complete cached models work without network access.

Admin routes use `/api/music-generation/local/status` (GET), `/probe` (POST),
and `/action` (POST with `start`, `stop` or `recheck`). Mutations obey the normal
admin, CSRF and Docker write gates. Noisemaker only uses Desktop endpoints.
Hardware Probe checks devices without loading models or running an audio sample;
it preserves a manually stopped runtime. Disable local music and wait for it to
stop before switching Docker to read-only or disabling Docker access.

## Building and qualifying releases

`internal/acestep/release.json` pins upstream commit
`ca1e85fe9430179831e6bc6be790c332190a3866`, model revisions and file checksums.
`python scripts/generate-acestep-manifest.py --write` refreshes model metadata;
review the resulting pins before publishing. The default invocation checks them.

The `ACE-Step runtime images` workflow builds CPU, CUDA/cu128, ROCm/7.1 and XPU
for Linux/amd64, runs the offline adapter contract tests, and publishes signed
images with provenance and SBOMs. Download its `acestep-release-manifest`
artifact, verify anonymous access to every digest, and copy its content into the
embedded release manifest before packaging AuraGo. An absent digest blocks setup;
there is no unpinned-image or local-build fallback. The Docker proxy retains
`BUILD=0`.

The same workflow also builds `runtime/Dockerfile.vulkan`; dispatch with
`backend=vulkan` to publish only the additional image and preserve the other
four digests. `python scripts/generate-acestep-manifest.py --write --vulkan`
refreshes only ACE-Step GGUF metadata. Update the independent `flash` pins
and the `AUDIOCPP` commit in the Vulkan Dockerfile together. The manifest
check verifies the fixed model filename, repository, revision and source pin.
The native source and GGML revision are pinned
separately from the original Python upstream. Vulkan uses the same managed
job/poll/audio contract through its adapter; native API access is never exposed
to AuraGo browsers or agents. Model files remain in the shared model volume's
`vulkan` subdirectory when switching backends.

Run focused Go tests for ACE-Step, provider switching, Noisemaker and Docker
protection. Set `AURAGO_RUN_BROWSER_SMOKE=1` for `go test ./ui -run TestLocalMusic`.
Run `node scripts/build-ui-bundles.js --check`. Package the versioned web assets
and matching binary using the normal assetpack workflow.

An image build is not hardware acceptance. Each release still needs actual
instrumental/vocal generation, seed-zero, timeout and cancellation checks on
NVIDIA, AMD, Intel and Windows/NVIDIA. Record driver, selected profile, image
digest and model fingerprint for those checks. Never report GPU acceptance from
the CPU or mocked profile tests. MP3 decoding, duration and volume alone do not
establish musical quality. Check LM text coherence and listen to actual
instrumental and vocal samples before accepting that quality.

Upstream references: [API](https://github.com/ace-step/ACE-Step-1.5/blob/ca1e85fe9430179831e6bc6be790c332190a3866/docs/en/API.md),
[GPU profiles](https://github.com/ace-step/ACE-Step-1.5/blob/ca1e85fe9430179831e6bc6be790c332190a3866/docs/en/GPU_COMPATIBILITY.md),
[Docker Desktop GPU support](https://docs.docker.com/desktop/features/gpu/).
