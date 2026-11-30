# Aura Drift landmarks and giant spider

This kit makes the seven large models that the Aura Drift race uses beside the road: six
landmarks (one per biome, glacier and metro have none) and one giant spider that walks a loop along
the road (down one half, U-turn, back on the other half) on every track. The models are image-to-3D meshes from VARCO, so they are not covered by the MIT licence
of the rest of the model kit. The runtime pack is `ui/3d/aura-drift/landmarks-v1/`; its licence
notice is `NOTICE.txt` there. Read [`AGENTS.md`](AGENTS.md) for the contracts that the tests check.

## Pipeline

1. **Reference painting (Codex CLI).** One image per model, made with the Codex CLI built-in image
   generation from `<id>/reference-prompt.txt`. The raw image is cleaned and trimmed, then kept as
   `<id>/reference.webp` (a 1024 px square with a transparent background and a 5 % margin).
   The exact preparation is in the `reference` block of `<id>/generation.json`.
2. **Mesh (VARCO Generate3D).** The prepared PNG is uploaded to one VARCO `run_flow` (image to 3D,
   PRIVATE, 50 000 polygons target, triangle topology, alpha used, generated 2048 px texture,
   200 points). One run per Codex job; do not re-run a model to get a different result without
   recording it. The flow, node and task IDs and the SHA-256 of the raw download are written to
   `<id>/generation.json`. The download itself is kept outside the repository (for example
   `C:\disposable\aura-drift-decor\varco\out`). Never copy signed download URLs into any file.
3. **Processing (Blender 5.2).**
   - `build.py` handles the six landmarks: import, turn the front to +X, scale to the real height
     from `landmarks.json`, repair if needed (`repairs.py`), decimate to the triangle budget,
     shrink the textures to WebP, set roughness and metallic, and export `<id>.glb` with the node
     `landmark-<id>`.
   - `spider_rig.py` handles the spider: rig, skin weights and the three clips (see below). It
     exports `spider.glb` with the root node `spider`, and writes `spider/rig.json`.
4. **Pack.** `build.py` writes `ui/3d/aura-drift/landmarks-v1/manifest.json` from the GLBs that
   exist. The manifest is never edited by hand.
5. **Runtime.** `ui/js/desktop/apps/aura-drift-landmarks.js` places the landmarks and
   `aura-drift-spider.js` renders the spider. Both load the pack through `AD.assets`.

## Roster

`landmarks.json` is the roster. Each landmark has:

| Field | Meaning |
| --- | --- |
| `id` | Model id; the GLB is `<id>.glb` and the node is `landmark-<id>` |
| `biome` | The biome it stands in (`alpine`, `desert`, `harbour`, `salt`, `forest`, `industry`) |
| `yaw` | Turn of the raw VARCO front, in degrees, so the front faces the approaching driver |
| `size` | `["height", metres]` for landmarks; `["span", metres]` for the spider |
| `triangles` | Decimation target |
| `base_px`, `normal_px` | Base colour and normal texture sizes |
| `roughness`, `metallic` | Material values |
| `motion` | `none`, `bob` (sea serpent) or `breathe` (giant snail), a runtime effect |
| `water` | `true` if the base is the waterline (sea serpent only) |
| `raw` | Optional: the raw file name when it differs from `id` (the spider uses `spider_b`) |

The `spider` entry also has `body` (the measured body used by the rig) and the `_yaw_note`
explains the yaw values.

Current models (heights from the shipped `manifest.json`):

| Model | Biome | Height | Triangles | Motion |
| --- | --- | --- | --- | --- |
| `cuckoo_clock` | alpine | 26.0 m | 14 000 | none |
| `longhorn_skull` | desert | 14.0 m | 12 000 | none |
| `sea_serpent` | harbour (in the water) | 16.0 m | 14 000 | bob |
| `retro_rocket` | salt | 36.0 m | 12 000 | none |
| `giant_snail` | forest | 15.0 m | 13 995 | breathe |
| `scrap_robot` | industry | 30.0 m | 14 000 | none |
| `spider` | every track with a spider spot | 9.9 m tall, 20 m leg span | 23 524 | walk, idle, rear |

The spider leg span is 20 m and its body is about 15.9 m long. Snowman, lucky cat and cocoon car
were planned and dropped: VARCO ran out of points after seven meshes.

## Commands

Run from the repository root. Replace `<abs>` with the absolute path of the repository and
`<raw>` with the folder that holds the raw VARCO downloads (`<id>.glb` or `spider_b.glb`).

```text
"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>\assets\aura-drift\landmarks\spider_rig.py -- --raw <raw> [--review <review dir>]
"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>\assets\aura-drift\landmarks\build.py -- --raw <raw> [--only id,id] [--review <review dir>]
"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>\assets\aura-drift\landmarks\build.py -- --manifest-only
node scripts/test-aura-drift-landmarks.mjs
node scripts/test-aura-drift-landmarks.mjs --sim-only
```

- Build the spider first, then run `build.py`. `build.py` always rewrites `manifest.json`
  from the files that exist, so a run with `--only` gives a partial manifest until every model
  has been rebuilt. Rebuild the whole pack before shipping.
- `build.py --manifest-only` rewrites only the manifest from the GLBs in the pack.
- `build.py` checks each raw file against the SHA-256 in `<id>/generation.json` and stops on a
  mismatch. A missing raw file is skipped with a message.
