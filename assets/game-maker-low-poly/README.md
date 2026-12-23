# AuraGo Low Poly production

Original MIT designs, Blender 5.2 LTS. No third-party meshes, texture artwork,
rigs or animations are included. The common palette and deliberately faceted
silhouettes connect transport, aviation, space, architecture, nature and FPS.
`catalog.py` is the authoritative 220-model inventory; variants and LODs are not
counted as separate designs.

## Rebuild

From the repository root, using the installed Blender executable:

```powershell
& 'D:\Blender 5.2\blender.exe' -b --python assets/game-maker-low-poly/build.py
& 'D:\Blender 5.2\blender.exe' -b --python assets/game-maker-low-poly/render.py
python assets/game-maker-low-poly/verify.py --boards
node scripts/build-game-maker-3d.js
node scripts/validate-game-maker-glbs.mjs
```

The generator retains ten compressed, editable category `.blend` files in
`production/`. Geometry, vertex colors, bones, sockets, NLA clips and LOD inputs
are authored through Blender Python. Without `--out`, `--only` must select whole
categories, because each category shares one source scene. The preview renderer imports the exported GLB and fits the camera to
the evaluated visible mesh vertices. Use the same Blender version for all steps
of a production run (5.2.2 LTS for the current model refresh).

The runtime directory is
`internal/gamemaker/asset_packs/aurago-low-poly/`. It contains only GLBs, small
WEBP previews, metadata and MIT license. The shared humanoid animation library
is stored once. The builder keeps the existing animation library during geometry
updates. To intentionally replace it, build into a clean output directory and
validate every dependent rig, clip and hash before publishing the replacement.
No source Blender files or Python code enter the web resource set.
All runtime files, including every LOD/preview/clip/license, count toward 100 MiB.
The separate Three.js engine/helper is an existing Game Maker runtime dependency.

## Modules

Author coordinates are metres, +Y up, +Z forward. `build.py` calls one entry
point per category; each entry point picks a design from its kit modules.
Check the maritime pack when changing shared helpers.

- Shared base: `geometry.py` (mesh builder, parts, materials), `solids.py`
  (hard-surface solids), `sculpt.py` (soft-body skins), `ao.py` (baked occlusion),
  `lod.py` (LOD1 and LOD2), `buildkit.py` (parts of the complete buildings).
- `road.py`, `aircraft.py`, `spacecraft.py`: road vehicles, aircraft and space.
  Road bodies are in `cars.py`, `coupes.py`, `utes.py`, `vans.py`, `trucks.py`
  and `forklift.py`, on `autokit.py`. Ships are in `starships.py`, stations and
  satellites in `orbit.py`, planets and asteroids in `planets.py`.
- `characters.py` (skeleton and animation) and `people.py` (the twelve humans,
  with `anatomy.py`, `heads.py`, `wardrobe.py`). `animals.py` picks the sculpted
  species in `beasts*.py` on `beast_kit.py`; its own species table is a fallback
  for designs that `beasts.SPECIES` does not list.
- `fps.py`: first-person weapons (`armory.py`), arms (`gloves.py`), pickups
  (`pickups.py`).
- `environment.py` picks by category: `architecture.py` (complete buildings in
  `buildings*.py`, 2 m modules in `modules_*.py` on `modules_kit.py`), `props.py`
  (`props_*.py`, `crates.py`), `terrain.py` (`land_*.py` on `land_kit.py`) and
  `flora.py` (`plant_*.py` on `plant_kit.py`).
- `vehicles.py` re-exports `road.py`, `aircraft.py` and `spacecraft.py`. The 3D
  build does not import it; `game-maker-worlds/isometric_shapes.py` does.

## Levels of detail

The runtime shows LOD1 beyond 12 times the model size and LOD2 beyond 28 times,
about 100 and 40 pixels on a full HD screen. `lod.py` measures every step as
changed picture area at that distance. Its triangle targets, 3/8 and 1/6 of the
original, are only a wish. A single step may change at most 3 pixels in LOD1
(model about 120 px large) and 2 pixels in LOD2 (about 50 px). A level stops
there even if it has more triangles than wished.

A level that saves less than 10% compared with the one before may go up to about
10 pixels. If it still saves too little, it is left out, so a model can have one,
two or three levels in total. Equal pieces in front of the same surface (grid
lines, stripes, tiles) disappear together. Pieces the model stands on are kept
longer, and large hidden faces directly behind another part stay so that no gap
opens. Paint borders and bends count like silhouettes, thin boards are kept or
dropped as a whole, and a dropped tile or shutter tints the surface behind it.
Faces that no outside viewer can see are left out; moving parts, `roof` and
`front-wall` never hide anything else. LOD1 and LOD2 carry no animation data,
because the runtime plays the clips of LOD0 on every level. Do not replace it
with Blender's Decimate modifier: that loses stripes and windows and tears holes
into boards.

