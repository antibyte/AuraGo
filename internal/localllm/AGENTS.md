# Managed local models

## Purpose

Local model lifecycle, routing, attestation, and qualification.

## Ownership

`internal/localllm` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

- Local chat preparation accepts a JSON object up to 4 MiB. Invalid/oversized requests close their bodies and return value-free, non-retryable `llm.LLMError` errors; they never count as runtime failures or trigger failover. Caller cancellation remains cancellation. Actual runtime unavailability retains immediate failover.

### Managed Local Model Contract
- Bound fresh and resumed writes to the remaining manifest size independently of HTTP length. Probe at most one extra byte, discard oversized partials and retain interrupted downloads for verified resume.
- `spark` selects experimental AuraGo-Spark Q4_K_M with a fixed 64K context, Thinking on, one slot, and no speculative decoding or KVFlash. Config and Setup state at least 6 GB VRAM. Pin its Spark-capable hybrid engine independently; do not reuse Ling images or templates. Public CUDA/SYCL/Vulkan runtime digests are pinned and require explicit experimental selection. WSL CPU startup, tool rounds, streaming and cache reuse passed; filled-64K answer quality and native GPU acceptance remain unverified.
- `local_llm.model_family` defaults to `qwen`; `ling` selects AuraGo-Ling Q4_K_L with MTP off and the full 16K context. Ling 32K requires separate qualification. Keep the reserved provider ID `aurago-qwen-local`; resolve display name and API model alias from the selected family.
- Reuse the single local-model manager and its Vault credential, isolated container, resumable hash-verified downloads and routing gates. Family/engine changes invalidate attestation and prompt caches but preserve downloaded models.
- Qwen runtime pins remain independent. Ling pins hybrid engine `f37a34cd4e502284ca297e141a6c4013bd151b18`; CUDA uses 2048/64 phase batches and Q8 KV, while SYCL/Vulkan use conservative F16 profiles. Apply SM75 tuning only to compute capability 7.5. Disable KVFlash, Thinking, draft decoding and context fitting for Ling.
- Qwen's single-slot runtime uses and attests `--slot-prompt-similarity 0.999999`: only a complete input-prefix match at supported 16K/32K limits reuses the current slot directly. Partial matches compare saved RAM contexts; identical prompts must not trigger unnecessary full-state copies.
- Model publication requires an anonymously verified HF revision/hash/size and digest-pinned images. A backend without native Linux GPU acceptance stays experimental and unavailable to automatic selection; Windows/WSL results never grant that qualification.
- Local prompt reuse starts with the first attested request, including helper requests. Cache qualification runs only in idle time; ordinary misses and latency variance must not permanently disable reuse. Read actual reused tokens from `timings.cache_n` or OpenAI usage, never the native post-generation `tokens_cached` slot size. No system message moves across the history. Qwen merges the leading run into one system message and turns later ones into labelled user notices in place. Ling keeps every system message where it is, and splits `# TURN CONTEXT` off its first one so its template renders stable tools before volatile context. The cache seed prefix is read before normalization and is the same for split and unsplit requests (`TestPromptCacheSplitAndUnsplitShareSeed`). Preserve all trusted instructions and ordered tool results.
- Runtime image pulls run without a total client timeout: the first 2 h are unconditional; after that a pull continues while the Engine reports new per-layer progress and fails with `pull_image_failed` after 15 min without any (never wrapping `context.Canceled`). The 6 h install context and desired-state cancellation still end it. Verify `TestPullImage*Baseline*`, `TestPullImageFailsWhenProgressStallsAfterBaseline` and `TestPullProgressCountsOnlyNewStates`.

## Verification

- Run `go test ./internal/localllm` and the named cross-component checks in the contracts above when those paths change.

## Child DOX Index

None.
