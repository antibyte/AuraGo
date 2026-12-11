# Tripo model pack for AuraGolf

Thirty-one props, rebuilt as Tripo models: the pirate `shell`, `skullrock` and `rock`, the temple
`bush`, `rock`, `pebble` and `islet`, the first eight props of the Ember Caldera kit, the volcano
`cone`, `basalt`, `lavarock`, `obsidian`, `geyser`, `brazier`, `ashbush` and `pumice`, the first
eight props of the Glacier Crown kit, the frost `glacier`, `icicle`, `icecrystal`, `pine`, `icearch`,
`igloo`, `snowman` and `frozenrock`, and the eight props of the Tharsis kit, the mars `lander`,
`dome`, `crater`, `boulder`, `rockarch`, `dish`, `mast` and `rtg`.
They replace the kit props of the same name at runtime; without the pack, or when a model fails
to load, the kit prop stays.

- Pack: `ui/3d/minigolf/models-v1/` (`<id>.glb`, `manifest.json`, `NOTICE.txt`). The models are not
  MIT; see the notice.
- Runtime: `ui/js/desktop/apps/minigolf-models.js` loads a kit and swaps the props;
  `minigolf-scene.js` caches the kits and reports `stats().pack`.
- Contract: [`AGENTS.md`](AGENTS.md), pack contract
  [`ui/3d/minigolf/models-v1/AGENTS.md`](../../../ui/3d/minigolf/models-v1/AGENTS.md).

## Where the models come from

Each model is one Tripo Studio text-to-3D model (HD v3.5, triangles, 2K texture, no PBR) and one
export. Prompt, task and model IDs, the options and the SHA-256 of the raw download are in
`<id>/generation.json`. The raw downloads stay outside the repository.

## Build

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
& $blender --background --factory-startup --python-exit-code 1 --python <abs>\assets\minigolf\models\build.py -- `
    --raw <dir with pirate_shell.glb, ...> [--only id,id] [--out <dir>] [--stage analyze]
```

`--raw` is the folder with the raw Tripo exports. `--only` builds single models, `--out` writes the
pack somewhere else, `--stage analyze` only prints the size, triangle count and textures of the raw
files. A raw file whose SHA-256 differs from its `generation.json` is refused.

The script per model:

1. imports the raw GLB, joins it and decimates it to the roster's triangle budget,
2. turns it by the roster's `rotate` and `yaw` and fits it to the footprint radius of the kit prop
   it replaces (from `ui/3d/minigolf/manifest.json`): the radius never exceeds the kit radius, the
   height stays within 1.5 times the kit height, the base sits on z = 0 and the smallest enclosing
   plan circle is centred on the origin,
3. samples the base colour texture into the kit's `palette` vertex colours, drops the texture and
   the UVs and bakes the kit's ambient occlusion on a ground plate,
4. assigns the kit material of the roster's `kind` and exports `<id>.glb` with the kit node name
   `prop-<look>-<prop>`.

The pack therefore speaks the kit's material contract (`aurago_kind` extras, `COLOR_0`), and the
runtime only swaps nodes. The placement rules of the courses stay valid because the footprint never
grows.

## Roster (`models.json`)

| Key | Meaning |
|---|---|
| `id` | Model id and file name (`<id>.glb`). |
| `look`, `prop` | The kit prop the model replaces (`prop-<look>-<prop>`). |
| `raw` | File name of the raw Tripo export in `--raw`. |
| `triangles` | Triangle budget; the build refuses more than 10 % above it. |
| `kind` | Kit material (`matte`). |
| `ao` | Weight of the ambient occlusion in the vertex colours. |
| `rotate` | XYZ Euler degrees applied before `yaw` (the shell stands upright in the raw export). |
| `yaw` | Degrees about the vertical axis: the skull, the frost igloo door and the snowman nose look along +X in the raw export and along +Y or -Y in the kit; the ice arch spans along Y in the raw export and along X in the kit; the Mars lander panel and dome airlock look along +X in the raw export and along -Y in the kit, the Mars dish mouth along +Y and along -Y in the kit, and the Mars rock arch spans along Y in the raw export and along X in the kit. |

## Adding a model

1. Generate the model in Tripo, export the GLB, download it into the raw folder and write
   `<id>/generation.json` (see the existing ones).
2. Add the model to `models.json`; `--stage analyze` prints the raw size and triangle count.
3. Build it and look at it from four sides; adjust `rotate`, `yaw` and the budget.
4. Add the id to `NOTICE.txt`, then rebuild the pack.

## Checks

- `node scripts/test-minigolf-models.mjs`: manifest filter, node swap, kit loader and the pack
  contract (bytes, SHA-256, triangles, node name, material extras).
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopMinigolfModelsBrowser$' -count=1 -v`:
  the pack in the live renderer, and a course without the pack.
