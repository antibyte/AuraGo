# Layerling adapter build

Upstream: https://github.com/henmedia/layerling, AGPL-3.0-only, version 1.214.0,
commit `5a57d95586713fd0e17c9b8b2cc8525453d95a8d` (tag `v1.214.0`).

Download https://codeload.github.com/henmedia/layerling/zip/5a57d95586713fd0e17c9b8b2cc8525453d95a8d
as `disposable/_layerling/upstream-1.214.0.zip`. SHA-256:
`ac415cc30e7101f50f51e3ed7ffa550ea4986967bf52e1895b6e5f9349fd7c55`.
Extract there, run `npm ci --ignore-scripts` in the extracted source, then from AuraGo run
`node scripts/build-layerling-vendor.mjs`. Use exactly Node 24.21.0.
`node scripts/build-layerling-vendor.mjs --check` verifies the shipped files.

The build applies checked source patches for the fixed URL prefix, substitutes
the Desktop entry page, connects the existing CAD dispatcher to the document
MessageChannel, directs exports to Desktop storage and disables the upstream
service worker. The upstream lockfile and CAD implementation are retained.
`operations.json` keeps the existing AuraGo agent operation set explicit;
upstream browser launch, font-download and drawing-export operations are not
automatically granted by a dependency update. Parameter schemas are regenerated
for the supported operations and checked against their training fixtures.

Patches are checked replacements in `build-layerling-vendor.mjs`: fixed
`basePath`, deterministic build ID, two build workers, the standalone entry
page and bridge, local font/guide/OCCT URLs, suppressed service worker and HTTP
MCP effect, Desktop import/export callbacks, mesh export completion (returned
where upstream still fires it, otherwise the awaited STL/3MF/OBJ path),
scoped static guide links, independent footer project links and GitHub release
notes. The local archive remains the corresponding source. The build also
runs `scripts/layerling/export.mjs` from the patched upstream tree. It rebuilds
the guide pages, search indexes, release notes and typefaces from the original sources and
copies both Zen Maru Gothic and Resource Han Rounded OFL-1.1 notices next to
the generated faces. The source archive omits these reproducible guide, release note and
outline outputs to stay below the per-file Git hosting limit. The upstream worker verifier checks the fixed prefix. No runtime
dependency is loaded from a CDN. OCCT's Emscripten binding requires JavaScript
`Function` constructors; `unsafe-eval` is restricted to this verified app's CSP.

After building, run `node scripts/test-layerling-vendor.mjs` and the `--check`
command above. The manifest hashes every output and the adapter build inputs.
The server streams `source-1.bin` and `source-2.bin` in order as one `source.zip`.
Each part is below 100 MiB. The vendor manifest also pins the combined length and SHA-256.
The archive contains the complete modified upstream source, lockfile, license,
adapter/build script and standalone build instructions. Archive timestamps are
fixed. Runtime browser tests are `TestLayerlingDesktopBrowser` with
`AURAGO_RUN_BROWSER_SMOKE=1`; the integration also has broker, file and permission
tests. The original upstream unit tests run with `npm test` in the source tree.
Their OCCT and theme URL expectations are patched to the fixed AuraGo prefix;
all geometry assertions remain unchanged. Adapter source uses canonical LF
bytes for hashing and the archive, independent of Git's Windows line endings.
The browser package omits upstream's optional `store.php` and public-site sitemap;
their source remains in the corresponding-source archive.
