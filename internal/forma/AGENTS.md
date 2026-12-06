# Forma engine and library

## Purpose

Run Forma-Pipe locally, report studio diagnostics and geometry, and retain
successful models for later use.

## Ownership

This package owns the pinned Forma WASM, confined wazero execution, validated
geometry and artifacts, and SQLite revision storage. The server owns feature
grants, scope identity, HTTP/job lifetime and artifact delivery. Game Maker and
Storymaker own their project copies. See [Third-party notices](../../licences/THIRD_PARTY_NOTICES.md#forma)
for the source pin and distribution terms.

## Local Contracts

- Every request gets fresh WASM memory from shared compiled code. No host
  imports, WASI, filesystem, network, environment or shell. Forma-Pipe runs
  strict manifold checks. Two concurrent calls, 128 MiB of linear memory per
  call and a 12-second deadline bound execution.
- Limit source to 64 KiB, a scene to 64 named parts and 250,000 triangles, GLB
  and print exports to 16 MiB, and PNG to 2 MiB. Local temporary parts stay
  outside the export. Report real Forma diagnostics and craftsmanship lint.
- Exports and previews cover the whole named scene. GLB is self-contained in
  metres with +Y up, and the reported bounds and triangle count match that
  GLB. 3MF declares the source unit and STL preserves raw model-unit values.
  `MillimeterSTL` scales only binary STL vertex coordinates for Layerling
  using the selected revision's inspected unit. `Layerling3MF` adds millimetre
  build transforms and the GLB base color of each named part to a separate
  copy of the native 3MF. Apply one fit factor to the whole assembly and
  retain its indexed meshes. .forma exports the UTF-8 input script.
- The library takes a trusted owner scope from its caller. A save accepts a
  successful build of the exact source. The SQLite schema stores SHA-256
  checksums for source, inspection, GLB and PNG. Read artifacts through their
  checked API. PNG-only reads verify the image without loading the GLB.
- Save, rename, delete and restore use a compare-and-swap revision. All rows
  for a write change in one transaction. Rename and restore append immutable
  version records using a previously verified build. Deletion removes the
  model and its history together. A model holds up to 1,000 revisions.

## Work Guidance

Use `scripts/build-forma.py` to import the checksum-pinned npm artifact. Preserve
the upstream source/release pin and licences. Normal Go builds use the embedded
gzip and require no npm, Rust or external engine.

## Verification

- `python scripts/build-forma.py --check`
- `go test ./internal/forma` runs the real scene/print exports, diagnostics,
  cancellation and isolation, persistence, conflicting saves, rollback,
  restore, checksum and delete checks.

## Child DOX Index

None.
