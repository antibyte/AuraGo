# StarTrader assets: model, picture and text pipeline

This folder holds the scripts and sources that turn the StarTrader art and models into the files the game ships. The
feature guide, with the full step list and the commands, is `../../documentation/startrader.md` (section "Asset pipeline").
The game code that reads these files is `../../ui/js/desktop/apps/startrader/AGENTS.md`.

## What is in this folder

| Path | Kind | Role |
| --- | --- | --- |
| `ship_views.py` | Script | Step 1: cuts the top, side and front views out of a concept sheet |
| `ship_carve.py` | Script | Step 2: carves the volume from the silhouettes, writes the registered pictures and the `.npz` field. `--masks` (run after step 4) classifies each model's texture into paint zones and writes the livery masks, see "How a livery mask is made" |
| `build_ships.py` | Blender script | Step 3: imports the VARCO model of each ship (`varco_mesh`), fits it to the registered pictures, bakes the views, writes the ship GLBs and renders the top and side pictures (`render_sprites`). `--masks-only` renders the picture masks by projection and builds nothing |
| `build_extras.py` | Blender script | Step 4: poses the VARCO models of stations, the derelict and the small props, renders their pictures with `render_sprites`, and writes `props.glb`. `--masks-only` does the picture masks of the stations and the derelict |
| `build_relay.py` | Blender script | Builds the Janus wheel and tactical sprite from one mesh |
| `ship_pack.py` | Script | Step 5: writes `ui/3d/startrader/v1/`, `ui/img/startrader/ships/` and `ships/provenance.json`; `--check` verifies the files and that the two views agree (`--table` prints the numbers) |
| `living/build.py`, `living/render.py`, `living/pack.py` | Blender scripts | The star whale and the five mining rocks: level, reduce, bake colour, relief and glow, render the pictures, write `rocks.glb`. The work folder comes from `STT_WORK`. `living/generation.json` has the prompts and model ids |
| `audio/chain.py`, `audio/loops.py`, `audio/music.py` | Scripts | Cut, loop and level the generated takes. `audio/picks.json` names the chosen takes, `audio/loops.json` the loop points, `audio/generation.json` the prompts |
| `audio/mix.json` | Source | Gain and loop points of every track, gain of every recorded effect. Run `living_pack.py --mix` after a change |
| `living_pack.py` | Script | Step 6, after `ship_pack.py` (which writes the manifest from scratch): adds the whale, the rocks and `audio/` to `ui/3d/startrader/v1/`; `--check` verifies them |
| `modules.json` | Source | The module load order of the game (read by the test kit and the dev server; see the game guide) |
| `i18n/en/*.json`, `i18n/<locale>/*.json` | Source | Text fragments of every locale; merged by `scripts/startrader-i18n.mjs`. `s1` to `s6` belong to the living space (see the game guide) |
| `art/catalog.json` | Generated | Prompts and source hashes of the generated images; written by `scripts/build_startrader_art.py --import` |
| `ships/provenance.json` | Generated | Prompts, hashes and generation records of the painted design sheets; written by `ship_pack.py` |
| `__pycache__/` | Cache | Python bytecode from earlier runs; not source, do not commit it |

The props (cargo pod, mine, missile, buoy, escape pod, asteroids) are built by `build_extras.py`.

The image script itself is `../../scripts/build_startrader_art.py`. Its modes are `--import <rawdir> <promptsdir> [ids]`,
`[--write]` (measure the committed WebP files and, with `--write`, write `atlas.json` and `provenance.json`), `--check` and `--list`.

## Generated, source, and never by hand

Generated; never edit by hand, regenerate with the script that writes it:

- `ui/3d/startrader/v1/*` (the GLBs, the masks, `manifest.json`): `build_ships.py`, `build_extras.py`, `build_relay.py` and `ship_pack.py`.
  `LICENSE.txt` is the only hand-written file of that folder.
- `ui/img/startrader/ships/*` (the `top` and `side` renders, the `hero` painting and their masks): `ship_pack.py`.
- `ui/img/startrader/*.webp`, `atlas.json`, `provenance.json`: `scripts/build_startrader_art.py`.
- `ui/lang/startrader/*.json`: `scripts/startrader-i18n.mjs`. The coordinator generates and commits them.
- `ui/js/desktop/bundles/main.bundle.js`: the bundle build (`scripts/build-ui-bundles.js`).
- `assets/startrader/art/catalog.json` and `assets/startrader/ships/provenance.json`: the scripts above.

Source; edit by hand:

