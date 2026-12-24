# CYD icon artwork and exports

## Purpose

Own the original raster artwork, production prompts and reproducible display exports for the CYD Creator icon library.

## Ownership

- `sources/` and `prompts/`: ImageGen masters and exact production instructions. Rejected drafts stay outside the repository.
- `requirements.txt`, `export-manifest.json`, `preview.png`: authoring dependency pin, provenance/counts and native-size overview.
- Cross-tree: `scripts/export-cyd-icons.py` produces `ui/img/cyd-icons/`; `internal/cydcreator/icons.go` owns runtime IDs, categories and motion kinds. The domain, server and Desktop app guides retain runtime/API/UI ownership.

## Local Contracts

- All eight style/tone combinations share the same 160 motif IDs and four sizes (24/32/48/64). There are 52 six-frame animations and 108 single-frame motifs, totaling 13,440 PNGs and 2,560 still/animated selections.
- Preserve the first 110 IDs, their order, source masters and 8,640 runtime PNGs. The shipped-library test pins their combined path/digest checksum.
- Expansion 1 appends the five `EXPANSION_ROWS` in the exporter in order. Each style/tone has one `*-expansion-1.png` 10-column/5-row atlas and four `*-expansion-1-motion-{0..3}.png` 6-column/5-row atlases. Each animation row contains six chronological frames.
- Expansion 2 appends `SECOND_ROWS` in order. Each style/tone has one 10×5 `*-expansion-2.png` atlas. The final four subjects in each row use `scripts/cyd_icon_motion.py` to animate individual parts on a shared grid.
- All masters have real transparent alpha. Mono expansion masters use independent one-ink silhouettes with transparent interior detail. Exports replace their ink with white and retain alpha for tinting. Never derive mono masks by desaturating colour artwork.
- Frame zero is the complete still/reduced-motion poster. Six frames play at 6 fps. Fixed parts retain their anchor/scale; the exporter uses a union bounding box and 70% maximum extent for the whole sequence.
- Runtime manifest/project/API formats remain version 1. Only selected variants enter firmware, under the existing flash budgets and import permissions.

## Work Guidance

- Use the existing style references and built-in ImageGen. Keep exact prompts, review all cells, replace defective drafts and retain only the selected final masters.
- Split atlas cells in transparent gutters. Retain the reviewed rain and staggered row exceptions. Check detached parts at every size.
- For the first 32 sequences, measure fixed features at 64 px and export poster-relative translations in `internal/cydcreator/icon_offsets.json` alongside the overview and manifests. Verify the aligned result in the designer and firmware generator. Do not recenter on moving parts.
- Use the pinned Pillow environment. Update Go catalog, exporter lists, all 16 locale sets and operator/user guides together; category labels must cover the catalog dynamically.
- Pillow 13.0.0 exports premultiplied pixels in explicit horizontal-then-vertical Lanczos passes to preserve the original PNG bytes. Keep the narrow monochrome thermometer regression and full byte comparison when updating Pillow.
- Keep QA sheets, animation previews and hardware/compile evidence in ignored `reports/`. Do not claim hardware acceptance from browser fixtures or compiler success.

## Verification

- `python -m pip install -r assets/cyd-icons/requirements.txt`
- `python scripts/export-cyd-icons.py --check`; `--contact-sheets reports/cyd-icons/contact-sheets` also writes native-size light/dark review sheets.
- `python scripts/test_export_cyd_icons.py`
- `go test ./internal/cydcreator/...`; `go test ./ui -run '(?i)CYDCreator'`; server `TestCYDCreatorIconAPI`.
- Browser `TestDesktopCYDCreatorIconsBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`; strict builder matrix with `CYD_BUILDER_IT_ONLY=icons` as documented in the domain guide.

## Child DOX Index

None.
