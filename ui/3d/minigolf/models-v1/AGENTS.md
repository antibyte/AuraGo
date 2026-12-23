# AuraGolf model pack

## Purpose

Tripo-built GLBs that replace thirty-seven props of the Pirate Bay, Jungle Temple, Moon Station, Ember Caldera, Glacier Crown and Tharsis kits at runtime.

## Ownership

- The pack holds thirty-seven GLBs (`pirate-shell.glb`, `pirate-skullrock.glb`, `pirate-rock.glb`,
  `temple-bush.glb`, `temple-rock.glb`, `temple-pebble.glb`, `temple-islet.glb`, `volcano-cone.glb`,
  `volcano-basalt.glb`, `volcano-lavarock.glb`, `volcano-obsidian.glb`, `volcano-geyser.glb`,
  `volcano-brazier.glb`, `volcano-ashbush.glb`, `volcano-pumice.glb`, `frost-glacier.glb`,
  `frost-icicle.glb`, `frost-icecrystal.glb`, `frost-pine.glb`, `frost-icearch.glb`,
  `frost-igloo.glb`, `frost-snowman.glb`, `frost-frozenrock.glb`, `mars-lander.glb`,
  `mars-dome.glb`, `mars-crater.glb`, `mars-boulder.glb`, `mars-rockarch.glb`, `mars-dish.glb`,
  `mars-mast.glb`, `mars-rtg.glb`, `pirate-cannon.glb`, `temple-totem.glb`, `temple-idol.glb`,
  `moon-rover.glb`, `moon-boulder.glb`, `volcano-maple.glb`), `manifest.json` and `NOTICE.txt`.
- `trophy.glb` is the cup of the end-of-round view. It is not part of the pack: no manifest entry,
  its own writer (`assets/minigolf/models/trophy.py`) and reader
  (`ui/js/desktop/apps/minigolf-trophy.js`). Contract: node `trophy` with the extra `ball`
  (`[x, y, z, radius]`), materials `trophy-gold`, `trophy-wood`, `trophy-flag`, `trophy-line`, no
  textures, 1 m high on y = 0, at most 500 KiB; pack and trophy together stay below 4 MiB.
- Writer: `assets/minigolf/models/build.py` (GLBs and `manifest.json`). The authoring guide is
  `assets/minigolf/models/README.md`.
- `NOTICE.txt` is maintained by hand. The models are not MIT; the licence of
  `assets/minigolf/LICENSE` does not apply.
- Runtime owner: `ui/js/desktop/apps/minigolf-models.js` (loading, node swap);
  `ui/js/desktop/apps/minigolf-scene.js` keeps the kit cache and reports `stats().pack`.

## Local Contracts

- Never edit a GLB or `manifest.json` by hand. Rebuild with the script above; the manifest holds the
  bytes, SHA-256 and triangle count of every file, and the test compares them.
- Every model: one mesh with one primitive, the node `prop-<look>-<prop>` untransformed at the
  origin, `COLOR_0` and a material with the extra `aurago_kind`. No textures, no UVs, no skins.
- glTF frame: Y up, metres, the base on y = 0, the smallest enclosing plan circle centred on the
  origin. The footprint radius never exceeds the kit radius and the height stays within 1.5 times
  the kit height, so the placement rules of the courses stay valid.
- Budgets: pack 4 MiB; a model stays within 10 % above its triangle budget in
  `assets/minigolf/models/models.json`.
- Each model has a `generation.json` in `assets/minigolf/models/<id>/` with its provenance.
- No downloads, signed URLs or raw Tripo files in this folder.

## Work Guidance

Rebuild the whole pack together and run `node scripts/test-minigolf-models.mjs` afterwards.
Commit the pack together with the script and roster that produced it.

## Verification

`node scripts/test-minigolf-models.mjs` and
`$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopMinigolfModelsBrowser$' -count=1 -v`.

## Child DOX Index

None.