- The scripts in this folder, `modules.json`, the fragments under `i18n/`, and the Go and Node tests.
- The station rule: `STATIONS` in `ship_pack.py` (the manifest's `stations` block is written from it). Change it there, not in
  the manifest.
- The list of ships and their weapon slots: `HULLS`, `SHIPS`, and `SLOTS` in the scripts. The slot counts must match `ST.hulls`
  (`ui/js/desktop/apps/startrader/data-hulls.js`).

Not in the repository, by design:

- The painted design sheets from Codex CLI, and the raw image sheets.
- The VARCO 3D image-to-3D outputs (one `<id>.glb` each), and the work folders of steps 1 to 4.
- The painted sheets' generation ids. They are in `ships/provenance.json`; do not copy them into any document.

## How a ship picture is made

- `top` and `side` are orthographic renders of the finished model (`render_sprites` in `build_ships.py`, written as
  `<id>-top.render.png` and `<id>-side.render.png`). The 2D and 3D views therefore show the same ship.
- `ship_pack.py` (`picture_of`) prefers the render and falls back to the registered painting (`<id>-<view>.tex.png`) only
  when no render exists. The fallback is the path without VARCO, where the carved volume is built from the three views.
- `hero` is the three-quarter painting the model was made from.
- With `--varco`, `build_ships.py` (`varco_mesh`) imports the VARCO model, tries the 24 axis rotations and keeps the one whose
  outlines fit the registered top, side and front pictures best, scales it uniformly to the hull length, and takes width and
  height from the model. The carved field is used only when no VARCO model exists for that ship.
- Every shipped ship entry in `ui/3d/startrader/v1/manifest.json` records `"source": "varco"`.

## How a livery mask is made (decision J4: one source for the paint zones)

The paint mask in the model's texture layout is the source. Every other mask is a projection of it, or, for the hero painting,
a colour key with the same classification. Both views therefore show the same ship in every livery.

1. **Zones of the texture** (`ship_carve.py --masks`, per id; `--verbose` prints the colour clusters). The covered texels of
   `<id>-atlas-tex.png` (the islands of the GLB's UV layout, `uv_cover`) are clustered into 14 colours by k-means on
   *chromaticity* r, g = (R, G) / (R + G + B) plus 0.12 of the lightness (`chroma_of`, `measure_paints`). Chromaticity does not
   change when a colour falls into shadow, so shadowed base hull stays hull; the small lightness share separates a lit paint
   from the same hue in shade. A design's hint in `PAINT` (hue, least saturation, hue tolerance, least value) names the clusters
   that are paint zone A or B; every other cluster is base hull, metal, glass or lamp and is a reference too. A pixel is in a zone
   when its feature is nearer to the zone's references than to every other reference, with a soft edge of 0.012 (`paint_mask`).
   The base hull of every design is brown (the textures have an amber cast), so the hints were read from the cluster tables.
   The zone's reference colour (`paints[].rgb`, then `paints[].hsv` in the manifest) is the real colour of the paint: the median
   of the brighter half of its pixels. Designs whose paint is the body itself (mule, argosy, station-ring) have wide or bright
   zones and change as a whole, in all pictures alike. The farm station and the derelict have no zone by design (`UNPAINTED`):
   only the glow channel (isolated bright lamps, not a lit hull or a lit marking) is in their mask.
2. **Gutters** (`fill_gutters`). The paint of each island is carried into the empty texels around it before the mask is scaled
   to 768 px (`soft_mask`: area scaling, light blur, 8 levels), so that scaling never mixes one island's paint into the next
   island's base hull. `ship_carve.py` prints `bleed`, the share of base-hull texels whose game mask is above 0.25. It was 0.1 to 15
   percent (4 to 7 percent on most painted hulls) with lanczos scaling, blur 1.2 and the old masks; it is at most 1 percent now
   (the argosy, whose body is paint, 4 percent). `<id>-atlas-mask.png` is written at game size and packed as it is.
   A zone can hold markings of several colours: a hint tuple's fifth entry names the zone it joins (the mule's red stripes are
   `(4, 0.8, 5, 0.7, 1)`, a further colour of zone B next to the blue ones). The zone's `paints[].hsv` stays the first hint's
   colour; the other colours go to `paints[].alts` (hsv triples). The livery rule repaints each pixel by the reference nearest
   in hue to the pixel (see "The repaint rule"), so red and blue stripes both arrive at the livery colour.
   **Whole zones and the second criterion** (`KEYS`, `REGIONS`, `tidy_zone` in `ship_carve.py`). The colour clusters alone
   leave a paint in patches (the lit and the pale variant of a colour fall into a base-hull cluster) and cannot tell dark glass
   from dark paint. So after the clusters, in this order: `("add", zone, hue, tol, min sat, min val, max val)` keys join a band
   of colour to a zone (lit or pale paint); `tidy_zone` removes crumbs of a zone (`SPECK`) and fills pinholes (`PINHOLE`);
   `("drop", ...)` keys and `REGIONS` take things out again. A region is a box in the ship's own space (each axis -1..1 over
   the model's bounds, x left, y up, z nose; `position_map` maps every texel of the texture layout to its place on the
   model), with the zone it leaves and optionally a band of colour a texel must also be in. It cuts whole engine pods, a whole
   engine stack, a lamp bar or the glass of a canopy out of the livery in every view at once, because every picture mask is a
   projection of the texture mask. A hint's fourth entry (least value) is the third tool. Find a box with
   `where3d`-style probes: project a picture point through `project()` with the position as texture coordinate.
