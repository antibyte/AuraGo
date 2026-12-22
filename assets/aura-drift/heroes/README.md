# Aura Drift hero props

Eight textured props that stand in composed groups beside the race tracks, mostly at the outside of
corners. They replace the near-field crystal boxes, ice pieces and pipes of the biome kits.

| Prop | Biome | Height at scale 1 |
| --- | --- | --- |
| `glacier_ice_spires` | glacier | 11 m |
| `glacier_ice_arch` | glacier | 9 m |
| `forest_giant_mushrooms` | forest | 7 m |
| `forest_root_gate` | forest | 6 m |
| `alpine_boulder` | alpine | 3.6 m |
| `desert_hoodoo` | desert | 13 m |
| `salt_crystal_cluster` | salt | 3 m |
| `industry_pipe_stack` | industry | 5 m |

Each GLB holds two levels (`hero-<id>-lod0`, about 6000 to 9000 triangles with a 1024 px base and
normal map, and `hero-<id>-lod1`, about 900 to 1400 triangles with a 256 px base map). Vertex colour
red is baked occlusion, green is thickness (drives the translucency of ice and salt).

## Build

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup `
  --python-exit-code 1 --python assets/aura-drift/heroes/build.py -- --raw <raw dir> --review <review dir>
node scripts/test-aura-drift-heroes.mjs
```

The raw Tripo downloads stay outside the repository; `build.py` checks them against the SHA-256 in
`<id>/generation.json`. About one minute per prop. `manifest.json` is written by the script.

Runtime: `ui/js/desktop/apps/aura-drift-heroes.js`. Licence: not MIT, see
`ui/3d/aura-drift/heroes-v1/NOTICE.txt`.
