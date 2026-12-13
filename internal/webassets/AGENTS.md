# External browser resources

This package owns immutable, version-bound local web resources, integrity checks,
archive/directory installation and filesystem resolution. `cmd/assetpack` builds
the set from `assets/web-assets.json`; `cmd/aurago/assets.go` configures the root
before services start. `internal/server/assets_handlers.go` owns recovery/auth
integration and versioned HTTP serving. See `documentation/web-assets.md`.

- The release executable pins manifest ID, archive SHA-256/length and optional
  immutable GitHub URL through generated ldflags. No latest resolution, CDN UI,
  source/CWD fallback or new dependency. Unpinned builds expose recovery only.
- Verify every file before use; keep reads under `os.Root` and manifest paths.
  Reject archive links, traversal, duplicates, modes and size/count violations.
  Serialize installs; publish a verified directory atomically. Keep old sets.
- Archives are bounded to 1.5 GiB. Expanded resources are bounded to 3 GiB
  and 25,000 files. Packaging, installation and verification share these limits.
  File count and expanded size errors report the total and the limit.
  The packer uses gzip's default compression level. Oversized archives report
  their byte count and limit separately from invalid pins, before reading data.
- Set `Default` once before services start. Installation never hot-swaps captured
  templates or the active filesystem; restart activates the matching set.
- A plain `--healthcheck` probes the running server without opening a local
  resource set. Its pinned ID and verified-ready response headers remain required;
  service startup and explicit asset actions still verify local files.
- Production PDF.js resources include CMaps (`.bcmap`), Type 1 fonts (`.pfb`),
  ICC color profiles (`.icc`) and WASM decoders; keep these in the asset manifest.
- QR caption fallbacks and their licences under `ui/fonts/qr/` belong to the verified external set. `QRRenderOptions` resolves only fixed catalog font IDs through that namespace; no CWD or network fallback and no large font embed. Read `ui/fonts/qr/AGENTS.md` before changing the font manifest.
- Keep tests runnable with `go test ./internal/webassets ./cmd/assetpack`.
  `scripts/check-web-assets.mjs` checks embedded resources separately from
  external assets. It allows 500 KB for Forma and 16 MB for other first-party
  embeds, with a 1 MB recovery-page cap and a 200 MB stripped-binary cap (decimal).
- `ui.Content` and per-package test fixtures are test inputs, never production
  fallback sources. Maintain missing-set behavior for Desktop and Game Maker.

## Cross-component Contract

### External browser resource contract

- `internal/webassets/AGENTS.md` owns verified immutable resource sets and installation.
- `assets/web-assets.json` is the production manifest; `cmd/assetpack` emits the shared archive, installed set and exact binary ldflags. Full UI, CAD, pets and Game Maker runtime/art must not be embedded.
- Only the tiny recovery/login page remains in the server binary. Keep installer, updater, Docker, source builds, offline repair and size gates synchronized with `documentation/web-assets.md`.
- Recovery also embeds the small shared WebAuthn client and generated locale
  subset; the full Config/login UI remains external. Preserve both configured
  login modes when resources are absent. Check generated locale parity with
  `node scripts/build-webauthn-locales.mjs --check` and recovery with server
  `TestWebAuthnBrowserLoginAndRecovery` plus `TestExternalAssetsRecoveryAuthAndCSRF`.
- Set BuildVersion to the resource digest. Keep configured auth/TOTP and CSRF intact in recovery; activate installations only after restart. Preserve user-edited workspace apps and rollback sets.

## Child DOX Index

None.