- `spider_rig.py --stage analyze` prints the leg joints (`ANALYSIS`) and stops before the rig is
  built, which is useful for checking the legs first. `SPIDER_DEBUG=1` also prints the foot
  extremes (`EXTREME`).
- `--review <dir>` writes review renders (see below). Use a scratch folder outside the
  repository, for example `D:\tmp\agdrift-shots`.
- `scripts/test-aura-drift-landmarks.mjs` checks the simulation (spider spot, pose, collision,
  placements on all eight authored tracks and four daily seeds) and the pack contract. `--sim-only`
  skips the pack contract while the pack is being built.
- Browser check (live race with the models):

  ```text
  $env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftLandmarksBrowser$' -count=1 -v
  ```

## Review renders

- `build.py --review <dir>` renders `<id>-front.png` and `<id>-back.png` for each landmark that it
  builds (EEVEE, 640 x 480, a sun and a grey-blue world).
- `spider_rig.py --review <dir>` writes the leg label renders and the view renders. Check the
  legs there before trusting the rig: a wrong leg assignment shows as a leg that bends in the
  wrong place.
- Look at the renders at track scale too. A 36 m rocket and a 10 m spider read differently from a
  car than they do in a close-up.

## Adding a landmark

1. Write `assets/aura-drift/landmarks/<id>/reference-prompt.txt` and make the reference image with
   the Codex CLI. Prepare it the same way as the others and keep `reference.webp`.
2. Run one VARCO Generate3D flow with the same options as the existing models. Keep the flow IDs,
   the task ID and the raw SHA-256 in `<id>/generation.json`, following the existing files.
3. Add the entry to `landmarks.json`. A biome can hold one landmark: the runtime maps biome to id.
4. Add the id, height and radius to `AD.LANDMARKS` in `ui/js/desktop/apps/aura-drift-landmarks.js`
   for its biome.
5. Update the test in `scripts/test-aura-drift-landmarks.mjs`. It requires exactly six landmarks
   and the roster length of six. Adjust those checks and the budgets together.
6. Run `build.py --only <id> --raw <raw> --review <dir>`, then check the render, then run the test.
7. Update `NOTICE.txt` (it lists the provenance of each model) and the table above in
   `documentation/aura-drift.md`.

## Spider rig: method and limits

VARCO rigs only humanoids and quadrupeds, so the spider's skeleton is authored by `spider_rig.py`.

1. **Mesh.** The raw mesh is imported, turned to +X, scaled to a 20 m leg span and decimated.
2. **Body.** The body is measured on the placed mesh and written to `landmarks.json` (`spider.body`):
   a cephalothorax disc, an abdomen ellipsoid and a head box for the fangs, chelicerae and palps.
   The measured values are specific to this raw mesh.
3. **Legs.** The legs are found by geodesic distance (shortest paths along the mesh edges) from the
   top of the cephalothorax. Every vertex outside the body belongs to the leg through whose gate
   its own shortest path leaves the body. Each foot is a long geodesic extreme. The centre line of
   each leg is the centroid of its geodesic bands; the knee is the highest point and the ankle is
   the strongest bend after it.
4. **Missing leg.** VARCO dropped the front-left leg of `spider_b`. The unpaired leg is mirrored
   from the front-right leg, including its UVs. The mirrored leg is recorded in `rig.json`
   (`mirror_of`).
5. **Bones.** Root, then body, then thorax and abdomen. Each leg has three bones (femur, tibia,
   tarsus) under the thorax.
6. **Weights.** Each leg has bands along its length, with blends at the knee and the ankle and the
   hip on the thorax. The thorax and abdomen split at the waist. The skin uses at most four
   influences per vertex.
7. **Clips.** `walk` is 30 frames at 30 fps (1.0 s) and moves in place at 5 m/s when played at
   timeScale 1, with an alternating tetrapod-style gait (stance share 0.56). `idle` is 3.0 s and
   `rear` is 1.6 s (front legs up, ending in the idle pose). Foot targets are solved with a
   two-segment leg IK and baked to forward kinematics.

Limits:

- The legs are found from the shape. A mesh whose legs touch or cross the body, or a model with
  a different number of legs, will give wrong legs. Check the `--review` labels after each run.
- The walk is a generic gait authored for this rig. It is not motion-captured and has not been
  compared with a real spider.
- The body measurements and the leg gates are tuned to `spider_b`. A new raw spider needs new
  measurements.
- The rig and the mirrored leg are approximations. The mirrored leg is a copy, not a second
  reconstruction, so it has no unique detail.
- Speed and timing are fixed by the constants at the top of `spider_rig.py`. Changing them means
  changing `rig.json` and the manifest clip values, which the runtime uses for the stride scale.

## Provenance files

| File | Written by | Contains |
| --- | --- | --- |
| `<id>/reference-prompt.txt` | author | The Codex prompt |
| `<id>/reference.webp` | author, prepared | The image uploaded to VARCO |
| `<id>/generation.json` | author | Codex thread, reference and raw image hashes, VARCO flow, node and task IDs, options, points, licence, raw mesh SHA-256 and size, processing notes |
| `landmarks.json` | author | The roster (see above) |
| `spider/rig.json` | `spider_rig.py` | Raw SHA-256, walk speed, body size, leg joints, clip durations |
| `../../ui/3d/aura-drift/landmarks-v1/manifest.json` | `build.py` | Bytes, SHA-256, triangles, measured size, footprint and radius of each GLB, clip values |
| `../../ui/3d/aura-drift/landmarks-v1/NOTICE.txt` | hand | Licence and provenance notice (not MIT) |
