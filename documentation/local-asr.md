# Offline speech recognition with Cohere Nano

Open **Speech & telephony → Speech to text** (`/config#whisper`). The optional
engine is off by default. Choose **Install and enable** to confirm the displayed
requirements. AuraGo downloads the model and native libraries, checks their sizes
and SHA-256 digests, then transcribes a short synthetic sample. The previous
speech configuration stays in place if setup fails. After installation, the
recognizer needs no provider key or network connection. The rest of a chat,
including any selected remote LLM, retains its own routing.

## Resources and devices

Plan for at least 600 MB of free disk space, about 2 GB of available system
memory and, for GPU acceleration, about 1 GB of available graphics memory.
Integrated GPUs share system memory. These are planning estimates. The settings
show platform-specific download and installed sizes, including cached archives.
On Windows x64, automatic mode with CPU fallback downloads about 442 MB and
uses about 530 MB on disk. A CPU-only setup downloads about 404 MB.
Allow additional space for upgrades and other applications.

- Windows x64 and Linux x64 use Vulkan, preferring a discrete GPU to a shared
  one. Choose a visible adapter after the first probe if needed. Install a
  working Vulkan driver and expose the GPU to the server or its container.
- Apple silicon uses Metal. Linux arm64 has a CPU package. Other targets
  remain unavailable until their runtime archives are pinned.
- The CPU fallback checkbox allows local CPU use if acceleration fails or
  SVG Magic needs the same GPU. Explicit CPU mode always uses the CPU.
  Automatic thread selection uses at most six threads.
- **Keep model loaded** warms the worker in the background. A zero idle
  timeout keeps the session until shutdown, disablement or memory pressure.
  Clear the checkbox to unload after each job. **Test** uses a local speech
  sample. **Repair and enable** checks and restores the current pinned release.
  **Disable** retains files. **Remove** also removes cached downloads.

## Routing

Activation sets `local_asr.enabled` and selects `whisper.mode: cohere_nano`.
The previous provider entry is preserved. Choose another mode explicitly to
resume using a provider. The existing `local` mode still targets a configured
URL. Disabling a selected Nano engine leaves that route unavailable. It never
silently enables remote or browser speech recognition.

The web and Desktop chat microphones use the server when Nano is selected.
Explicit Speech Lab chat input takes precedence. The shared transcription path
also serves audio tools, messenger voice messages, voicemail, radio and video
transcription. Classic SIP calls can select Nano independently of their LLM
provider. Realtime profiles retain their own routes. Clean and verbatim text
are available with automatic language detection or one of the model's 14
languages. The browser tries to prepare mono PCM WAV locally. This format needs no
converter. Install FFmpeg for compressed files and browsers unable to decode
their recording format. Audio is streamed to the worker
in up to 60-second frames, with a two-hour decoded limit and a ten-minute
request timeout. The existing 100 MiB tool and 50 MiB chat input limits apply.

## GPU coordination

[SVG Magic](svg-generator.md) holds new GPU starts during a conversion. Under
free-memory pressure it asks idle workers on its GPU to release memory and
checks again after each stop. A parked Nano worker serves new requests on the
CPU only when allowed. Otherwise it reports that the GPU is reserved. The last
release warms a previously resident Nano model again, including after an error
or cancellation. Active calls and inference are protected.

[ACE Music](https://acemusic.ai) V1 Flash can request the same reservation
when a single local AMD adapter lacks free physical VRAM. A parked Nano
session waits for both Flash and SVG Magic to release their holds before
warming again. See [local music](ace-step-local.md).

## Sources

The [Q5_K conversion](https://huggingface.co/cstr/cohere-transcribe-2.0-nano-GGUF/tree/e6ea048e799a67d0d41085ccb48d72f34a6aaecb)
uses the Apache-2.0 Nano model. [CrispASR 0.8.59](https://github.com/CrispStrobe/CrispASR/releases/tag/v0.8.59)
is loaded in a private child process. The model and runtime are fetched only by
the admin action. See [third-party notices](../licences/THIRD_PARTY_NOTICES.md).