`build.py` stores vertex colours and skin weights as normalized bytes (core glTF).
It also merges points of flat faces that Blender splits because of rounding, and
writes numbers with the fewest digits that give the same 32-bit float. The pinned
animation libraries keep their bytes; never run them through `canonicalize` again.

## Drafts and quality gates

`--out <dir>` keeps every output (models, previews, manifest, sources) outside
the repository; both packs' `build.py` and renderers accept it.

```powershell
$b='D:\Blender 5.2\blender.exe'; $out='C:\disposable\gm-models\drafts\mine'
& $b -b --factory-startup --python assets/game-maker-low-poly/build.py -- --out $out --only road-police,road-bus
python assets/game-maker-low-poly/audit.py --out $out       # geometry and material defects
python assets/game-maker-low-poly/contract.py --out $out    # ids, sockets, rigs, sizes
& $b -b --factory-startup --python assets/game-maker-low-poly/review.py -- --out $out   # turnarounds
& $b -b --factory-startup --python assets/game-maker-low-poly/render.py -- --out $out   # previews
```

`review.py` also takes `--clips <names|all>`, `--board` and `--compare`.
`contract.json` is the frozen snapshot of both packs; refresh it with
`contract.py --freeze` only after an intended contract change.

## Coordinates and materials

- Authoring helpers accept metres in X/+Y-up/+Z-forward coordinates and convert
  to Blender coordinates at the modeling boundary. glTF export restores +Y up.
- Ground objects are base-centered. Aircraft/space objects use their centers;
  FPS rigs use their documented view/grip frame.
- Architecture uses a 2 m module grid, 3 m storeys and actual openings.
  Roads are 8 m wide. Connection positions and directions are in metadata.
- At most six materials: surface, metal, glass and one light material per light
  colour (`poly.light.<hex>`, at most three; near tones merge). Vertex colors
  supply the palette and carry the baked ambient occlusion (`ao.py`). Duplicate reversed faces are rejected by the shared mesh
  builder; double-sided materials handle thin leaves/cloth without doubled faces.
- Only meshes of 1000 or more triangles get LOD1 and LOD2; see Levels of detail.
- Root dimensions, colliders, moving part axes, sockets, rigs, actual clips,
  timing events, speeds and file hashes are generated from the production data.

## Animation

Humanoids share one bone layout and 34 in-place actions. Animals use independent
species rigs/gaits; birds have wing and flight actions. Articulated objects have
baked open/close clips plus named game-driven pivots.

FPS arms and weapons use identical timing and view motion. Weapons are placed
at `[0.12,0.01,0.145]` relative to their shared view parent; the arms remain at zero.
Pistol arm actions have a `pistol_` prefix. Magazine and shot events identify
game timing, not automatic gameplay effects. Never apply weapon recoil twice
by parenting a baked moving weapon beneath a moving hand.

## Acceptance

```powershell
$env:GAMEMAKER_MODEL_BROWSER='1'
go test ./internal/gamemaker -run 'TestModel(PackBrowser|ReferenceExports)' -count=1 -v -timeout 8m
```

The tests use installed Chrome and the real local GLBs/runtime. Reports include:

- category contact sheets rendered from all 220 GLBs;
- per-file Khronos validation, including explicit warnings;
- independent skeletons, clip loading, LOD rendering and resource release;
- humanoid/animal/FPS motion frames and measured grip offsets;
- Studio Standard/Fruity light/dark at 1920, 1366 and 390 px, both densities;
- five small playable references exported through the real ZIP writer;
- 200 static objects, 20 animated rigs and eight vehicles, with GPU identification,
  load/render measurements and frame-time percentiles.

The validator's `NODE_SKINNED_MESH_NON_ROOT` warning describes Blender's retained
identity parent hierarchy; empty named socket nodes are informational. Neither
is suppressed. Runtime transforms and independent skeleton behavior are checked
in Three.js. New errors must fail the validator command.

`reference-game.ts` is original executable fixture source, not a runtime service.
The Go fixture selects the Three.js template, imports the selected per-model
metadata, explicitly finishes the job and exports its published revision.
It does not invoke an LLM or fabricate a normal agent job's gameplay acceptance.
