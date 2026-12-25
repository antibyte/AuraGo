# Candy valley

The world of the Lollipop chat theme, built completely by script: a valley of sugar, sponge and chocolate, a gummy bear with
skeleton and a biscuit train of about 68,000 triangles.

## Run

All steps need Blender 5.3; the packing steps use `py -3.13` with Pillow, the valley also numpy and scipy.

```powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
& $blender -b --factory-startup -P assets/chat-lollipop/build_valley.py -- --work DIR --look
& $blender -b --factory-startup -P assets/chat-lollipop/build_valley.py -- --work DIR --layer all --samples 200
py -3.13 -I assets/chat-lollipop/pack_valley.py --work DIR --sheets SHEETS --out ui/3d/chat-lollipop/v1
& $blender -b --factory-startup -P assets/chat-lollipop/build_bear.py -- --out DIR
& $blender -b --factory-startup -P assets/chat-lollipop/build_train.py -- --out DIR
```

`--look` renders one picture of everything for judging, `--layer all` the five layers with their depth. `SHEETS` holds
`cloud.png` and `puff.png`, the generated sky sheets; their prompts are in `ui/img/lollipop/CREDITS.md`. `bear_render.py`
and `train_render.py` read a finished model back and render proof pictures.

## Files

| Path | Role |
| --- | --- |
| `build_valley.py` | Entry: scene, light, one picture per layer, depth, places of lollipops, track, river and fall |
| `valley_shapes.py`, `valley_look.py` | Terrain, river, sweets; Cycles materials |
| `pack_valley.py` | Pictures in two sizes, `relief.bin`, sky sheets, `valley.json` |
| `build_bear.py`, `bear_sdf.py`, `bear_face.py`, `bear_rig.py` | Jelly body from a distance field, face parts, skeleton and thickness |
| `build_train.py`, `train_mesh.py`, `train_parts.py`, `train_paint.py`, `train_glb.py` | Biscuit, icing and wheels, baked atlas, WebP step |
| `bear_render.py`, `train_render.py` | Proof pictures |

## Axes

Blender: the camera stands at height 1.7 and looks along +Y. glTF: bear and locomotive look along +Z, up is +Y.
