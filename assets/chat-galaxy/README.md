# Galaxy research ship

The ship in the foreground of the Galaxy chat theme, built completely by script: about 157,000 triangles, two materials,
2048 px textures.

## Run

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup -P assets/chat-galaxy/build_ship.py
```

The build takes about a minute and needs `py -3.13` with Pillow for the WebP step. The model goes to
`<temp>/aurago-galaxy-ship`; `-- --out DIR --work DIR` chooses other folders, `--no-bake` skips the occlusion for a
quick look. Compare the result with the shipped file before copying it to `ui/3d/chat-galaxy/v1/`.

## Files

| Path | Role |
| --- | --- |
| `build_ship.py` | Entry: materials, occlusion bake, empties, export |
| `ship_mesh.py` | Mesh builder: plates, bevels, trusses, tubes, texture coordinates |
| `ship_parts.py` | The ship itself: hull, habitat ring, dish, engines, probe, positions of lamps and nozzles |
| `ship_textures.py` | Painted plating, wear, windows, normal and roughness maps |
| `ship_glb.py` | Gives the occlusion its own image in the exported file |

## Axes and nodes

glTF axes: bow +Z, up +Y. The empties mark where the runtime attaches exhaust plumes (`engine.*`), position lights
(`beacon.*`; the first four turn with the ring), the scan beam (`scanner`) and the start of a probe (`probe_bay`).
