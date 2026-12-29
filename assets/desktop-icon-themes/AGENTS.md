# Desktop icon artwork

## Purpose

Reproduce the bundled Tela, Candy, Fluent and Buuf catalogs and keep upstream
artwork distinguishable from AuraGo supplements.

## Ownership

- `sources.json` pins archives. Per-theme JSON maps semantic names to sources.
  `supplements.json` describes original local artwork.
- `scripts/import-desktop-icon-themes.py` generates the four resource folders
  under `ui/img/`, including manifests and notices.
- `internal/desktop/appearance_catalog.go` owns optional download pins.
  The separate `ui/img/desktop-appearance/` directory contains offline previews
  and their notices. The optional libraries live in the Desktop registry.

## Local Contracts

- Keep hashes, revisions, original paths, authors and license notices together.
  Preserve Buuf's noncommercial terms separately from GPL artwork and MIT
  supplements. Update `licences/UEBERSICHT.md` when attribution changes.
- Keep bundled manifests self-contained. Optional previews never require
  internet access. Distribute rendered type samples and the reviewed preview
  icons and launchers only. Record each source in `ui/img/desktop-appearance/NOTICE.txt`.

## Work Guidance

Use the source archive workflow in `documentation/desktop-icon-themes.md`.
Test real optional archive imports against the pinned revisions in an isolated
registry. Never run upstream installers.

## Verification

Run `python scripts/import-desktop-icon-themes.py --check`,
`python scripts/test-desktop-icon-import.py`,
`node scripts/test-desktop-icon-resolver.mjs` and
`go test ./ui -run 'DesktopAdditionalIcon|DesktopAppearanceCatalog'`.

## Child DOX Index

None.
