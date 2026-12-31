# AuraGo Orbit artwork

Source of the pictures and models behind the Orbit desktop theme. Everything is computed from
seeds; there is no external model, texture or scan. License: MIT, like AuraGo.

| File | Purpose |
| --- | --- |
| `planet.mjs` | Cloud map and wind map of the gas giant (jet streams, vortices and curl noise, traced backwards) |
| `mesh.mjs` | Small mesh library: boxes, tubes, bevels, baked occlusion and the packed vertex format |
| `models.mjs` | Space station, courier ship and four pieces of ring ice |
| `pack.py` | Turns the raw maps into WebP and computes the surface noise |

## Build

Needs Node.js and Python 3.10+ with NumPy and Pillow. Use a scratch folder outside the
repository for the raw maps.

```bash
node assets/desktop-theme-orbit/planet.mjs <scratch folder>
python assets/desktop-theme-orbit/pack.py <scratch folder> ui/img/themes/orbit
node assets/desktop-theme-orbit/models.mjs ui/img/themes/orbit
node scripts/test-desktop-theme-orbit-assets.mjs
```

The same versions of Node, NumPy and Pillow write the same files again.
