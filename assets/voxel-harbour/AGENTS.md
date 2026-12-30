# Voxel Harbour artwork

## Purpose

Rebuild the harbour city, the interface parts and the symbols of the Voxel World
desktop theme from sources in this folder.

## Ownership

- `world/`: the city as numpy voxel grids, the Blender render script and the
  packers for `ui/img/themes/voxel-world/`, including its `ui/` folder.
- `icons/`: 13 generated symbol sheets and `prompts.json`.
  `scripts/build-voxel-harbour-icons.py` turns them into `ui/img/voxel-harbour/`.
- Painter, cubes and skin belong to `ui/AGENTS.md`; the theme is described in
  `documentation/desktop-themes.md` (section Voxel World).

## Local Contracts

- One camera for everything: eye, direction and lens in `render.py` match `EYE`,
  `FWD` and `LENS` in `voxel-harbour-scene.js`. Change them together.
- One picture per light, without a baked mood. `pack.py` stores colour as
  `(x / scale) ^ (1 / 2.2)` and writes the scales to `scene.json`.
- `vox.py` owns the palette and the material classes that the shader reads.
- Generators are seeded. Renders carry path-tracing noise, so a rebuilt picture
  is equal in content, not in bytes. The symbol build is reproducible and checked.
- Interface parts are drawn at 1.5 CSS px per cell and used as nine-slices; keep
  the slice sizes in `css/desktop-theme-voxel-world.css` in step with `uikit.py`.
- All pictures are original and MIT. Prompts name no brands, games or people.
- New app symbols need a cell in a sheet and an entry in `SHEETS` of the build
  script; missing symbols fall back to the logo of the app.

## Work Guidance

`world/build.sh` lists every step. It needs Blender 5 (`BLENDER`), Python 3 with
NumPy, OpenCV and Pillow (`PYTHON`), and a scratch folder (`WORK`, by default the
ignored `disposable/_voxel-harbour`). Judge a look with `grade.py` before the full
render: the final city takes long on a GPU.

```bash
bash assets/voxel-harbour/world/build.sh grids      # voxel grids
bash assets/voxel-harbour/world/build.sh city pack  # render and pack one part
python scripts/build-voxel-harbour-icons.py         # symbols (Pillow, NumPy, SciPy)
```

After visible changes render the poster and the gallery preview again (see
`documentation/desktop-themes.md`).

## Verification

Run `python scripts/build-voxel-harbour-icons.py --check`,
`node scripts/test-desktop-icon-resolver.mjs`, `node scripts/test-ui-regressions.mjs` and
`go test ./ui -run 'DesktopAdditionalIcon|DesktopTheme'`.

After changing a colour of the theme also run
`go test ./ui -run 'CodeStudio(Tokens|Color)|EasyDragCategoryColour|DesktopAppMaterials'`: the page is
darker than white, so inks that other light themes use can miss 4.5:1 here.

## Child DOX Index

None.
