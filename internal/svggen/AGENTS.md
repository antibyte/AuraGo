# SVG Generator

## Purpose

Convert a PNG or JPEG into a locally generated, editable SVG using the pinned
Unlimited-SVG Q4 model and its matching 2048-pixel projector.

## Ownership

This package owns image preparation, model asset pins, GPU admission, the
completion protocol, static SVG validation and single-conversion state. The
Desktop routes and configuration gates belong to the server. llama.cpp process
supervision and prepared-runtime receipts belong to the shared llama.cpp package.

## Local Contracts

- PNG and JPEG are bounded to 16 MiB and 24 megapixels. Correct JPEG orientation,
  flatten transparency onto white and pad to a single 2048-square view on gray.
  Crop the resulting SVG viewBox to the unpadded image area.
- The server starts setup when SVG Generator is enabled and writable. Select and
  probe a compatible GPU runtime before fetching the two fixed model files.
  Verify their hashes before inference. Image and output bytes belong to the request.
- Setup status reports the phase, backend, current asset, transferred bytes,
  failure code and scheduled retry. Mark setup ready after the GPU and model
  have been verified. Keep raw process and download errors out of the status API.
  Distinguish insufficient total VRAM from insufficient free VRAM. When no
  backend is immediately usable, report `waiting_for_vram` and recheck a
  compatible busy GPU over 30 seconds. Keep verified assets eligible for
  conversion on temporary memory pressure. Other final probe or allocation
  failures invalidate readiness. Invoke managed admission only after image
  and model verification. Release its reservation after child exit on all paths.
- CUDA precedes Vulkan when both have usable memory. Vulkan admission excludes
  shared system memory. `LocalAMDDevice` also provides physical memory for the
  server's Flash admission only when a single local render node matches the
  worker's PCI slot. On Linux, a single identifiable RADV device with UMA
  can use the reserved VRAM reported by its AMD render node. Cap its total and
  free memory by the kernel's VRAM total and current usage. Admit one job per server.
  A verified GPU backend must host all decoder layers and the vision projector.
  Request termination on completion or cancellation. Wait up to ten seconds in
  the conversion call and keep the slot busy until the child is reaped.
- Use the runtime's media marker, fixed prompt and streamed completion.
  Choose the 16K, 24K or 32K context by free VRAM. Retry an allocation
  failure once at 16K only before output and after the larger child exits.
- Validate both previews and exports through the passive SVG allowlist,
  viewport crop and local reference checks. Limit drafts to 256 KiB and
  throttle updates to one per 400 ms. Only previews may close unfinished
  groups and show base shapes and gradients when filters or patterns are
  unsupported. Require a terminal completion and full SVG validation for
  export. Reject active or external content and return a stable error code.
- A local `use` may reference a shape or group directly under root `defs`.
  Charge each expansion against byte and element limits. Disallow chained
  reuse and references inside gradients and clips. Keep the first occurrence
  of an ID across elements and reject duplicate attributes on one element.

## Work Guidance

Keep model, source and binary receipts distinct. Version the Q4 pair together.
The maintained deployment matrix and operator instructions live in
[SVG Generator](../../documentation/svg-generator.md).

## Verification

Run the SVG package and Desktop route tests. `TestSVGDeviceAdmissionUsesAMDReservedVRAM`
covers available and occupied AMD reservations and ambiguous device matches.
`TestSVGConversionVRAMFailureReopensSetup` verifies that a conversion memory
failure revokes readiness and can be retried.
`TestSVGWaitForVRAM`, `TestSVGGenerationLimits` and `TestSVGPreviewUpdates`
cover delayed recovery, context fallback and progressive drawing.
Verify `TestSafeSVGLocalUse`, `TestSafeSVGRepeatedIDs` and
`TestSVGPreviewOmitsUnsupportedEffects` for the preview and export boundaries.
The opt-in GPU smoke uses `AURAGO_SVG_SMOKE_DATA` with the prepared runtime and
model pair. A software fixture cannot qualify GPU memory on a 5 GB card.
`TestBenchmarkSVGMagicGPUFlags` (`AURAGO_SVG_SMOKE_DATA` + `AURAGO_SVG_BENCH_FLAGS=1`)
times supported `llama-server` flag variants against the baseline output.

## Child DOX Index

None.
