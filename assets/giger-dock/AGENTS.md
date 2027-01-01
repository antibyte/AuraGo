# Giger dock artwork

## Purpose

Rebuild the hall, the glider, the window parts and the symbols of the Giger
desktop theme from sources in this folder.

## Ownership

- `build.py`: the one entry point; runs the steps `models`, `hall`, `live`, `kit`
  and `pack` and writes `ui/img/themes/giger-dock/`.
- `art/`: `craft.py` (glider), `parts.py` (ribs, vertebrae, lamps, couplings) and
  `kit.py` (window frame, title hulls, taskbar, capsule) as signed distances,
  `mesh.py` (distances to polygons), `hall.py`, `mats.py`, `render.py` (scene,
  materials, pictures), `craft_live.py`, `ao.py` (glider for the browser),
  `kit_render.py`, `pack.py`, `kit_pack.py`, `air.py` (haze baked into the pictures).
- `maps/`: height maps of the relief walls and their prompts.
- `icons/`: 13 generated symbol sheets and `prompts.json`.
  `scripts/build-giger-dock-icons.py` turns them into `ui/img/giger-dock/`.
- Live scene, window acts and skin belong to `ui/AGENTS.md`; the theme is described
  in `documentation/desktop-themes.md` (section Giger).

## Local Contracts

- Two worlds, never mixed in one surface: the hall is dark bone, vertebrae and
  hoses; the glider, the window hulls and the symbols are seamless white pearl.
  Amber is the only light of its own.
- The hall pictures carry one group of lights each (`sunL`, `sunR`, `key`, `fill`,
  `amber`) and no glider, but its shadow and that of the hoses. Camera, pose of the
  glider, lamps and hose sockets in `hall.py` and `pack.py` are repeated in
  `ui/js/desktop/theme-fx/giger-dock-scene.js` and `giger-dock-shaders.js`; change
  them together.
- The outline of glass, joints and gills is computed twice, in `craft.py` and per
  pixel in the shader. Keep the formulas equal.
- The depth in `<view>-data.webp` decides what hides the glider. `pack.py` gives the
  mixed pixels at the edge of a pane the distance of their solid neighbour and drops
  lone near pixels; otherwise each one punches a hole into the hull.
- `scene.json` holds the scales of the packed pictures and the layout of
  `craft.bin`; both always come from the same `pack` run.
- Nine-slice sizes in `css/desktop-theme-giger.css` follow `kit.py`.
- All pictures are original and MIT. Prompts name no brands, artists or people.
- New app symbols need a cell in a sheet and an entry in `SHEETS` of the icon
  script; missing symbols fall back to the logo of the app.

## Work Guidance

```bash
python assets/giger-dock/build.py --blender /path/to/blender          # everything, several hours
python assets/giger-dock/build.py kit pack --blender ...              # only the window parts
python assets/giger-dock/build.py --draft --work /tmp/w --out /tmp/o  # does the chain run? about 10 minutes
python scripts/build-giger-dock-icons.py                              # symbols
```

`build.py` needs Python 3.10+ with NumPy, Numba, OpenCV, SciPy and Pillow, and
Blender 5 with a graphics card that Cycles can use through oneAPI (`scene.py`
picks the device). Intermediate files go to the ignored `disposable/_giger-dock`.
Run one Blender at a time and no browser tests next to it, both use the same card.
Path-traced pictures are not identical byte by byte. After visible changes render
both posters and the gallery preview again.

## Verification

Run `python scripts/build-giger-dock-icons.py --check`,
`node scripts/test-desktop-icon-resolver.mjs`, `node scripts/test-ui-regressions.mjs` and
`go test ./ui -run 'DesktopAdditionalIcon|DesktopTheme'`.

## Child DOX Index

None.