3. **Picture masks** (`build_ships.py --masks-only`, `build_extras.py --masks-only`). The finished GLB is loaded, painted with
   its texture-layout mask as an unlit colour (view transform Raw: a mask is data, a display curve would lift its mid values)
   and rendered through exactly the cameras of `render_sprites`. This writes `<id>-top.render.mask.png` and
   `<id>-side.render.mask.png`. It touches neither the GLBs nor the pictures.
4. **Hero painting** (`hero_mask`): a colour key, because the painting is not a render of the model. The zones that the texture
   has are classified in the painting with references measured in the painting itself.
5. **Pack** (`ship_pack.py`) copies `<id>-atlas-mask.png` and scales the render masks to the picture. With the same work folder
   the GLBs and pictures come out byte for byte the same; only masks and the manifest change.

Order after a change of a hint or of the classification:

```text
py -3.13 assets/startrader/ship_carve.py --views <work> --masks --glb <glb dir> [--only ids] [--verbose]
blender --background --factory-startup --python assets/startrader/build_ships.py -- --work <work> --out <glb dir> --masks-only
blender --background --factory-startup --python assets/startrader/build_extras.py -- --work <work> --out <glb dir> --masks-only
py -3.13 assets/startrader/ship_pack.py --work <work> --glb <glb dir> --art <art dir> --varco <varco dir>
```

### The check that the views agree

`ship_pack.py` records in every ship and prop entry with a mask `livery = {colours, top: {picture, model, iou}, side: {...}}`.
`picture` is the share of pixels a test livery (teal `#2fc4c9` and green `#2f9e58`, by the rule of `ST.shipArt.recolour`,
`livery_rule`) changes in the packed picture; `model` is the same share in the packed model seen through the picture's camera
(`camera`, `project`: the GLB's triangles are sampled, the nearest surface of each pixel wins, its UV reads the texture and the
mask); `iou` is the overlap of the picture's silhouette and the model's. `ship_pack.py --check` recomputes all of it from the
packed files and fails when a number is stale, when `picture` and `model` differ by more than 0.05 (`VIEW_AGREE`) or when the
overlap is under 0.98 (`REGISTER_IOU`). The Node suite cannot decode WebP, so `scripts/test-startrader-assets.mjs`
(`assets-views-agree`) holds the stored numbers to the same bounds, and `assets-paint-is-design-paint` holds the reference hue of
each zone to the design's colour.

### The repaint rule (decision K1)

For a zone pixel with hue h, saturation s, value v, its reference R (the entry of `paint.hsv` and `paint.alts` nearest to h in
hue) and the livery colour T, blended in by the mask weight (zones A then B):

```text
hue         h' = Th + wrap(h - Rh) * HUE_KEEP                 HUE_KEEP = 0.25   (allowed 0.15 .. 0.35)
saturation  s' = min(1, Ts * min(SAT_MAX, s / max(Rs, 0.05)))  SAT_MAX  = 1.25   (allowed 1.1 .. 1.4)
value       v' = clamp(v * clamp(Tv / max(Rv, 0.05), 0.35, 1.8), 0, 1)
```

A pixel of the reference colour lands on the livery colour, worn paint (low saturation) stays worn, and the hue differences of
weathering survive only at a quarter of their size, so a painted body gets one colour with a little life in it. The rule exists
three times: `ST.shipArt.recolour` (`ui/js/desktop/apps/startrader/ship-art.js`, also used by `prop-art.js` and `models.js`),
`livery_rule` in `ship_pack.py`, and the coordinator's sheet tool (`livery_sheet.py`, which imports `livery_rule`).

**The probe check.** `ship_pack.py` writes the outputs of its rule for a fixed table of probe pixels (`PROBES`: several
references, alts, weights, a near-white and a near-black livery) into the manifest (`liveryRule`). `ship_pack.py --check`
recomputes the table, and `scripts/test-startrader-assets.mjs` (`assets-livery-rule-probes`) recomputes the same probes with
`ST.shipArt.recolour` and compares within 1 of 255. When the JavaScript and the Python rule drift apart, one of the two fails.
The livery numbers of every entry (`entry.livery`) depend on the rule: repack after changing it.

