# WasBas compiler and runtime

## Purpose

Compile BASIC projects to validated WebAssembly with a scalar interpreter as the reference for program behavior.

## Ownership

- `compiler` orchestrates checking, lowering, optimization, resume lowering, code generation and validation. `service` adapts results for the server. `cmd/wasbas-dev` owns the local CLI.
- `analysis`, `ir` and `opt` own facts, verifiers and transformation passes. `codegen` selects WebAssembly instructions. `wasm` owns binary encoding, decoding and validation. `interp` executes scalar IR and `rtlib` builds runtime helpers.
- `examples` and `testdata` own the gallery, reference programs and goldens. See `documentation/wasbas.md` for CLI flags, profiles, runtime behavior and benchmarks.

## Local Contracts

- Keep L0 executable before optimization and L1/L2 independently verifiable. Preserve checked errors, evaluation order, UTF-16 semantics, statement locations and Debug/IDE fuel and resume behavior.
- Optimize array traversals only for proven, independent Release loops. Keep scalar tails in bounds and preserve live counters. Use fixed-width SIMD only in function bodies with local vector registers. Keep signatures, storage and the runtime ABI scalar. The server requires an explicit client capability. The CLI can opt out with `--passes default,-simd`.
- Treat offline call profiles as profitability hints for the matching project. Preserve recursion, exception, fuel and caller growth limits. Keep profiling local and opt-in.
- Keep compiler options, the CLI pass table, the server build route, `wasbas-run.js` and documentation consistent. Validate every generated module.

## Work Guidance

- Add differential tests for the optimized path, the disabled path and boundary cases. Inspect changes to printed IR before refreshing selected goldens with `go test ./internal/wasbas/lower -run TestIRGoldens -update`.
- Measure representative Release modules with identical inputs and check their output before reporting timing or size. Record the engine and workload. Keep timing thresholds out of correctness tests.

## Verification

- `go test ./internal/wasbas/... ./cmd/wasbas-dev` and `npm run test:wasbas` cover compiler, interpreter, runtime, gallery and Wasm execution.
- `npm run bench:wasbas -- --go --runs 5` checks benchmark outputs and reports execution times and compiler throughput.
- For browser or service changes run `go test ./internal/server ./ui -run WasBas` with `AURAGO_RUN_BROWSER_SMOKE=1` and Chrome.

## Child DOX Index

No child guides.
