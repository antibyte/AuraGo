# Dependency maintenance

AuraGo pins Go 1.27.5 in `go.mod`, container builders, installers and release
scripts. `GOTOOLCHAIN=auto` downloads that compiler when the host has an older Go.
Release scripts select the exact compiler explicitly. The stripped executable
budget is 225 MB (225,000,000 bytes). The recovery payload is capped at 1 MB
within the 13.5 MB first-party resource budget. The compressed Forma runtime (1 MB)
and the WasBas demo gallery (6 MB) have their own budgets.

Forma Studio uses the upstream [Sculta v0.5.1](https://github.com/wrong-nebula/sculta/releases/tag/v0.5.1)
WebAssembly module through wazero v1.12.0. Refresh the pinned module, byte count,
digest, source and license records together. The importer uses Python’s standard XZ encoder with a 4 MiB dictionary to keep the optimized npm module offline within the 20.5 MB total budget. See the [notices](../licences/THIRD_PARTY_NOTICES.md#forma). Run the real engine tests and the
Game Maker export smoke after a version change. See [Forma Studio](forma-studio.md).

The managed gog helper also uses Go 1.27.5. `go run ./scripts/build-gog.go` checks
all six packages against `internal/gog/build/artifacts.json` without changing
those pins. After a reviewed source/compiler update, run it with `-write-manifest`,
verify identical Windows/Linux output and commit the generated manifest before
building a release. Fresh upstream checkouts use `core.autocrlf=false`; for an old
converted cache, choose a fresh directory with `-source`.

The model/provider catalog embeds deterministic gzip copies of its JSON sources.
`go run scripts/sync_ohmypi_catalog.go --write` regenerates both forms; `--check`
checks both. Catalog tests verify byte equality after decompression, preserving
all models and provider metadata without embedding the large plain JSON files.

The root and browser-sidecar npm lockfiles and
`tools/aurago-tui/Cargo.lock` are authoritative reproducible dependency inputs.
The Virtual Computers guest has its own `guest_workspace_agent/module.txt` and
`sum.txt`; these become its standalone `go.mod` and `go.sum` on the build host.
Use stable upstream releases; a larger version is not sufficient when it breaks
the consuming library or reintroduces a vulnerability.

## Compatibility bounds

Synth Studio pins `@strudel/web` 1.4.0. `scripts/build-strudel-vendor.mjs`
bundles the actual locked dependencies with esbuild and emits the runtime,
full package/integration sources, licenses and SHA-256 manifest under
`ui/js/vendor/strudel/`. Run its `--check` after updates. The evaluator disables
shared-worker synchronization and external sample/network access; its browser
test checks actual Web Audio output under the production sandbox CSP.

PDF text extraction uses the source-pinned BSD-3-Clause ledongthuc/pdf revision
`6c8c28e0e8a0` in `internal/pdftext/parser`, shared by the indexer, PDF tool and
export verification. Local changes add context/deadline checks, checked xref,
predictor and CMap allocations, stream/aggregate/text limits, cycle checks and
terminal error propagation. Decode budgets count each filter stage once before
predictors and recheck shared allowances after nested reads. Keep these guards
when refreshing upstream; run
`go test ./internal/pdftext/...` and the consumer PDF/export regressions.
The original copyright and license are retained in `parser/LICENSE` and the
redistribution text `licences/texts/ledongthuc-pdf-BSD-3-Clause.txt`.

FindIt and CYD icon authoring pin Pillow 13.0.0 in their respective
`assets/*/requirements.txt` files. Keep both pins aligned and run
`scripts/export-findit-assets.py --check`, `scripts/export-cyd-icons.py --check`
and `scripts/test_export_cyd_icons.py` in that environment before changing them.
Pillow is an authoring dependency, not part of the Go runtime.

The CommandCode image installs `command-code` as an updatable range
(`^1.93.0`), never as a fixed version, and lets npm resolve
`@opentelemetry/semantic-conventions` itself. Up to command-code 1.88.0 the
CLI default-imports that package; from 1.44.0 its import entry is native ESM
with named exports only, so those CLI releases abort on start with "does not
provide an export named 'default'". From 1.89.0 the CLI imports the named
exports instead and works with every 1.x of that package, so the floor in
`internal/desktopstore/commandcode_assets/Dockerfile` keeps a resolution below
that switch out while npm installs the newest matching 1.x. The image build
runs `command-code --version` as the unprivileged user and fails on a broken
resolution.

The Store probes the CLI in the image before it installs it, by running
`command-code --version` in a throwaway container. A published image whose
dependency tree cannot start the CLI is rebuilt from the bundled Dockerfile
instead of being installed, and an image that still cannot start the CLI
fails the install with a clear error. This keeps the Store working while the
published `:latest` tag is only refreshed on release tags.

Every Store install and update then layers the newest command-code release on
the chosen image (`npm install -g command-code@latest` with a fresh cache key
per run, followed by the same start gate), so the app gets the newest CLI even
when the published image is older. When the refresh fails (offline host, npm
outage, a release that does not start), the classic builder leaves the tag on
the working image and the install goes on with that image's CLI.

The image user owns `/usr/local/lib/node_modules` and the `command-code`
package directory, so the CLI's own background updater can replace itself in
the container between Store updates, and `npm install -g command-code@latest`
works without sudo. Each install resolves `@opentelemetry/semantic-conventions`
in the range the CLI declares, and every CLI from 1.89.0 on starts with every
1.x of that package. A manual downgrade below 1.89.0 brings the default import
back and has to be paired with `@opentelemetry/semantic-conventions@1.43.0`.
Container-local updates end with the next Store update, which installs the
newest release again.

The root lockfile resolves `deepmerge` 4.3.1 through
`@rollup/plugin-node-resolve` 16.1.0. Keep it confined to trusted build inputs
and recheck the resolved dependency tree with each vendor update.

`golang.org/x/net` must be at least v0.62.0: its HTML parser and renderer fix
GO-2026-6860 and GO-2026-6866, reachable through Office and mail sanitization.

Shared QR codes pin `github.com/makiuchi-d/gozxing` v0.1.1 (MIT plus upstream ZXing Apache-2.0) and `github.com/go-text/typesetting` v0.3.5 (Unlicense OR BSD-3-Clause; HarfBuzz translation MIT). Both run with CGO disabled. Keep payload/geometry, exact final-byte decoding and independent Chromium/jsQR acceptance when updating either dependency. `jsqr` 1.4.0 (Apache-2.0) is a test-only npm pin, not a production decoder. Caption fallback fonts are pinned by URL, revision, byte length and SHA-256 in `ui/fonts/qr/manifest.json`, retain their OFL texts, and ship through verified web assets. See [qr-code.md](qr-code.md).

A new or upgraded Go module linked into `cmd/aurago` needs a reviewed row in `licences/linked-go-modules.tsv`; the release builders run `TestLinkedGoModulesHaveGPL3CompatibleLicenses` first and stop on a GPL-3.0-incompatible licence.

The root `go.mod` replaces `github.com/hirochachacha/go-smb2/v2` with the local
directory `./third_party/go-smb2`. That directory holds a patched copy of the
upstream module and keeps its BSD-2-Clause licence; its `AURAGO_PATCHES.md`
names the upstream revision the copy was taken from and the applied change. The
linked-module licence table records the same arrangement:
`licences/linked-go-modules.tsv` states that AuraGo ships a patched local copy in
`third_party/go-smb2` and points to `AURAGO_PATCHES.md` there.

Owner WebAuthn verification pins `github.com/go-webauthn/webauthn` v0.18.2
(BSD-3-Clause). It supports the pinned Go compiler and CGO-free builds; protocol
verification stays in that library. Its server/client contract and focused
checks are documented in [webauthn.md](webauthn.md). Recheck advisories when
updating the library and retain complete credential records across upgrades.

Newspaper PDF download and Telegram share Noto Sans SC 2.004 regular/bold
fallback fonts in the verified external resource set (SIL OFL 1.1). They remain
outside the executable's embed budget. See
[`internal/newspaper/fonts/README.md`](../internal/newspaper/fonts/README.md)
for the pinned source, hashes, fontTools 4.62.1 regeneration commands and checks.

WasBas pins `@dimforge/rapier2d-compat` and `@dimforge/rapier3d-compat` 0.21.0
(Apache-2.0) separately. Each classic bundle embeds its own WASM bytes for the
sandbox and offline player. Rebuild and verify with `npm run build:wasbas-vendor`
and `npm run check:wasbas-vendor`. Exercise both actual solvers with
`node scripts/wasbas/test-physics.mjs`.

AuraGolf pins `@dimforge/rapier3d-compat` 0.21.0 (Apache-2.0) alongside the
existing Three.js 0.188.0 (MIT). Its isolated bundle includes the physics WASM;
the Desktop CSP's existing `wasm-unsafe-eval` is sufficient. Build with
`npm run build:minigolf`, verify with `node scripts/build-minigolf.mjs --check`
and `node scripts/build-minigolf-audio.mjs --check`, then run `npm run test:minigolf`.
AuraGolf's sound effects and four of its seven music loops are CC0 recordings listed in the
[audio sources](../assets/minigolf/audio/README.md); ambience, interface sounds and
reverb are synthesized locally. The other three loops (volcano, frost and mars world) are masters
generated locally with YuE2 Studio whose licence is unverified, so they must not ship in a
public or commercial release until the terms are clarified. No SoundFont or runtime CDN is introduced.
Rebuilding the sound pack with `node scripts/build-minigolf-audio.mjs --write --sources <folder>`
needs ffmpeg 8 or newer built with libvorbis (including `ffprobe`) and bsdtar, or the
Windows `tar.exe` for the `.zip` and `.7z` archives. `--check` needs only Node.js.
See [AuraGolf](minigolf.md).

Three.js r188 removed the WebGL GTAO pass. Aura Drift uses the r187 add-on
from the `three-gtao` npm alias with the shared r188 module inside its bundle.

Aura Drift's 3D view pins three.js 0.188.0 (MIT) as the IIFE bundle
`ui/js/vendor/aura-drift/three-runtime.js`, built by `node scripts/build-aura-drift-vendor.mjs`
(`npm run build:aura-drift`); its licence and hash sit beside it in `ui/js/vendor/aura-drift/`.
The 12 GLB models in `ui/3d/aura-drift/v1` (about 8.1 MiB) are generated by Blender from the
repository's own kit (`assets/aura-drift/`) and ship no third-party content. The eight car models in
`ui/3d/aura-drift/cars-v2` (about 10.9 MiB) are image-to-3D meshes from Tripo Studio, made from
ElevenLabs concept images. They are not MIT and carry no open-source licence: `cars-v2/NOTICE.txt`
states the terms, and the terms of the generating accounts must be checked before the models are
distributed outside the repository. The photographic surface sets, facade sheets and plant atlases in
`ui/3d/aura-drift/surfaces-v1` are ElevenLabs image-generation output (gpt-image-2.5) processed with
numpy and Pillow; they are not MIT either, and `surfaces-v1/NOTICE.txt` states the terms. The sound pack in `ui/3d/aura-drift/audio/`
is generated by the repository's own synthesis scripts, except 17 sound groups that are trimmed CC0
recordings from OpenGameArt and BigSoundBank (authors named in the licence file); they are listed
in `ui/3d/aura-drift/audio/LICENSE.txt` and pinned by URL, size and SHA-256 in
`assets/aura-drift/audio/sources.json`. Only the build reads the downloads
(`node scripts/build-aura-drift-audio.mjs --write --sources <folder>`, ffmpeg 8 or newer with libvorbis and
bsdtar or the Windows `tar.exe`); `--check` needs only Node.js. A further CC0 recording
needs a hash-pinned source with `license: "CC0-1.0"`, as described in
[`assets/aura-drift/audio/README.md`](../assets/aura-drift/audio/README.md). See
[Aura Drift](aura-drift.md).

StarTrader adds no vendor file and no runtime dependency. Its 3D view uses the same three.js bundle
`ui/js/vendor/aura-drift/three-runtime.js` (the `window.AuraDriftThree` runtime, 0.188.0), and its music uses the same
vendored Strudel engine `ui/js/vendor/strudel/` that Synth Studio uses, in its own sandboxed frame
(`/api/desktop/startrader/strudel`). Its ship and station models and its pictures are shipped files under
`ui/3d/startrader/v1/` and `ui/img/startrader/`. The authoring tools are not dependencies of the running game: Blender 5.2
LTS with an OpenVDB module (the model scripts), Python 3.13 with numpy, Pillow, OpenCV and SciPy (the picture and pack
scripts), the VARCO 3D image-to-3D service (the ship and station models) and the Codex CLI (the painted design sheets and
the generated images). See [StarTrader](startrader.md) and `assets/startrader/AGENTS.md`.

| Dependency | Supported version | Reason to retain the bound |
| --- | --- | --- |
| go-imap / go-message | go-imap 1.2.1; go-message 0.18.2 | Mailer uses the v1 IMAP client API with UIDVALIDITY and `BODY.PEEK`, plus the MIME parser and charset readers. A v2 migration must retain the protocol fixtures, unread-state behavior, cancellation, and MIME size bounds. |
| CYD builder PlatformIO / Starlette | PlatformIO 6.2.0; Starlette >=1.3.1,<2 (hash-pinned lock); SCons 4.11.1 | PlatformIO 6.1.19 restricts Starlette below 0.53, excluding the fixes for GHSA-82w8-qh3p-5jfq, GHSA-jp82-jpqv-5vv3, GHSA-wqp7-x3pw-xc5r, GHSA-x746-7m8f-x49c and GHSA-86qp-5c8j-p5mr. PlatformIO 6.2 also requires the matching SCons update. Rebuild the builder and run its offline self-test before publishing an image. |
| CYD builder setuptools | >=84.1.0 (hash-pinned lock) | Replaces Python 3.11's vulnerable venv seed and fixes GHSA-xmj3-9gf7-h52w. Audit the installed Python environment as well as the requirements file. |
| CYD builder certifi | >=2026.10.19 (hash-pinned lock) | Removes compromised emSign trust roots (GHSA-6q48-6c7w-9gw2). Preserve this floor when refreshing PlatformIO's transitive dependencies. |
| @napi-rs/canvas | 1.2.1 development pin | PDF.js declares an optional dependency and emf-converter an optional peer. Pin their shared package so npm 11.6 and 11.19 both retain it and its platform packages during clean installs. |
| markdown-it | 15.2.1 exact pin | Fixes quadratic parsing in multiline link references and inline HTML (GHSA-gfr2-rv44-r23c, GHSA-vfgh-jcmw-g37q). Rebuild the browser vendor and chat bundles together. |
| cloudflared | 2026.12.2; Docker manifest digest and Linux amd64/arm64 SHA-256 pins | Reviewed release metadata in `internal/tools/cloudflare_install.go` and `cloudflare_tunnel.go`; no moving latest URL or checksum sidecar. Run Cloudflare/HomepageQuick tests when refreshing. See [Cloudflare Tunnel](cloudflare-tunnel.md). |
| RustFS | 1.0.7; multi-architecture image digest in `internal/rustfs/types.go` | Optional managed S3 server. Qualify native IAM privilege denials, S3 operations, revocation and retained-volume lifecycle against each new pin. See [Managed RustFS](rustfs.md). |
| Gotenberg | Docker 8.40.0, multi-architecture digest in Compose and `internal/tools/gotenberg_lifecycle.go`; external instances >=8.38.0 and <9 | Every conversion requires private `/debug` proof of the four private-IP filters and absence of bypasses. Keep both managed profiles aligned and run isolated Docker acceptance on upgrades. See [Document Creator](document-creator.md). |
| gRPC Go | 1.86.0 | Keep the fix for GO-2026-6443 when updating Tailscale. |
| Excelize | 2.11.1 | Stable security release; rerun Office preservation, package roundtrip and workbook-allocation checks on upgrades. |
| pdfcpu and Maroto | 0.16.4 and 2.4.4 | Keep the context-aware PDF file APIs and test merging, splitting, optimization and encrypted files together. |
| Browser sidecar | CloakBrowser 0.8.1 and Playwright Core 1.65.2 | Keep the browser image and Playwright at the same version. CloakBrowser requires Playwright below 1.66. |
| whatwg-url | nlnwa 0.6.2 | Later releases use a different module path. Upgrade with the importing library. |
| fetchup | 0.2.4 | Rod 0.116.2 still needs its older browser-download API. |
| ysmood/got and gop | 0.41.0 and 0.2.0 | Rod 0.116.2 imports `got/lib/lcs`, which newer got releases remove. |
| gobwas/glob | 0.2.3 | Colly 2.3.0 uses the `Glob` API removed in 1.0. |
| gVisor | Tailscale 1.106.8's November 2026 generated Go revision | Upstream main contains Bazel/template packages that do not build as a Go module. |
| Pion media family | ICE 4.4.1, WebRTC 4.2.19, TURN 5.0.13, SRTP 3.0.15, DTLS 3.1.16 | Diago 0.42.2 passes STUN v3 URLs to ICE. Keep that API until the caller supports v4. Retain the DTLS fixes through GO-2026-7069. |
| KaTeX | 0.19.1 override | micromark-extension-math (Notes) still requests the vulnerable 0.16 line. Share the fixed version already used by Milkdown and rebuild the Notes vendor. |
| lodash-es | 4.18.1 override | Mermaid's Chevrotain dependency otherwise selects a vulnerable older pin. |
| argon2id | 1.0.1 exact pin | Desktop Tresor ships its local JS/WASM with the upstream license; cryptographic vector and vendor drift checks gate changes. |
| ulikunitz/xz | ≥ 0.5.15 | Local Wikipedia decompresses xz clusters from downloaded ZIM files; earlier releases leak memory on corrupted multi-stream LZMA input (GO-2025-3922, CVE-2025-58058). |
| blevesearch/snowballstem | 0.9.0 exact pin | Local Wikipedia must stem query words exactly like the Xapian index inside a downloaded ZIM file; its output was verified against Xapian 1.4 on the Snowball vocabularies of ten languages. Re-run the stemmer parity tests before bumping it. |

### External training environment

Python training environments, both uv locks, and their outstanding Datasets/fsspec
advisories live in [antibyte/agotrain](https://github.com/antibyte/agotrain).
See its `SECURITY.md` for compatibility blockers and `aurago-revision` for the
canonical exporter source. Moving the environment does not fix its vulnerabilities.
[Training integration](training.md) documents the pinned cross-repository checks.

Managed ACE-Step, sanoTTS, RTL-SDR and other service/model releases retain their
qualified image, native-library and model hashes. Updating these is a separate
release operation with the owning `AGENTS.md` checks and actual hardware/media
qualification; editing a Docker build input does not update a published image.
ACE-Step still exports its upstream frozen Python lock and uses matched hardware
wheels. Its build-time uv is 0.13.1. Supertonic remains on upstream 1.3.1.
The Ansible sidecar pins 15.1.0 and gives its unprivileged user a writable home.
The CYD builder is 1.0.4; its refreshed hash lock includes Starlette 1.11.2,
setuptools 84.2.1 and certifi 2026.11.20. All nine offline board builds and both library-gating cases
must pass before publishing this image. Hardware-qualified firmware libraries
and board toolchains remain a coherent pinned set.

The sanoTTS Python wheel remains the qualified 0.6.0 source revision. PyPI still
publishes 0.5.0; upstream development 0.7.0 changes voice support and the root
licensing scope and is not a drop-in released wheel. RuView retains its existing
runtime/firmware release set; its separately tagged harness release does not
qualify a replacement sensing runtime. Native ONNX/llama.cpp and Decisions pins
likewise require the owning runtime's device and model checks, not just a newer
upstream tag.

## Browser resources

Browser Linux pins unkernel `v0.3.0-261130-3ef745b` (ABI 4) in
`scripts/unkernel/pin.json`. Moving to ABI 7 requires porting the local guest
patches and rechecking the base path, network policy and guest preview before
replacing the verified files. See `internal/unkernel/AGENTS.md`.

NASSCAD 4.7.0 uses [commit `c1f3c69f`](https://github.com/Nx-Nass/NassCAD/commit/c1f3c69f14c17269d3dc387400f13dd57a84fc13)
after tag `v4.7.0-agpl`. Run `node scripts/vendor-nasscad.mjs --source=<upstream Git checkout>`
from the AuraGo root to regenerate the browser files. The checkout must contain
the pinned commit. Verify with `node scripts/vendor-nasscad.mjs --check` and
`node scripts/test-nasscad-browser.mjs`. The manifest records SHA-256 hashes
of the original blobs, local adapters and shipped files.

The browser build omits analytics and remote font requests. OpenSCAD 2026.07.26
loads on demand from the local Desktop workspace. The worker includes the WASM
engine, fonts and SCAD libraries. Examples load separately. This path requires
neither a Docker container nor the native MEDUSA service. See the bundled
`THIRD-PARTY.md`, `SOURCE.md` and `openscad-wasm-build.zip` for sources and notices.

New installs use `Apps/nasscad/index.html`. For a recognized, unmodified older
entry, AuraGo installs the update in `Apps/nasscad/4.7.0-github.c1f3c69f-r3/` and
opens it from the Desktop launcher. The original stays in place. Locally edited
entries, including an edited first 4.7.0 upgrade, continue to open as before.

Layerling 1.214.0
(commit `5a57d95586713fd0e17c9b8b2cc8525453d95a8d`, tag `v1.214.0`) has its own
pinned build and complete source archive, documented in `scripts/layerling/README.md`.
Its Japanese and Chinese typefaces are rebuilt locally from Zen Maru Gothic and Resource Han Rounded (SIL OFL-1.1).

Synth Studio vendors `@tonejs/midi` 2.0.28 (MIT) and only the factory synthesis
tables from `webaudio-tinysynth` 1.1.4 (Apache-2.0) under
`ui/js/vendor/synth-studio/`. The native Web Audio renderer owns timing for both
playback and offline WAV export; the upstream TinySynth player is not loaded.
Retain the source/version, checksum and license records beside these assets.

Bookshelf pins foliate-js at `78914aef4466eb960965702401634c2cb348e9b1`
(MIT), with ZIP.js 2.8.22 and fflate 0.8.2 selected from that revision. Its
adapter uses the repository's DOMPurify and PDF.js. Source, local safety patches,
licenses and hashes live in `ui/js/vendor/foliate/`. Rebuild with
`node scripts/build-bookshelf-reader.mjs`, verify with `--check`, and run
`node scripts/test-bookshelf-reader-security.mjs` plus
`TestDesktopBookshelfReaderBrowser` before updating these assets.
Optional Calibre conversion is an operator-installed Linux runtime with
`bubblewrap` and `prlimit`; ordinary reading has no converter dependency. No
Calibre binaries are redistributed or installed by Bookshelf.

Run `npm ci` before generators. `npm run build:browser-vendor` rebuilds shared
libraries, licenses and hashes, including Three.js and its matching loaders,
PDF.js workers/fonts, noVNC, Rive, ESP Web Tools and esptool-js (the CYD Creator
flasher bundle). `-- --check` verifies without
writing. Mermaid math is `@mermaid-js/plugin-math`; its version must equal
Mermaid's (peer `@mermaid-js/core`), and its MathJax engine ships as
`ui/js/vendor/mermaid-math.min.js`. Other `build:*-vendor`,
`build:game-maker-3d`, `build:system-world`,
`build:screensaver-abyss` scripts retain their own verified manifests. Also run
`node scripts/build-game-maker-presentation.js` and `npm run build:ui`.

Tresor's MIT `argon2id` resources are copied with `npm run build:tresor-vendor`.
Run `npm run check:tresor-vendor` and `npm run test:tresor-crypto` after changes.
Its wrapper clears the complete WASM workspace after each derivation.

PDF.js and noVNC are awaited ES modules. Three.js uses modern color-space APIs
and WebGL2; keep each app's fallback. Game Maker versions both module and core
filenames so updates do not overwrite runtimes used by older games. Unused Quill,
Tailwind and the replaced xterm canvas addon are not shipped.

IronRDP 0.9.0 and later take the RDP account only through the backend's
`credentialsCallback` extension. After an IronRDP update run
`TestDesktopQuickConnectRDPSignInBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`; it
signs in with the real WebAssembly client.

## Verification

- Run the Go test wrapper from root `AGENTS.md`, `go vet` and `govulncheck`.
- CI (`security-gates.yml`) runs `npm audit --omit=dev --audit-level=moderate`
  in the root and `browser_automation_sidecar` projects. Before a release, run a
  full `npm audit` (dev dependencies included) in both locally, plus all vendor
  `--check` commands, UI bundle checks and focused real-browser tests for
  consumers of changed libraries.
- Run the pinned Training Dataset Gates integration workflow. Python locks and
  dataset/loader checks belong to agotrain; see [training integration](training.md).
- Run `cargo test --locked` in `tools/aurago-tui`.
- Build the affected Dockerfiles and test the actual unprivileged runtime.
- Build resource-bound binaries and run `--check-assets`; local builds and
  synthetic browser checks do not establish a deployed or hardware-qualified
  release. Keep execution logs and analysis in ignored `reports/`.
