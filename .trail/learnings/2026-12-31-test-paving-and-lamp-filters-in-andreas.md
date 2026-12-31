---
title: Test paving and lamp filters in motion because still frames hide shimmer and duplicated light
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 73, tokens: 94178 }
id: l-3e85b48a
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/gpu-compose.js
  - ui/js/desktop/apps/voxel-territory/gpu-pipelines.js
  - ui/js/desktop/apps/voxel-territory/gpu-targets.js
  - ui/js/desktop/apps/voxel-territory/webgpu.js
  - ui/js/desktop/apps/voxel-territory/gpu-surfaces.js
  - scripts/test-voxel-territory-rendering.mjs
  - internal/agent/agent_loop_tools.go
  - internal/agent/tool_outcome_parity_test.go
  - ui/js/chat/chat-streaming.js
  - ui/js/desktop/chat-renderer.js
---

## Decided
Validate a rendering change along the same slow camera move on both builds. A still frame hid jumps in the paved streets, while side-by-side motion revealed both the mortar pattern and the independent chip noise moving in and out of resolution.
Two independent event paths can show the same model text. A wrapped name and arguments call was correctly hidden in the token stream and stored as internal, yet a full extra assistant bubble survived in live chat. The tool event itself needs the action key that both clients use to distinguish diagnostics from prose.
Keep physical page positions at extraction time, only for the PDF reader that answers the user. A successful read of a two-page synthetic file returned both words in order yet the model could not tell which one came from page two. The tool result in the conversation and the following model request had the same plain pair of newlines. The loss occurred before prompt preparation.

## Tried and ruled out
Softening only the mortar lines barely reduced variation. Broad smoothing faded nearby joints without suppressing the high-frequency grain. Filtering the two existing grain scales across their cell boundaries preserved the voxel pattern. Sparse samples of the bright scene also drew distinct offset copies of lamps, especially against the sky.
Inspecting just the public history or strengthening the token filter would miss this leak. Replaying a multi-line name and arguments wrapper through the two installed chat handlers produced a bubble in both. The same object with the canonical action field produced none in either client.
Splitting the returned string on blank lines also splits paragraphs, and numbering the remaining chunks moves text across blank pages. Adding labels to the shared plain result instead would pollute the search index.

## Watch out
A global measure of frame differences also reacts to intentional motion. Use identical seeds and camera steps, compare unedited crops, and inspect them in motion. Compare GPU timestamps after warm-up separately from full gameplay timing.

In the code: ui/js/desktop/apps/voxel-territory/gpu-surfaces.js (surfaceOf, pavingGrain), gpu-compose.js (highlights, diffuseGlow). Measure the second temporal difference of RGB on the same crop, using alternating old/new/new/old runs for timings.
Only normalize the event. Changing the stored model message changes the next provider request. Check the primary and queued paths independently.

In the code: internal/agent/agent_loop_tools.go toolCallEventJSON, ui/js/chat/chat-streaming.js tool_call and ui/js/desktop/chat-renderer.js extractToolCallNarration. TestToolCallEventIdentifiesWrappedCalls checks both events and the model history.
A label alone must never turn a scan into a successful text extraction. Check a blank page between two pages with text as well as a completely blank document. Keep labels inside the untrusted content and its byte budget.

In the code: internal/pdftext/extract.go ExtractWithPageNumbers, internal/tools/pdf_extractor.go ExecutePDFExtractContext, internal/tools/pdf_extractor_test.go TestExecutePDFExtractPageNumbers.
