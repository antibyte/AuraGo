# Local speech recognition

## Purpose

Run optional Cohere Transcribe 2 Nano Q5_K locally with a pinned CrispASR session.

## Ownership

This package owns the download pins, extracted native files, audio decoding,
private worker protocol and model lifetime. The server owns settings, admin
authorization and GPU admission. Tools own external-data isolation.

## Local Contracts

- Only explicit installation or repair may fetch assets. Verify archive, model
  and flat regular-file pins before use. Never execute archive helpers or links.
  Keep runtime state under the configured data directory in `local_asr/`.
- `--local-asr-worker` runs before normal server startup. Use private pipes,
  filtered environment, bounded mono 16 kHz PCM frames and a supervised child.
  Keep credentials, raw audio, native diagnostics and transcripts out of logs.
- Prefer verified dedicated Vulkan, then integrated Vulkan, or Apple Metal.
  Validate encoder choice and speech output. Respect the CPU permission for
  both fallback and temporary use. Never route a failed local request remotely.
- The manager gate owns one session. Status and holds use a separate mutex.
  SVG Magic and local Flash generation under VRAM pressure may park a matching
  idle session. Only the last release can rewarm
  a previously loaded, still-enabled session. Invalidate stale generations.

## Work Guidance

When replacing a release, update every platform pin and verify the C ABI,
device evidence, license notices and sizing together. `probe.pcm` is synthetic
Flite SLT speech (the quick brown fox sentence), mono signed 16-bit little-endian.

## Verification

Run `go test ./internal/localasr`. For native offline tests set
`AURAGO_NANO_TEST_DIR` to the pinned release archives and `nano.gguf`.
`TestLocalASRLiveAdmin` requires `AURAGO_NANO_ADMIN_SMOKE=1`, internet access,
FFmpeg and Vulkan. It installs and removes a temporary copy.

## Child DOX Index

None.
