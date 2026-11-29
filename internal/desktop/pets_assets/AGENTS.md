# Desktop Pet Assets

## Purpose

OpenPets-compatible sprite artwork shipped in AuraGo's external resource set.

## Ownership

- `service_pets.go:bundledDefaultPets` owns the selectable catalog.
- Twelve classic sheets (six originals and six model fallbacks) and fifty-two
  `aurago-*` sheets (23 persona entries and 29 mascots, the last four being the chess model fallbacks) live here. Twenty-seven active 3D
  entries use their sprite
  counterparts as failure fallbacks and remain separate selectable entries. The four chess entries have no sprite counterpart; their fallbacks are model-rendered sheets. The
  browser hides this sheet while its 3D model is loading.
- The four retired MCP, Snoopy, WALL·E and Webbi 3D fallback copies remain on
  disk but are no longer installed or listed. The active catalog has 62 entries;
  preserve the 31 original sprites and any existing workspace files.
- Pet generation sources, prompts, export script and importable packages
  live in the sibling `personas/openpets/` project, outside runtime resources.

## Local Contracts

- Each runtime sheet is lossless RGBA WebP, 1536x1872: 8 columns, 9 rows,
  192x208 per frame. Row frame counts are 6,8,8,4,5,8,6,6,6, matching
  `ui/js/desktop/core/pet-runtime.js`.
- Preserve existing IDs, selected pets and user-installed files. Add reviewed
  pets through the current catalog and missing-pet repair path.
- The vampire (`aurago-evil`) has two tentacle arms and ordinary legs.
- Pavlo's tail animation uses jumping row 4 (zero-based): closed, half-open,
  open, half-open, closed. The existing idle ambient loop selects jumping.
- Keep source images and intermediate exports outside the production directory.
  `assets/web-assets.json` already packages `.webp` files from this subtree;
  never add Go embeds or a production source-directory fallback.
- The original OpenPets provenance in README applies to its six original
  sheets, not to the newly generated AuraGo artwork.
- The 31 active model entries have subcategory `3d`; their fixed local 3D resources
  and Mesh2Motion inputs are owned by `../../../assets/desktop-pets/AGENTS.md`.

## Work Guidance

Re-export reviewed art with the sibling project's `pack-sprites.cjs`, then copy
only final sheets here. Native-alpha sources must contain 72 separate complete
characters with wide clear gaps, so each full character bounding rectangle
excludes every neighbor. The exporter locates full silhouettes before grid
packing. Check transparent borders, full-body alignment and real frame changes
on both light and dark backgrounds before updating assets.

## Verification

`go test ./internal/desktop -run 'TestBundledPersonaSprites|TestInstallBundledDefaultPets|TestServiceBootstrapIncludesAllBundledDefaultPets'`
checks actual sheet pixels and catalog installation. Existing
`go test ./ui -run DesktopPet` covers the shared picker/runtime contract.

## Child DOX Index

None.