## Janus relay

From the repository root, `blender --background --factory-startup --python assets/startrader/build_relay.py`
builds `relay.glb` and `relay.webp` under `ui/3d/startrader/v1/` with Blender 5.3. The clear bore and local
+Z face determine the pass geometry and orientation. Preserve the transparent oblique sprite.
Run `python assets/startrader/ship_pack.py --relay` to refresh just the relay entries and pack license,
then `python assets/startrader/ship_pack.py --check` and `node scripts/test-startrader-assets.mjs`.
The license has LF line endings for byte-stable hashes. The relay needs no external model or art source.

## Rebuilding: what the repository allows

- Repeatable from the repository alone: `ship_pack.py --check`; `scripts/build_startrader_art.py` in its measure, `--check`
  and `--list` modes; `scripts/startrader-i18n.mjs`; and the test suites.
- Not repeatable from the repository alone: steps 1 to 5 (they need the painted sheets and the VARCO outputs) and the
  `--import` mode of the art script. A new ship model needs its original generation.

## Rules that the files depend on

- **Layout.** Each picture and each mask share one layout. The ship's mask is in the GLB's UV layout; a render's mask has the
  picture's pixels. Channels: R is paint zone A, G is paint zone B, B is glow. Masks are stored as lossless WebP with 8 levels
  per channel (`quantize_mask` and `save_mask_file` in `ship_pack.py`); lossy WebP subsamples colour and loses thin zones.
- **Liveries.** `ST.shipArt.recolour` is the single livery rule; `ship_pack.py` keeps its Python mirror (`livery_rule`) and
  the coordinator's sheet tool imports that one. The default livery is `null`, the picture as it is. Do not write a fourth
  copy. See "The repaint rule".
- **Glass and hardware are never paint.** A window, a lamp, a nozzle, an exhaust, a gun barrel or a tank keeps its colour under
  every livery, in the pictures and on the model. The pipeline keeps them out with the hint's least value, `drop` keys and
  `REGIONS` (see "Whole zones and the second criterion"); a new design is checked with a sheet of the faction liveries
  before it is packed. The shipyard's side blueprint is a drawing in one ink colour and takes no livery, on purpose.
- **Coordinates.** Forward is +Z, up is +Y, the ship's left is +X, one unit is one metre, and the origin is in the middle of the
  bounds. The GLBs carry no `hp_*` nodes (Part X4, rule 5); the engine and hardpoint positions are in `manifest.json`.
- **Budgets** (checked by `scripts/test-startrader-assets.mjs` and the scripts): ship GLB 2 MiB and 30 000 triangles; station
  GLB 1.5 MiB and 40 000 triangles; gate GLB 1.25 MiB and 24 000 triangles; `props.glb` 2.5 MiB and 40 000 triangles; all models
  30 MiB; ship pictures 5 MiB; whole game 58 MiB. The image budget is `TOTAL_CAP` in `build_startrader_art.py`.
- **Sizes.** The views read a ship's size from the manifest, not from the catalogue; a VARCO model keeps its own proportions.
- **Props.** `props.glb` holds the nodes `pod`, `rock_0` to `rock_2` (three rocks; Part X4, rule 5), `mine`, `missile`, `buoy`
  and `escape_pod`, all written by `build_extras.py`.
- **Stations.** A dock gets its station model by the rule in `STATIONS`: a clan's dock, then the dock's economy, then an
  asteroid, then the default.

## Verify

```text
py -3.13 assets/startrader/ship_pack.py --check          # packed files against the manifest and the views against each other; no work folder (about a minute)
py -3.13 assets/startrader/ship_pack.py --check --table  # and print the livery numbers of every picture
py -3.13 scripts/build_startrader_art.py --check         # images, atlas, provenance; never writes
py -3.13 scripts/build_startrader_art.py --list          # expected ids and whether they are present
node scripts/startrader-i18n.mjs --check                 # locale files against the fragments (run it without --check to write)
node scripts/test-startrader-assets.mjs --allow-missing  # budgets, manifest hashes, sprites and masks per hull
npm run test:startrader                                  # the quick set
```

The Python scripts need Python 3.13 (`py -3.13`), numpy and Pillow; the carve and view steps also need OpenCV and SciPy. The
Blender scripts need Blender 5.2 LTS with `bpy`, `bmesh`, `mathutils` and an OpenVDB module (`openvdb` or `pyopenvdb`).
