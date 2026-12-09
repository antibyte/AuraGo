# Aura Drift flora

Thirteen detailed plants for Aura Drift: eight hero trees, three shrubs and two cacti. They own the
near field beside the road (5 to 34 m beyond the road edge) and read as the same game as the biome
kits, but with the structure and detail of a real plant: visible branching, leaf and needle clusters
instead of spheres. The cheap kit plants they replace (`pine_a`, `pine_b`, `oak`, `birch`, `cactus_a`,
`cactus_b`, `palm_oasis`, `snow_pine`, `alpine_dwarf_pine`, `forest_sapling`, `forest_berry_bush`,
`desert_sagebrush`, `glacier_arctic_willow`, `industry_shrub`, `metro_hedge`, `salt_samphire`,
`harbour_planter_palm`) are far scenery from now on: they wait 95 m or more away, where nobody sees
their detail any more. The ground cover of the kits (grass tufts, flower meadows, ferns, mushrooms)
stays near the road: it is the ground, not a tree.

## The roster

| Plant | Kind | Biomes | Height | Silhouette |
| --- | --- | --- | --- | --- |
| `alpine_spruce` | tree | alpine, glacier | 14.0 m | conical, whorled branches, needle skirts, snow caps |
| `forest_oak` | tree | forest | 12.0 m | broad crown, forked limbs, leaf clusters with gaps, apples |
| `desert_acacia` | tree | desert, salt | 9.0 m | leaning twisted trunk, flat umbrella crown, feathery foliage |
| `alpine_larch` | tree | alpine, glacier | 13.0 m | open conical crown, golden needles, bare lower branches |
| `forest_rowan` | tree | forest | 9.0 m | slim trunk, pinnate leaves, clusters of red berries |
| `harbour_willow` | tree | harbour | 11.0 m | broad crown, long hanging shoots |
| `desert_palo_verde` | tree | desert | 8.0 m | smooth green bark, sparse flat crown |
| `industry_poplar` | tree | industry | 16.0 m | tall narrow column, pale bark |
| `metro_olive_topiary` | shrub | metro | 2.6 m | clipped ball on a short trunk, dense foliage |
| `alpine_juniper` | shrub | alpine, glacier | 1.6 m | low spreading blue-green needles, dark berries |
| `salt_saltbush` | shrub | salt, harbour | 1.3 m | silvery rounded bush with pink tips |
| `desert_candelabra_cactus` | cactus | desert | 4.6 m | ribbed arms on a trunk, one pink blossom |
| `desert_barrel_cactus` | cactus | desert, salt | 1.2 m | ribbed sphere, radial spines |

All eight biome tracks are covered: alpine, desert, forest, glacier, harbour, industry, metro and
salt. The heights are metres at the shipped scale, so a plant can be placed against the track
without a second scale pass.

The image-to-3D meshes carry a small ground element at their base (a sand mound, a stone ring).
It is part of the mesh and stands on the ground with the plant.

## Pipeline

1. **Template (Codex CLI).** `codex exec` reads `style-brief.md`, writes the one paragraph
   `<id>/reference-prompt.txt` and generates the reference image with the Codex CLI built-in image
   generation. The style brief holds the game style, the biome palettes and the image format rules.
2. **Preparation.** `prepare_reference.py` cleans the generator output: alpha below 16 cleared,
   alpha 250 and above set to 255 (the generator leaves the plant body at 251..253), the coloured
   edge fringe pulled into the plant colour, trimmed to alpha > 24 and centred on a transparent
   1024 square with a 5 % margin. The same preparation the landmark pack uses.
3. **Mesh (Tripo).** The prepared PNG is uploaded to one image upload grant and passed to one
   `tripo_image_to_model` task. The parameters are in `generation-template.json`: HD v3.5,
   triangles, `face_limit` 50000, 2K texture, no PBR and no delight. One task per plant, no silent
   re-runs. The task id, the model id, the upload key and the raw SHA-256 go into
   `<id>/generation.json`.
4. **Processing (Blender 5.2).** `build.py` imports the mesh, turns the front to +X, scales it to
   the height from `flora.json`, decimates it to the triangle budget, shrinks the textures to WebP,
   sets roughness and metallic and exports `<id>.glb` with the node `flora-<id>`. The decimated
   mesh is dropped back onto the ground afterwards, so the plant stands on y = 0.
5. **Pack.** The runtime payload is `ui/3d/aura-drift/flora-v1/` with `manifest.json` and a
   `NOTICE.txt`. The manifest is written by the build script, never by hand.
6. **Runtime.** `ui/js/desktop/apps/aura-drift-flora-pack.js` places the plants beside the road
   through `AD.floraPackPlacements` (pure and node tested) and loads the models of the track's biome
   from the pack. The pack is optional: without it the race runs unchanged, but the near field stays
   empty - the cheap kit plants are far scenery now, so only the pack draws trees beside the road.
   `node scripts/test-aura-drift-props.mjs` pins the other half: the cheap kit plants keep their
   distance from every stretch of the loop, so a track that passes twice cannot push a crude tree
   into the near field of the other stretch.

## Commands

```powershell
# the reference image of one plant
python assets/aura-drift/flora/prepare_reference.py --id alpine_larch

# the whole pack, from the raw Tripo downloads outside the repository
& "D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 `
  --python assets/aura-drift/flora/build.py -- --raw <raw dir> --review <review dir>

# the pack contract
node scripts/test-aura-drift-flora-pack.mjs

# the placement and the streaming
node scripts/test-aura-drift-flora-pack-runtime.mjs
```

## Files

| File | Written by | Contains |
| --- | --- | --- |
| `style-brief.md` | hand | Game style, biome palettes, image format rules |
| `flora.json` | hand | The roster: id, kind, biomes, height, triangle budget, material |
| `generation-template.json` | hand | The Tripo and Blender parameters every plant uses |
| `<id>/reference-prompt.txt` | Codex CLI | The Codex prompt, one paragraph, fed verbatim to the image generator |
| `<id>/reference.png` | Codex CLI, cleaned by `prepare_reference.py` | The 1024x1024 reference image with a real alpha channel |
| `<id>/generation.json` | author | Codex thread, reference hashes, the Tripo task, the roster values |
| `prepare_reference.py` | hand | The alpha cleanup, de-fringe and centring step |
| `build.py` | hand | The Blender build of the whole pack and the manifest writer |

## Licence

These models are **not** MIT. The reference images come from the Codex CLI image generation and the
meshes from Tripo Studio; the terms are in `ui/3d/aura-drift/flora-v1/NOTICE.txt`. The MIT licence
of `ui/3d/aura-drift/v1/LICENSE.txt` does not cover them.
